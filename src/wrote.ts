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
import { blobAddress, openBlob, sealBlob, type ServerRecord, type StorageServerLink } from './storage-servers.js';

export interface WroteKeys { pub: string; priv: string; qpub: string; qpriv: string }
/** The signed root of a list, as a record's blob on the servers (§20.2). */
export interface WroteRoot { pp: 'pp-wrote-v1'; pub: string; qpub: string; seq: number; prev: number; near: string; root: unknown; qsig: string }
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
const wroteText = (r: Omit<WroteRoot, 'qsig'>) => JSON.stringify([WROTE, r.pub, r.qpub, r.seq, r.prev, r.near, r.root]);

export function isWroteKeys(k: unknown): k is WroteKeys {
  const v = k as WroteKeys | null;
  return !!v && [v.pub, v.priv, v.qpub, v.qpriv].every((x) => typeof x === 'string' && x.length > 0);
}

/** The root a server record holds, when everything about it does (§20.2); else null. */
export async function wroteRootOf(rec: Pick<ServerRecord, 'room' | 'slot' | 'tag' | 'at' | 'blob'> | null | undefined): Promise<WroteRoot | null> {
  try {
    const r = rec?.blob as WroteRoot | undefined;
    if (!rec || !r || r.pp !== WROTE || typeof r.pub !== 'string' || typeof r.qpub !== 'string' || !r.pub || !r.qpub || typeof r.qsig !== 'string' || typeof r.near !== 'string') return null;
    if (r.near && (!/^[0-9a-f]{16}$/.test(r.near) || r.prev !== 0)) return null;
    if (!Number.isSafeInteger(r.seq) || !Number.isSafeInteger(r.prev) || r.prev < 0 || r.seq <= r.prev || rec.at !== r.seq) return null;
    if (rec.tag !== await wroteTag() || rec.room !== await wroteRoomOf(r.pub, r.qpub) || rec.slot !== await wroteSlotOf(rec.room)) return null;
    if (!r.qsig.startsWith('pq1.')) return null;
    return (await verifyMessage(wroteText(r), r.qsig, { pub: r.pub, qpub: r.qpub })) ? r : null;
  } catch { return null; }
}

/** What a peer gives of a list (§20.10). */
export interface WroteGiven { roots?: unknown[]; blobs?: Record<string, Uint8Array> }
/** The mesh as a reader of one change uses it: who to ask, nearest to the change first, and how. */
export interface WroteMesh {
  peers: string[];
  ask(peer: string, list: string, q: { have?: Record<string, number>; addrs?: string[] }): Promise<WroteGiven | null>;
}
/** The part of a link to the servers a list uses. */
export type WroteLink = Pick<StorageServerLink, 'getEach' | 'putEach' | 'getBlob' | 'putBlob' | 'renewBlobs' | 'on' | 'keep' | 'cache'>;

/** A link for a node with no storage servers: what it has had, in memory, and nothing to ask. */
export function noServers(cache: StorageServerLink['cache']): WroteLink {
  return {
    cache, on: () => () => {}, keep: () => {}, renewBlobs: async () => {}, putBlob: async () => 0,
    getEach: async () => ({ asked: 0, answers: [] }), putEach: async () => [],
    getBlob: async (hash) => { const s = await cache.get(await blobAddress(hash)).catch(() => null); return s ? openBlob(hash, s) : null; },
  } as WroteLink;
}

/** The first that is not null; null when none is. */
function firstOf<T>(asks: Promise<T | null>[]): Promise<T | null> {
  return new Promise((resolve) => {
    let open = asks.length;
    if (!open) resolve(null);
    for (const a of asks) void a.catch(() => null).then((v) => { if (v !== null) resolve(v); else if (--open === 0) resolve(null); });
  });
}

