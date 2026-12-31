/**
 * What a person wrote: one list, one post-quantum signature (spec/storage.md §20).
 *
 * A record is signed with ECDSA P-256, which a quantum computer can forge. Each writer also keeps ONE pages
 * store of what they wrote, in every room, with a hybrid signature (P-256 and ML-DSA-65) on its root. Pages are
 * found by their SHA-256, so that one signature covers every entry. Records and rooms do not grow.
 */
import { signMessage, verifyMessage } from 'unsea';
import { subtle } from './subtle.js';
import { PeerPigeonPages, type PagesRoom } from './pages.js';
import type { ServerRecord, StorageServerLink } from './storage-servers.js';

export interface WroteKeys { pub: string; priv: string; qpub: string; qpriv: string }
/** The signed root of a list, as a record's blob on the servers (§20.2). */
export interface WroteRoot { pp: 'pp-wrote-v1'; pub: string; qpub: string; seq: number; prev: number; root: unknown; qsig: string }
/** Whether a record is proven by its writer's list (§20.6). Only 'proven' proves anything. */
export type Proof = 'proven' | 'unproven' | 'unknown';
/** One entry to put in a list: K, V and the change's time (§20.1). done: it was seen in a root from the servers. */
export interface WroteItem { k: string; v: string; at: number; done?: () => void }

const WROTE = 'pp-wrote-v1';
const PAGE_BYTES = 4 * 1024;
const DAY_MS = 24 * 60 * 60_000;
/** Times a write starts again from a newer root before it waits for the next change. */
const TRIES = 6;
/** A list read this recently is not read again for a record much older than it. */
const FRESH_MS = 60_000;
/** Readers kept by a link, the least recently used going first. */
const MAX_READERS = 200;