/** Lists from the mesh kept for one writer: one for each device away from the servers, the newest. */
const MAX_NEAR = 4;
/** How long a peer that is itself reading a list is waited for before it answers with what it has. */
const READING_MS = 1_500;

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

  constructor(private readonly link: WroteLink, readonly pub: string, readonly qpub: string) {
    const room: PagesRoom = {
      get: async () => (this.current ? { value: { v: 1, enc: false, root: this.current.root } } : null),
      put: async (_space, _key, value) => this.putRoot((value as { root: unknown }).root),
    };
    this.pages = new PeerPigeonPages(room, this.blobs(), { name: `peerpigeon-wrote:${pub}`, search: false, pageBytes: PAGE_BYTES, lease: true });
  }

  private where(): Promise<{ room: string; slot: string }> {
    return (this.place ??= wroteRoomOf(this.pub, this.qpub).then(async (room) => ({ room, slot: await wroteSlotOf(room) })));
  }

  // ---------------------------------------------------------------- the mesh (§20.10)

  /** Roots of this writer's devices that were away from the servers, by `near`, the newest last. */
  private readonly nears = new Map<string, { rec: Omit<ServerRecord, 'wh'>; root: WroteRoot; pages: PeerPigeonPages }>();
  private readonly meshes = new Set<{ mesh: WroteMesh; peer: string }>();
  private meshReads = 0;
  private meshDone: (() => void)[] = [];

  /** Pages from the link (this page's own, its neighbours', the servers'), or from the peer asked now. */
  private blobs(): Pick<StorageServerLink, 'getBlob' | 'putBlob' | 'renewBlobs'> {
    return {
      putBlob: (b, o) => this.link.putBlob(b, o),
      renewBlobs: (h) => this.link.renewBlobs(h),
      getBlob: async (hash) => {
        const address = await blobAddress(hash), list = (await this.where()).room;
        return firstOf([
          this.link.getBlob(hash),
          ...[...this.meshes].map(async ({ mesh, peer }) => {
            const sealed = (await mesh.ask(peer, list, { addrs: [address] }))?.blobs?.[address];
            const bytes = sealed ? await openBlob(hash, sealed) : null;
            if (bytes) void this.link.cache.put(address, sealed!).catch(() => {});
            return bytes;
          }),
        ]);
      },
    };
  }

  private reader(root: WroteRoot): PeerPigeonPages {
    return new PeerPigeonPages({ get: async () => ({ value: { v: 1, enc: false, root: root.root } }), put: async () => {} }, this.blobs(), { name: `peerpigeon-wrote:${this.pub}`, search: false, pageBytes: PAGE_BYTES });
  }

  /** A root a peer gave: kept when it holds and is newer than the one had. */
  private async takeGiven(rec: unknown): Promise<void> {
    const r = await wroteRootOf(rec as ServerRecord);
    if (!r || r.pub !== this.pub || r.qpub !== this.qpub) return;
    if (!r.near) { await this.take(r); return; }
    if ((this.nears.get(r.near)?.root.seq ?? -1) >= r.seq) return;
    const { room, slot, tag, at, blob } = rec as ServerRecord;
    this.nears.delete(r.near);
    this.nears.set(r.near, { rec: { room, slot, tag, at, blob }, root: r, pages: await this.reader(r).load() });
    while (this.nears.size > MAX_NEAR) this.nears.delete(this.nears.keys().next().value as string);
  }

  /** Whether any root had so far proves it. */
  private async had(ok: (e: [string, number] | undefined) => boolean, k: string): Promise<boolean> {
    if (this.current && ok(await this.entry(k).catch(() => undefined))) return true;
    for (const { pages } of [...this.nears.values()].reverse()) if (ok(await this.entry(k, pages).catch(() => undefined))) return true;
    return false;
  }

  /** Asks the mesh, the peer nearest the change first, until one's list proves it. */
  private async fromMesh(mesh: WroteMesh, ok: (e: [string, number] | undefined) => boolean, k: string): Promise<boolean> {
    const list = (await this.where()).room;
    this.meshReads++;
    try {
      for (const peer of mesh.peers) {
        const have: Record<string, number> = { ...(this.current ? { '': this.current.seq } : {}) };
        for (const [near, n] of this.nears) have[near] = n.root.seq;
        const given = await mesh.ask(peer, list, { have }).catch(() => null);
        if (!given) continue;
        for (const rec of (given.roots ?? []).slice(0, MAX_NEAR + 1)) await this.takeGiven(rec);
        const at = { mesh, peer };
        this.meshes.add(at);
        try { if (await this.had(ok, k)) return true; } finally { this.meshes.delete(at); }
      }
      return false;
    } finally { if (--this.meshReads === 0) for (const done of this.meshDone.splice(0)) done(); }
  }

  /** What this node has of the list that is newer than `have`, for a peer that asks. */
  async give(have: Record<string, unknown> = {}): Promise<Omit<ServerRecord, 'wh'>[]> {
    if (this.meshReads) await Promise.race([new Promise<void>((r) => this.meshDone.push(r)), new Promise((r) => setTimeout(r, READING_MS))]);
    if (this.keys) await this.makeNear();
    const newer = (near: string, seq: number) => !(typeof have[near] === 'number' && (have[near] as number) >= seq);
    const out: Omit<ServerRecord, 'wh'>[] = [];
    if (this.current && newer('', this.current.seq)) out.push(await this.record(this.current));
    for (const n of this.nears.values()) if (newer(n.root.near, n.root.seq)) out.push(n.rec);
    return out;
  }
  /** Whether this node has anything of it to give. */
  get held(): boolean { return !!this.current || this.nears.size > 0 || this.waiting.size > 0; }
  /** A page of this device's own list, as sealed. */
  page(address: string): Uint8Array | undefined { return this.ownPages.get(address); }

  private async record(root: WroteRoot): Promise<Omit<ServerRecord, 'wh'>> {
    const { room, slot } = await this.where();
    return { room, slot, tag: await wroteTag(), at: root.seq, blob: root };
  }

  /** This device's own list of what the servers have not been seen to have: its pages, kept while it is used. */
  private readonly ownPages = new Map<string, Uint8Array>();
  private readonly nearId = [...globalThis.crypto.getRandomValues(new Uint8Array(8))].map((x) => x.toString(16).padStart(2, '0')).join('');
  private nearPages: PeerPigeonPages | null = null;
  private nearRoot: unknown = null;
  private readonly nearHas = new Map<string, WroteItem>();
  private makingNear: Promise<void> = Promise.resolve();
  private nearMade = 0;
  private makeNear(): Promise<void> {
    return (this.makingNear = this.makingNear.catch(() => {}).then(async () => {
      const keys = this.keys;
      const items = [...this.waiting.values()].filter((i) => this.nearHas.get(i.k)?.v !== i.v);
      if (!keys || !items.length) return;
      this.nearPages ??= new PeerPigeonPages({
        get: async () => (this.nearRoot ? { value: { v: 1, enc: false, root: this.nearRoot } } : null),
        put: async (_s, _k, value) => { this.nearRoot = (value as { root: unknown }).root; },
      }, {
        putBlob: async (bytes) => { const { address, sealed } = await sealBlob(bytes); this.ownPages.set(address, sealed); return 1; },
        getBlob: async (hash) => { const s = this.ownPages.get(await blobAddress(hash)); return s ? openBlob(hash, s) : null; },
        // Told every page still used: the others go.
        renewBlobs: async (hashes) => { const used = new Set(await Promise.all(hashes.map(blobAddress))); for (const a of [...this.ownPages.keys()]) if (!used.has(a)) this.ownPages.delete(a); },
      }, { name: `peerpigeon-wrote:${this.pub}`, search: false, pageBytes: PAGE_BYTES });
      await this.nearPages.setMany(items.map((i) => [i.k, [i.v, i.at]] as [string, unknown]));
      for (const i of items) this.nearHas.set(i.k, i);
      if (++this.nearMade % 32 === 0) await this.nearPages.renew();
      const seq = Math.max(Date.now(), (this.nears.get(this.nearId)?.root.seq ?? 0) + 1);
      const bare = { pp: WROTE as 'pp-wrote-v1', pub: this.pub, qpub: this.qpub, seq, prev: 0, near: this.nearId, root: structuredClone(this.nearRoot) };
      const root: WroteRoot = { ...bare, qsig: await signMessage(wroteText(bare), keys) };
      this.nears.delete(this.nearId);
      this.nears.set(this.nearId, { rec: await this.record(root), root, pages: this.nearPages });
    }));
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
      best = await wroteRootOf(rec);
      if (best && !best.near) break;
      best = null;
    }
    if (best) await this.take(best);
    if (this.current && answers.length) { this.readAt = Date.now(); return 'ok'; }
    if (!answers.length) return 'unreached';
    // "There is none" starts a list, so it takes every server of the room to say so.
    return answers.length === asked ? 'none' : 'unreached';
  }

  private async entry(k: string, pages = this.pages): Promise<[string, number] | undefined> {
    const e = await pages.get<[string, number]>(k);
    return Array.isArray(e) && typeof e[0] === 'string' && typeof e[1] === 'number' ? e : undefined;
  }

  /**
   * Whether the list holds this entry (§20.6). v null: only that the slot was written at that time (§20.8).
   * mesh: peers to ask too; `first` when the change came from them, else after the servers.
   */
  async holds(k: string, v: string | null, at: number, mesh?: { via: WroteMesh; first: boolean }): Promise<Proof> {
    const ok = (e: [string, number] | undefined) => !!e && e[1] === at && (v === null || e[0] === v);
    if (this.keys) await this.makeNear().catch(() => {});
    if (await this.had(ok, k)) return 'proven';
    if (mesh?.first && await this.fromMesh(mesh.via, ok, k)) return 'proven';
    const said = await this.fromServers(k, ok, at);
    if (said !== 'proven' && mesh && !mesh.first && await this.fromMesh(mesh.via, ok, k)) return 'proven';
    return said;
  }

  private async fromServers(k: string, ok: (e: [string, number] | undefined) => boolean, at: number): Promise<Proof> {
    try {
      // Read a moment ago, and newer than the record by far: what it lacks, it lacks.
      if (this.current && Date.now() - this.readAt < FRESH_MS && this.current.seq > at + FRESH_MS) return 'unproven';
      const before = this.seq;
      const now = await this.refresh();
      if (this.current && this.seq !== before && ok(await this.entry(k))) return 'proven';
      return now === 'ok' && this.seq >= at ? 'unproven' : 'unknown';
    } catch { return 'unknown'; }
  }

  /** Whether its root has been read (from the servers, or kept from them). */
  get read(): boolean { return !!this.current; }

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
          void wroteRootOf(event.rec).then(async (r) => { if (r && !r.near && await this.take(r) && this.waiting.size) await this.flush(); }).catch(() => {});
        }
      });
      this.link.keep(room);
    });
    return this;
  }

  /** Whether everything given to add is in the list on the servers as last written. */
  async settled(): Promise<boolean> { return !this.waiting.size || await this.flush(); }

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
    const bare = { pp: WROTE as 'pp-wrote-v1', pub: this.pub, qpub: this.qpub, seq, prev, near: '', root };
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
  private static readonly books = new WeakMap<WroteLink, WroteBook>();
  static of(link: WroteLink): WroteBook {
    let b = this.books.get(link);
    if (!b) this.books.set(link, (b = new WroteBook(link)));
    return b;
  }
  private readonly lists = new Map<string, WroteList>();
  private readonly mine = new Map<string, WroteList>();
  private constructor(private readonly link: WroteLink) {}
  /** The lists by their room (§20.2), for a peer that asks. */
  private readonly byRoom = new Map<string, WroteList>();
  private made(list: WroteList): WroteList {
    void wroteRoomOf(list.pub, list.qpub).then((room) => { this.byRoom.set(room, list); });
    return list;
  }
  list(room: string): WroteList | null { return this.byRoom.get(room) ?? null; }
  /** A page a peer asks for by address, sealed. */
  async page(address: string): Promise<Uint8Array | null> {
    for (const l of this.mine.values()) { const p = l.page(address); if (p) return p; }
    return await this.link.cache.get(address).catch(() => null);
  }

  /** Someone's list, to read. */
  reader(pub: string, qpub: string): WroteList {
    const id = `${pub}:${qpub}`;
    const own = this.mine.get(id);
    if (own) return own;
    const l = this.lists.get(id) ?? this.made(new WroteList(this.link, pub, qpub));
    this.lists.delete(id); this.lists.set(id, l);
    if (this.lists.size > MAX_READERS) {
      const old = this.lists.keys().next().value as string, gone = this.lists.get(old);
      this.lists.delete(old);
      for (const [room, kept] of this.byRoom) if (kept === gone) this.byRoom.delete(room);
    }
    return l;
  }
  /** One's own list, to write. */
  writer(keys: WroteKeys): WroteList {
    const id = `${keys.pub}:${keys.qpub}`;
    let l = this.mine.get(id);
    if (!l) { l = this.lists.get(id) ?? this.made(new WroteList(this.link, keys.pub, keys.qpub)); this.lists.delete(id); this.mine.set(id, l); }
    return l.own(keys);
  }
}