const digest = async (text: string) => new Uint8Array(await subtle().digest('SHA-256', new TextEncoder().encode(text) as BufferSource));
const hexOf = async (text: string) => [...await digest(text)].map((x) => x.toString(16).padStart(2, '0')).join('');
/** SHA-256 as unpadded base64url (43 characters). */
export const wroteHash = async (text: string) => btoa(String.fromCharCode(...await digest(text))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

export const wroteRoomOf = (pub: string, qpub: string) => hexOf(`pp-wrote-room-v1:${pub}:${qpub}`);
export const wroteSlotOf = (room: string) => hexOf(`pp-wrote-root-v1:${room}`);
let tag: Promise<string> | null = null;
export const wroteTag = () => (tag ??= hexOf('pp-wrote-tag-v1').then((h) => h.slice(0, 16)));
/** The entry key of a slot a server can work out too: a `user` record's, or one of an owned room (§20.1, §20.8). */
export const wroteSlotKey = (room: string, slot: string) => wroteHash(`pp-wrote-slot-v1:${room}:${slot}`);
const wroteText = (r: Omit<WroteRoot, 'qsig'>) => JSON.stringify([WROTE, r.pub, r.qpub, r.seq, r.prev, r.root]);

export function isWroteKeys(k: unknown): k is WroteKeys {
  const v = k as WroteKeys | null;
  return !!v && [v.pub, v.priv, v.qpub, v.qpriv].every((x) => typeof x === 'string' && x.length > 0);
}

/** The root a server record holds, when everything about it does (§20.2); else null. */
export async function wroteRootOf(rec: Pick<ServerRecord, 'room' | 'slot' | 'tag' | 'at' | 'blob'> | null | undefined): Promise<WroteRoot | null> {
  try {
    const r = rec?.blob as WroteRoot | undefined;
    if (!rec || !r || r.pp !== WROTE || typeof r.pub !== 'string' || typeof r.qpub !== 'string' || !r.pub || !r.qpub || typeof r.qsig !== 'string') return null;
    if (!Number.isSafeInteger(r.seq) || !Number.isSafeInteger(r.prev) || r.prev < 0 || r.seq <= r.prev || rec.at !== r.seq) return null;
    if (rec.tag !== await wroteTag() || rec.room !== await wroteRoomOf(r.pub, r.qpub) || rec.slot !== await wroteSlotOf(rec.room)) return null;
    if (!r.qsig.startsWith('pq1.')) return null;
    return (await verifyMessage(wroteText(r), r.qsig, { pub: r.pub, qpub: r.qpub })) ? r : null;
  } catch { return null; }
}

/** One person's list, read by anyone who has their two public keys, and written with their private ones. */
export class WroteList {
  /** The newest root seen (never gone back from: §20.6), and its record's place. */
  private current: WroteRoot | null = null;
  private readonly pages: PeerPigeonPages;
  private place: Promise<{ room: string; slot: string }> | null = null;
  private keys: WroteKeys | null = null;
  private readAt = 0;
  private reading: Promise<'ok' | 'none' | 'unreached'> | null = null;
  private readNext: Promise<'ok' | 'none' | 'unreached'> | null = null;
  /** Entries not yet seen in a root from the servers, by K. */
  private readonly waiting = new Map<string, WroteItem>();
  private writing: Promise<boolean> | null = null;
  private writeAgain: Promise<boolean> | null = null;
  private renewedAt = 0;
  private refused = false;
  /** The root a write under way started from. */
  private base = 0;
  /** Bytes of roots sent (for measuring). */
  sent = 0;

  constructor(private readonly link: StorageServerLink, readonly pub: string, readonly qpub: string) {
    const room: PagesRoom = {
      get: async () => (this.current ? { value: { v: 1, enc: false, root: this.current.root } } : null),
      put: async (_space, _key, value) => this.putRoot((value as { root: unknown }).root),
    };
    this.pages = new PeerPigeonPages(room, link, { name: `peerpigeon-wrote:${pub}`, search: false, pageBytes: PAGE_BYTES, lease: true });
  }

  private where(): Promise<{ room: string; slot: string }> {
    return (this.place ??= wroteRoomOf(this.pub, this.qpub).then(async (room) => ({ room, slot: await wroteSlotOf(room) })));
  }

  /** Entries in the list as last read. */
  get seq(): number { return this.current?.seq ?? 0; }
  get root(): WroteRoot | null { return this.current; }
  async size(): Promise<number> { return this.current ? (await this.pages.stats()).entries : 0; }

  private async take(root: WroteRoot): Promise<boolean> {
    if (this.current && root.seq <= this.current.seq) return false;
    this.current = root;
    await this.pages.load();
    return true;
  }

  // ---------------------------------------------------------------- reading

  /** The newest root the servers have, asked now; asks made meanwhile share the next one. */
  refresh(): Promise<'ok' | 'none' | 'unreached'> {
    if (!this.reading) return (this.reading = this.readRoot().finally(() => { this.reading = null; }));
    return (this.readNext ??= this.reading.catch(() => {}).then(() => { this.readNext = null; return this.refresh(); }));
  }
  private async readRoot(): Promise<'ok' | 'none' | 'unreached'> {
    const { room, slot } = await this.where();
    const { asked, answers } = await this.link.getEach(room, slot);
    let best: WroteRoot | null = null;
    // Newest first: only until one holds, so a bad answer costs one check and hides nothing (§20.6).
    for (const rec of answers.filter((r) => !!r).sort((a, b) => b!.at - a!.at)) {
      if (this.current && rec!.at <= this.current.seq) break;
      if ((best = await wroteRootOf(rec))) break;
    }
    if (best) await this.take(best);
    if (this.current && answers.length) { this.readAt = Date.now(); return 'ok'; }
    if (!answers.length) return 'unreached';
    // "There is none" starts a list, so it takes every server of the room to say so.
    return answers.length === asked ? 'none' : 'unreached';
  }

  private async entry(k: string): Promise<[string, number] | undefined> {
    const e = await this.pages.get<[string, number]>(k);
    return Array.isArray(e) && typeof e[0] === 'string' && typeof e[1] === 'number' ? e : undefined;
  }

  /** Whether the list holds this entry (§20.6). v null: only that the slot was written at that time (§20.8). */
  async holds(k: string, v: string | null, at: number): Promise<Proof> {
    const ok = (e: [string, number] | undefined) => !!e && e[1] === at && (v === null || e[0] === v);
    try {
      if (this.current && ok(await this.entry(k))) return 'proven';
      // Read a moment ago, and newer than the record by far: what it lacks, it lacks.
      if (this.current && Date.now() - this.readAt < FRESH_MS && this.current.seq > at + FRESH_MS) return 'unproven';
      const before = this.seq;
      const now = await this.refresh();
      if (this.current && this.seq !== before && ok(await this.entry(k))) return 'proven';
      return now === 'ok' && this.seq >= at ? 'unproven' : 'unknown';
    } catch { return 'unknown'; }
  }

  // ---------------------------------------------------------------- writing

  /** Writes with these keys from now on (this person's own list). */
  own(keys: WroteKeys): this {
    if (this.keys) return this;
    this.keys = keys;
    void this.where().then(({ room }) => {
      this.link.on((event) => {
        // Linked (again): what waited goes now.
        if (event.type === 'servers' && event.room === room && event.servers.length && (this.waiting.size || !this.renewedAt)) void this.flush();
        // Another device of this person wrote: what it wrote over is added again (§20.3).
        if (event.type === 'changed' && event.rec.room === room && event.rec.at > this.seq) {
          void wroteRootOf(event.rec).then(async (r) => { if (r && await this.take(r) && this.waiting.size) await this.flush(); }).catch(() => {});
        }
      });
      this.link.keep(room);
    });
    return this;
  }

  /** Puts entries in the list; resolves true once a server has the root that holds them. */
  add(items: WroteItem[]): Promise<boolean> {
    for (const item of items) {
      const had = this.waiting.get(item.k);
      if (!had || had.at <= item.at) this.waiting.set(item.k, item);
    }
    return this.flush();
  }

  /** Writes what waits, now; changes made during a write go together in the next one. */
  flush(): Promise<boolean> {
    if (!this.keys) return Promise.resolve(false);
    if (!this.writing) return (this.writing = this.write().catch(() => false).finally(() => { this.writing = null; }));
    return (this.writeAgain ??= this.writing.then(() => { this.writeAgain = null; return this.flush(); }));
  }

  private async write(): Promise<boolean> {
    let again = false;
    for (let attempt = 0; attempt < TRIES; attempt++) {
      // Two devices that keep writing over each other take turns.
      if (attempt > 1) await new Promise((r) => setTimeout(r, Math.random() * 200 * attempt));
      // §20.3: never without the newest root (no answer is not an empty list).
      if (await this.refresh() === 'unreached') return false;
      const items = [...this.waiting.values()];
      const have = await Promise.all(items.map((i) => (this.current ? this.entry(i.k) : undefined)));
      const need: WroteItem[] = [];
      items.forEach((item, i) => {
        const h = have[i];
        // A root some servers refused may be only its writer's: what it holds is written again, over the other one.
        if (h && !again && (h[1] > item.at || (h[1] === item.at && h[0] === item.v))) {
          if (this.waiting.get(item.k) === item) this.waiting.delete(item.k);
          item.done?.();
        } else need.push(item);
      });
      if (!need.length) { this.renew(); return true; }
      this.refused = false;
      this.base = this.seq;
      try {
        await this.pages.setMany(need.map((i) => [i.k, [i.v, i.at]] as [string, unknown]));
        if (!this.refused) { this.renew(); return true; }
        again = true;
      } catch { /* not taken, or another device was first: again from the newest root */ }
    }
    return false;
  }

  private async putRoot(root: unknown): Promise<void> {
    const keys = this.keys;
    if (!keys) throw new Error('Not this person’s list to write');
    const { room, slot } = await this.where();
    const prev = this.seq;
    // Another device's root came while the pages were being written: these were made from the one before.
    if (prev !== this.base) throw new Error('A newer list came meanwhile');
    const seq = Math.max(Date.now(), prev + 1);
    const bare = { pp: WROTE as 'pp-wrote-v1', pub: this.pub, qpub: this.qpub, seq, prev, root };
    const signed: WroteRoot = { ...bare, qsig: await signMessage(wroteText(bare), keys) };
    const rec = { room, slot, tag: await wroteTag(), at: seq, blob: signed };
    this.sent += JSON.stringify(rec).length;
    const acks = await this.link.putEach(rec, await hexOf(`pp-wrote-write-v1:${keys.qpriv}`));
    const took = acks.filter((a) => a.ok).length;
    // Some had a newer one: read that, and see whether these entries are in it.
    if (acks.some((a) => a.why === 'behind')) this.refused = true;
    if (!took) throw new Error('No storage server took the list');
    if (!this.current || seq > this.current.seq) { this.current = signed; this.readAt = Date.now(); }
  }

  /** §20.5: the pages' leases start again, once a day at most. */
  private renew(): void {
    if (!this.current || Date.now() - this.renewedAt < DAY_MS) return;
    this.renewedAt = Date.now();
    void this.renewPages().catch(() => { this.renewedAt = 0; });
  }
  renewPages(): Promise<{ renewed: number; whole: boolean }> { return this.pages.renew(); }
}

/** The lists read and written over one link to the servers: one of each person, whatever rooms use it. */
export class WroteBook {
  private static readonly books = new WeakMap<StorageServerLink, WroteBook>();
  static of(link: StorageServerLink): WroteBook {
    let b = this.books.get(link);
    if (!b) this.books.set(link, (b = new WroteBook(link)));
    return b;
  }
  private readonly lists = new Map<string, WroteList>();
  private readonly mine = new Map<string, WroteList>();
  private constructor(private readonly link: StorageServerLink) {}

  /** Someone's list, to read. */
  reader(pub: string, qpub: string): WroteList {
    const id = `${pub}:${qpub}`;
    const own = this.mine.get(id);
    if (own) return own;
    const l = this.lists.get(id) ?? new WroteList(this.link, pub, qpub);
    this.lists.delete(id); this.lists.set(id, l);
    if (this.lists.size > MAX_READERS) this.lists.delete(this.lists.keys().next().value as string);
    return l;
  }
  /** One's own list, to write. */
  writer(keys: WroteKeys): WroteList {
    const id = `${keys.pub}:${keys.qpub}`;
    let l = this.mine.get(id);
    if (!l) { l = this.lists.get(id) ?? new WroteList(this.link, keys.pub, keys.qpub); this.lists.delete(id); this.mine.set(id, l); }
    return l.own(keys);
  }
}
