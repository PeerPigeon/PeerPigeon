/**
 * Pages: a sorted key/value store of any size kept on the mesh, with full text search.
 *
 * Any key (a string: colons, pipes, quotes, newlines, emoji, empty) and any JSON value. Entries are kept
 * in pages, sorted by key (JavaScript's string order, the same everywhere), each page a few tens of KB.
 * A lookup reads only the pages it needs: a binary search over the pages' first keys, then over the
 * entries of one page. Pages never change once written (a change writes a new page): each is a blob on
 * the storage servers, named by its hash (StorageServerLink.putBlob), so it is cached and shared between
 * pages as files are, and a page read once never has to be read again. The pages store's one changing record is
 * its root ('pages' in a storage room): which pages it has, how many entries, the search statistics.
 *
 * Full text search: every piece of text in a value (strings anywhere in it, nested too) is split into
 * words (Intl.Segmenter, so languages written without spaces split too), lower-cased and with accents
 * taken off, and indexed in a second tree of pages beside the entries: a word's entries sort together,
 * so a word, a word's start (lov*) and a phrase ("loved the world") each read only the pages for their
 * words. Results are ranked by BM25.
 *
 * Plain or encrypted: with a passphrase, the root and every page are encrypted on this device (AES-GCM,
 * a key made from the passphrase and the pages store's name) before they leave it; the storage servers, and
 * anyone without the passphrase, get only ciphertext. Searching works the same: it happens here, after
 * decrypting. What still shows: how many pages there are and their sizes, and which pages are read.
 *
 * Nothing here blocks the page for long: work over many entries hands control back now and then.
 * One writer at a time: two devices changing one pages store at the same moment keep the last root written.
 */
import { subtle } from './subtle.js';

/** Where a pages store's pages live (StorageServerLink): blobs named by their SHA-256. */
export interface PagesBlobs {
  putBlob(bytes: Uint8Array, options?: { lease?: boolean }): Promise<number>;
  getBlob(hash: string): Promise<Uint8Array | null>;
  /** Pages put with a lease, still in use: the servers start their time again. */
  renewBlobs?(hashes: string[]): Promise<void>;
}
/** Where a pages store's root lives (a PeerPigeonStorage room). */
export interface PagesRoom {
  put(space: 'public', key: string, value: unknown, options?: { waitForServers?: boolean }): Promise<unknown>;
  fetch?(space: 'public', key: string): Promise<{ value: unknown } | null>;
  get(space: 'public', key: string): Promise<{ value: unknown } | null>;
}
export interface PagesOptions {
  /** The pages store's name (with the passphrase, it makes the key). */
  name: string;
  /** Encrypt the pages store with this passphrase (every device that reads it needs it). */
  passphrase?: string;
  /**
   * Or encrypt it with a secret that is already long and random (a storage room's): its key is made from
   * it at once, without the slow stretching a passphrase needs.
   */
  secret?: string;
  /** A page's size, roughly (bytes of JSON): 32 KB by default. */
  pageBytes?: number;
  /** Index text for search: true by default. */
  search?: boolean;
  /**
   * Pages that expire on the servers unless renewed (renew()): for a pages store whose entries are kept apart
   * too, as a storage room's are. A pages store that is its entries' only copy keeps its pages for good.
   */
  lease?: boolean;
  /** What of an entry is indexed for search (by default, the whole value): its text is found anywhere in it. */
  text?: (key: string, value: unknown) => unknown;
}
export interface PagesRange {
  /** Keys from this one (included) ... */
  gte?: string;
  /** ... or after this one. */
  gt?: string;
  /** Up to this one (included) ... */
  lte?: string;
  /** ... or before this one. */
  lt?: string;
  /** Only keys starting with this. */
  prefix?: string;
  limit?: number;
}
export interface PagesHit<T = unknown> { key: string; score: number; value?: T }
export interface PagesSearchResult<T = unknown> { hits: PagesHit<T>[]; total: number; ms: number }
export interface PagesProgress { done: number; total: number; stage: 'reading' | 'indexing' | 'writing' }

const ROOT_KEY = 'pages';
const DEFAULT_PAGE_BYTES = 32 * 1024;
const PAGES_PER_CHUNK = 256;
/** Between two separate pieces of text in a value: a phrase never runs from one into the next. */
const PIECE_GAP = 1000;
const MAX_TERM = 64;
const BM25_K1 = 1.2;
const BM25_B = 0.75;
const LANES = 6;
/** Pages read at once (a search's results, the pages after the one a scan is on). */
const READ_LANES = 16;
const READ_AHEAD = 4;
/** Each item through f, `n` at a time; the results in order. */
async function inLanes<T, R>(items: T[], n: number, f: (x: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => { while (next < items.length) { const i = next++; out[i] = await f(items[i]); } }));
  return out;
}
/** Tries to have the storage servers take a page. */
const PUT_TRIES = 5;

interface PageRef { h: string; first: string; n: number; size: number }
interface ChunkRef { h: string; first: string; pages: number; n: number }
interface Tree { chunks: ChunkRef[]; n: number }
/**
 * index: how the search index is written. 2: each of a word's entries holds its document's length first,
 * then where the word is in it, so ranking needs nothing else. (1, the first pages stores: positions only.)
 */
interface Root { v: 1; kind: 'peerpigeon-pages'; trees: { d: Tree; i: Tree }; docs: number; words: number; nextDoc: number; search: boolean; index?: 1 | 2; at: number }
type Entry = [string, unknown];
/** A change to a tree: undefined deletes the key. */
type Change = [string, unknown | undefined];

const emptyRoot = (search: boolean): Root => ({ v: 1, kind: 'peerpigeon-pages', trees: { d: { chunks: [], n: 0 }, i: { chunks: [], n: 0 } }, docs: 0, words: 0, nextDoc: 0, search, index: 2, at: 0 });
const turn = () => new Promise<void>((r) => setTimeout(r, 0));
const hex = (b: ArrayBuffer | Uint8Array) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
const enc = new TextEncoder();
const dec = new TextDecoder();
const b64 = (b: Uint8Array) => { let s = ''; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000)); return btoa(s); };
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const sizeOf = (e: Entry) => JSON.stringify(e).length + 1;

/** The last index in a sorted list whose first key is at or before `key` (0 when it is before them all). */
function spot<T>(list: T[], key: string, first: (x: T) => string): number {
  let lo = 0, hi = list.length - 1, at = 0;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (first(list[mid]) <= key) { at = mid; lo = mid + 1; } else hi = mid - 1;
  }
  return at;
}
/** The index of `key` in sorted entries, or where it would go (negative: -(place) - 1). */
function find(entries: Entry[], key: string): number {
  let lo = 0, hi = entries.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1, k = entries[mid][0];
    if (k === key) return mid;
    if (k < key) lo = mid + 1; else hi = mid - 1;
  }
  return -lo - 1;
}

/**
 * Changes sorted by key, the last one to a key winning, without holding the page: sorted in runs, then
 * the runs merged, handing control back between them.
 */
async function sortChanges(list: Change[]): Promise<Change[]> {
  const RUN = 8192;
  const tagged: (readonly [Change, number])[] = new Array(list.length);
  for (let i = 0; i < list.length; i++) { tagged[i] = [list[i], i]; if (i % 100_000 === 0) await turn(); }
  const cmp = (a: readonly [Change, number], b: readonly [Change, number]) => (a[0][0] < b[0][0] ? -1 : a[0][0] > b[0][0] ? 1 : a[1] - b[1]);
  let runs: (readonly [Change, number])[][] = [];
  for (let i = 0; i < tagged.length; i += RUN) { runs.push(tagged.slice(i, i + RUN).sort(cmp)); await turn(); }
  while (runs.length > 1) {
    const next: (readonly [Change, number])[][] = [];
    for (let r = 0; r < runs.length; r += 2) {
      const a = runs[r], b = runs[r + 1];
      if (!b) { next.push(a); continue; }
      const out = new Array(a.length + b.length);
      let i = 0, j = 0, k = 0;
      while (i < a.length || j < b.length) {
        out[k++] = j >= b.length || (i < a.length && cmp(a[i], b[j]) <= 0) ? a[i++] : b[j++];
        if (k % 10_000 === 0) await turn();
      }
      next.push(out);
    }
    runs = next;
  }
  const out: Change[] = [];
  let n = 0;
  for (const [x] of runs[0] ?? []) {
    if (out.length && out[out.length - 1][0] === x[0]) out[out.length - 1] = x; else out.push(x);
    if (++n % 10_000 === 0) await turn();
  }
  return out;
}

// ------------------------------------------------------------------ words

const segmenter = (() => { try { return typeof Intl !== 'undefined' && 'Segmenter' in Intl ? new (Intl as unknown as { Segmenter: new (l?: string, o?: object) => { segment(t: string): Iterable<{ segment: string; isWordLike?: boolean }> } }).Segmenter(undefined, { granularity: 'word' }) : null; } catch { return null; } })();
/** A word as it is indexed and searched: lower case, no accents, compatible forms folded (ﬁ: fi). */
export function pagesTerm(word: string): string {
  return word.normalize('NFKD').replace(/\p{M}+/gu, '').toLowerCase().normalize('NFC').slice(0, MAX_TERM);
}
/** The words of a text, as indexed. */
export function pagesWords(text: string): string[] {
  const out: string[] = [];
  if (segmenter) {
    for (const s of segmenter.segment(text)) if (s.isWordLike) { const t = pagesTerm(s.segment); if (t && !/\s/.test(t)) out.push(t); }
  } else {
    for (const m of text.matchAll(/[\p{L}\p{N}]+(?:['’][\p{L}\p{N}]+)*/gu)) { const t = pagesTerm(m[0]); if (t) out.push(t); }
  }
  return out;
}
/** Every word in a value with its positions; and how many words it has. */
function wordsOf(value: unknown): { terms: Map<string, number[]>; length: number } {
  const terms = new Map<string, number[]>();
  let pos = 0, length = 0;
  const walk = (v: unknown, depth: number): void => {
    if (depth > 64 || v === null || v === undefined) return;
    if (typeof v === 'string') {
      for (const t of pagesWords(v)) { let l = terms.get(t); if (!l) terms.set(t, l = []); l.push(pos++); length++; }
      pos += PIECE_GAP;
    } else if (Array.isArray(v)) for (const x of v) walk(x, depth + 1);
    else if (typeof v === 'object') for (const k of Object.keys(v as object).sort()) walk((v as Record<string, unknown>)[k], depth + 1);
  };
  walk(value, 0);
  return { terms, length };
}
// Index keys (the index tree): a word's entries for each document; each document's key and length; each
// key's document. A space separates the parts: an indexed word has none, a document number has none,
// and a key, which may, is always last.
const postingKey = (term: string, doc: string) => `t ${term} ${doc}`;
const docKey = (doc: string) => `d ${doc}`;
const keyKey = (key: string) => `k ${key}`;

// ------------------------------------------------------------------ the pages store

export class PeerPigeonPages {
  readonly name: string;
  readonly encrypted: boolean;
  private readonly room: PagesRoom;
  private readonly blobs: PagesBlobs;
  private readonly pageBytes: number;
  private readonly wantSearch: boolean;
  private readonly passphrase: string;
  private readonly secret: string;
  private key: CryptoKey | null = null;
  private root: Root | null = null;
  /** Pages and chunks by hash: they never change, so once read they are kept (a few hundred at most). */
  private readonly cache = new Map<string, unknown>();
  /** Pages being read now: asked for twice, read once. */
  private readonly reading = new Map<string, Promise<unknown>>();
  private writing: Promise<unknown> = Promise.resolve();
  private readonly textOf: (key: string, value: unknown) => unknown;
  private readonly lease: boolean;

  constructor(room: PagesRoom, blobs: PagesBlobs, options: PagesOptions) {
    const name = String(options?.name ?? '').trim();
    if (!name) throw new Error('A pages store needs a name');
    this.name = name;
    this.room = room;
    this.blobs = blobs;
    this.passphrase = String(options.passphrase ?? '');
    this.secret = String(options.secret ?? '');
    this.encrypted = !!(this.passphrase || this.secret);
    this.pageBytes = Math.max(4096, Math.min(120_000, Number(options.pageBytes) || DEFAULT_PAGE_BYTES));
    this.wantSearch = options.search !== false;
    this.textOf = typeof options.text === 'function' ? options.text : (_key, value) => value;
    this.lease = options.lease === true;
  }

  // ---------------------------------------------------------------- sealing

  private async cryptoKey(): Promise<CryptoKey> {
    if (this.key) return this.key;
    if (this.secret) {
      const raw = await subtle().digest('SHA-256', enc.encode(`peerpigeon-pages-key-v1|${this.name}|${this.secret}`) as BufferSource);
      this.key = await subtle().importKey('raw', raw, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
      return this.key;
    }
    const base = await subtle().importKey('raw', enc.encode(this.passphrase) as BufferSource, 'PBKDF2', false, ['deriveKey']);
    this.key = await subtle().deriveKey(
      { name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode(`peerpigeon-pages-v1|${this.name}`), iterations: 210_000 },
      base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'],
    );
    return this.key;
  }
  /** What leaves this device: the JSON, or (with a passphrase) its ciphertext with its IV in front. */
  private async seal(value: unknown): Promise<Uint8Array> {
    const plain = enc.encode(JSON.stringify(value));
    if (!this.encrypted) return plain;
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = new Uint8Array(await subtle().encrypt({ name: 'AES-GCM', iv }, await this.cryptoKey(), plain as BufferSource));
    const out = new Uint8Array(12 + ct.length);
    out.set(iv); out.set(ct, 12);
    return out;
  }
  private async open(bytes: Uint8Array): Promise<unknown> {
    if (!this.encrypted) return JSON.parse(dec.decode(bytes));
    if (bytes.length < 29) throw new Error('Not this pages store’s data');
    try {
      const plain = await subtle().decrypt({ name: 'AES-GCM', iv: bytes.subarray(0, 12) as BufferSource }, await this.cryptoKey(), bytes.subarray(12) as BufferSource);
      return JSON.parse(dec.decode(plain));
    } catch { throw new Error('This pages store can’t be read with that passphrase'); }
  }

  // ---------------------------------------------------------------- blobs and the root

  private async putObject(value: unknown): Promise<string> {
    const bytes = await this.seal(value);
    const h = hex(await subtle().digest('SHA-256', bytes as BufferSource));
    // A server that didn't answer in time is asked again (a few times, waiting longer each time).
    let took = 0;
    for (let attempt = 0; attempt < PUT_TRIES && !took; attempt++) {
      if (attempt) await new Promise((r) => setTimeout(r, 1000 * attempt));
      took = await this.blobs.putBlob(bytes, this.lease ? { lease: true } : undefined).catch((e) => { if (/at most/.test(String(e?.message))) throw new Error('An entry is too big for a page of the pages store (about 150 KB at most)'); return 0; });
    }
    if (!took) throw new Error('No storage server took a page of the pages store: try again once they are linked');
    this.cache.set(h, value);
    return h;
  }
  private async getObject<T>(h: string): Promise<T> {
    const kept = this.cache.get(h);
    if (kept !== undefined) { this.cache.delete(h); this.cache.set(h, kept); return kept as T; }
    let read = this.reading.get(h);
    if (!read) {
      read = (async () => {
        const bytes = await this.blobs.getBlob(h);
        if (!bytes) throw new Error('A page of the pages could not be found on the mesh just now');
        const value = await this.open(bytes);
        this.cache.set(h, value);
        if (this.cache.size > 1024) this.cache.delete(this.cache.keys().next().value as string);
        return value;
      })().finally(() => this.reading.delete(h));
      this.reading.set(h, read);
    }
    return (await read) as T;
  }
  /** Pages wanted soon, asked for now (in the background): the read waits on them only if it gets there first. */
  private readAhead(hashes: string[]): void {
    for (const h of hashes) if (!this.cache.has(h) && !this.reading.has(h)) void this.getObject(h).catch(() => {});
  }

  /** The pages store's root, as the storage servers have it now (a new pages store: an empty one). */
  async load(): Promise<this> {
    const rec = (await this.room.fetch?.('public', ROOT_KEY).catch(() => null)) ?? (await this.room.get('public', ROOT_KEY).catch(() => null));
    const raw = rec?.value as { v?: number; enc?: boolean; d?: string; root?: Root } | undefined;
    if (!raw) { this.root = emptyRoot(this.wantSearch); return this; }
    if (!!raw.enc !== this.encrypted) throw new Error(raw.enc ? 'This pages store is encrypted: open it with its passphrase' : 'This pages store isn’t encrypted: open it without a passphrase');
    const root = (raw.enc ? await this.open(unb64(String(raw.d ?? ''))) : raw.root) as Root;
    if (!root || root.kind !== 'peerpigeon-pages' || root.v !== 1) throw new Error('Not a pages store');
    this.root = root;
    return this;
  }
  /**
   * Every page and chunk the pages store's root names, renewed on the servers (a pages store with a lease): resolves
   * with how many. Whether they could all be read is checked too: false when one is gone.
   */
  async renew(): Promise<{ renewed: number; whole: boolean }> {
    if (!this.lease || !this.blobs.renewBlobs) return { renewed: 0, whole: true };
    const root = await this.rootNow();
    const hashes: string[] = [];
    let whole = true;
    for (const tree of [root.trees.d, root.trees.i]) {
      for (const c of tree.chunks) {
        hashes.push(c.h);
        try { for (const p of (await this.getObject<{ pages: PageRef[] }>(c.h)).pages) hashes.push(p.h); } catch { whole = false; }
      }
    }
    await this.blobs.renewBlobs(hashes);
    return { renewed: hashes.length, whole };
  }

  /** Starts the pages store again, empty (its pages gone from the servers): written by the next change. */
  startOver(): void { this.root = emptyRoot(this.wantSearch); this.cache.clear(); }

  private async rootNow(): Promise<Root> { if (!this.root) await this.load(); return this.root!; }
  private async saveRoot(root: Root): Promise<void> {
    root.at = Date.now();
    const value = this.encrypted ? { v: 1, enc: true, d: b64(await this.seal(root)) } : { v: 1, enc: false, root };
    await this.room.put('public', ROOT_KEY, value, { waitForServers: true });
    this.root = root;
  }

  // ---------------------------------------------------------------- reading a tree

  private async pagesOf(tree: Tree): Promise<PageRef[]> {
    const all: PageRef[] = [];
    for (const c of tree.chunks) all.push(...(await this.getObject<{ pages: PageRef[] }>(c.h)).pages);
    return all;
  }
  /** The page a key belongs on, and its entries. */
  private async pageFor(tree: Tree, key: string): Promise<Entry[] | null> {
    if (!tree.chunks.length) return null;
    const chunk = await this.getObject<{ pages: PageRef[] }>(tree.chunks[spot(tree.chunks, key, (c) => c.first)].h);
    if (!chunk.pages.length) return null;
    return (await this.getObject<{ e: Entry[] }>(chunk.pages[spot(chunk.pages, key, (p) => p.first)].h)).e;
  }
  private async treeGet(tree: Tree, key: string): Promise<unknown> {
    const e = await this.pageFor(tree, key);
    if (!e) return undefined;
    const i = find(e, key);
    return i >= 0 ? e[i][1] : undefined;
  }
  /** Entries in key order from where a range starts, across pages, as long as `go` says so. */
  private async *treeScan(tree: Tree, range: PagesRange): AsyncGenerator<Entry> {
    if (!tree.chunks.length) return;
    const from = range.gte ?? range.gt ?? range.prefix ?? '';
    const before = (k: string) => (range.gte !== undefined && k < range.gte) || (range.gt !== undefined && k <= range.gt) || (range.prefix !== undefined && k < range.prefix);
    const after = (k: string) => (range.lte !== undefined && k > range.lte) || (range.lt !== undefined && k >= range.lt) || (range.prefix !== undefined && !k.startsWith(range.prefix) && k > range.prefix);
    let n = 0;
    for (let c = spot(tree.chunks, from, (x) => x.first); c < tree.chunks.length; c++) {
      const pages = (await this.getObject<{ pages: PageRef[] }>(tree.chunks[c].h)).pages;
      for (let p = c === spot(tree.chunks, from, (x) => x.first) ? spot(pages, from, (x) => x.first) : 0; p < pages.length; p++) {
        this.readAhead(pages.slice(p + 1, p + 1 + READ_AHEAD).map((x) => x.h));
        const e = (await this.getObject<{ e: Entry[] }>(pages[p].h)).e;
        let i = 0;
        if (from) { const at = find(e, from); i = at >= 0 ? at : -at - 1; }
        for (; i < e.length; i++) {
          const k = e[i][0];
          if (before(k)) continue;
          if (after(k)) return;
          yield e[i];
          if (range.limit && n + 1 >= range.limit) return;
          if (++n % 2000 === 0) await turn();
        }
      }
    }
  }

  // ---------------------------------------------------------------- changing a tree

  /**
   * Changes (sorted by key, one per key) made to a tree: each page they land on is merged with them and
   * written again as one or more pages; the pages they don't touch stay as they are.
   */
  private async treeApply(tree: Tree, changes: Change[], progress?: (n: number) => void): Promise<Tree> {
    if (!changes.length) return tree;
    const old = await this.pagesOf(tree);
    const out: PageRef[] = [];
    let c = 0, n = tree.n, written = 0;
    const writes: Promise<void>[] = [];
    let lanes = 0;
    const write = async (entries: Entry[], into: PageRef[]) => {
      const ref: PageRef = { h: '', first: entries[0][0], n: entries.length, size: 0 };
      into.push(ref);
      const job = (async () => {
        while (lanes >= LANES) await turn();
        lanes++;
        try { ref.h = await this.putObject({ e: entries }); } finally { lanes--; }
        progress?.(++written);
      })();
      writes.push(job);
    };
    /** Entries split into pages of about pageBytes each. */
    const cut = async (entries: Entry[], into: PageRef[]) => {
      let start = 0, bytes = 0;
      for (let i = 0; i < entries.length; i++) {
        const s = sizeOf(entries[i]);
        if (bytes + s > this.pageBytes && i > start) { await write(entries.slice(start, i), into); start = i; bytes = 0; }
        bytes += s;
        if (i % 1000 === 0) await turn();
      }
      if (start < entries.length) await write(entries.slice(start), into);
    };
    if (!old.length) {
      const entries: Entry[] = [];
      for (let i = 0; i < changes.length; i++) { if (changes[i][1] !== undefined) entries.push(changes[i] as Entry); if (i % 50_000 === 0) await turn(); }
      n = entries.length;
      if (entries.length) await cut(entries, out);
    } else {
      for (let p = 0; p < old.length; p++) {
        // This page holds keys from its first to the next page's (the first page also everything before it).
        const next = p + 1 < old.length ? old[p + 1].first : null;
        const mine: Change[] = [];
        while (c < changes.length && (next === null || changes[c][0] < next)) mine.push(changes[c++]);
        if (!mine.length) { out.push(old[p]); continue; }
        const was = (await this.getObject<{ e: Entry[] }>(old[p].h)).e;
        const merged: Entry[] = [];
        let i = 0, j = 0;
        while (i < was.length || j < mine.length) {
          if (j >= mine.length || (i < was.length && was[i][0] < mine[j][0])) { merged.push(was[i++]); continue; }
          if (i < was.length && was[i][0] === mine[j][0]) { i++; n--; }
          const [k, v] = mine[j++];
          if (v !== undefined) { merged.push([k, v]); n++; }
        }
        if (merged.length) await cut(merged, out);
        await turn();
      }
    }
    await Promise.all(writes);
    // Chunks: kept as they were where their pages are the same (no write).
    const chunks: ChunkRef[] = [];
    const oldChunks = new Map<string, ChunkRef>();
    for (const ch of tree.chunks) oldChunks.set((await this.getObject<{ pages: PageRef[] }>(ch.h)).pages.map((x) => x.h).join(','), ch);
    for (let i = 0; i < out.length; i += PAGES_PER_CHUNK) {
      const pages = out.slice(i, i + PAGES_PER_CHUNK);
      const same = oldChunks.get(pages.map((x) => x.h).join(','));
      chunks.push(same ?? { h: await this.putObject({ pages }), first: pages[0].first, pages: pages.length, n: pages.reduce((a, x) => a + x.n, 0) });
    }
    return { chunks, n };
  }

  /** One write at a time: each starts from the root the last one left. */
  private serial<T>(f: () => Promise<T>): Promise<T> {
    const run = this.writing.then(f, f);
    this.writing = run.catch(() => {});
    return run;
  }

  // ---------------------------------------------------------------- what an app uses

  /** How big the pages store is. */
  async stats(): Promise<{ entries: number; pages: number; indexEntries: number; indexPages: number; encrypted: boolean; search: boolean; updatedAt: number }> {
    const r = await this.rootNow();
    const pages = (t: Tree) => t.chunks.reduce((a, c) => a + c.pages, 0);
    return { entries: r.trees.d.n, pages: pages(r.trees.d), indexEntries: r.trees.i.n, indexPages: pages(r.trees.i), encrypted: this.encrypted, search: r.search, updatedAt: r.at };
  }

  /** One entry's value (undefined: no such key). */
  async get<T = unknown>(key: string): Promise<T | undefined> {
    return (await this.treeGet((await this.rootNow()).trees.d, String(key))) as T | undefined;
  }

  /** Entries in key order: between keys, or starting with a prefix. */
  async *range<T = unknown>(range: PagesRange = {}): AsyncGenerator<[string, T]> {
    for await (const e of this.treeScan((await this.rootNow()).trees.d, range)) yield e as [string, T];
  }

  /** Several entries' values at once (their pages read side by side), in the order asked. */
  async getMany<T = unknown>(keys: string[]): Promise<(T | undefined)[]> {
    return inLanes(keys.map(String), READ_LANES, (k) => this.get<T>(k));
  }

  async set(key: string, value: unknown): Promise<void> { await this.setMany([[key, value]]); }
  async delete(key: string): Promise<void> { await this.setMany([[key, undefined]]); }

  /**
   * Many entries at once (an import): [key, value] pairs, or an object of them; a value of undefined
   * deletes its key. Much faster than one at a time: each page is written once.
   */
  setMany(entries: Iterable<[string, unknown]> | Record<string, unknown>, onProgress?: (p: PagesProgress) => void): Promise<{ written: number; pages: number }> {
    return this.serial(async () => {
      const list: Change[] = [];
      const iter = (typeof (entries as Iterable<unknown>)[Symbol.iterator] === 'function' ? entries : Object.entries(entries as Record<string, unknown>)) as Iterable<[string, unknown]>;
      for (const [k, v] of iter) {
        if (typeof k !== 'string') throw new Error('A key is a string');
        list.push([k, v === undefined ? undefined : JSON.parse(JSON.stringify(v))]);
      }
      // Sorted, the last change to a key winning.
      const changes = await sortChanges(list);
      const root: Root = JSON.parse(JSON.stringify(await this.rootNow()));
      if (root.search && root.trees.d.n && root.index !== 2) throw new Error('This pages store was made by an earlier version: import it again under a new name');
      const total = changes.length;
      let pagesWritten = 0;
      const index: Change[] = [];
      if (root.search) {
        // The words of what each key had (to take out of the index) and of what it has now.
        const fresh = !root.trees.d.n;
        for (let i = 0; i < changes.length; i++) {
          const [key, value] = changes[i];
          let doc: string | undefined;
          if (!fresh) {
            const had = await this.treeGet(root.trees.d, key);
            doc = had === undefined ? undefined : (await this.treeGet(root.trees.i, keyKey(key))) as string | undefined;
            if (had !== undefined && doc) {
              const { terms, length } = wordsOf(this.textOf(key, had));
              for (const t of terms.keys()) index.push([postingKey(t, doc), undefined]);
              root.docs--; root.words -= length;
              if (value === undefined) { index.push([docKey(doc), undefined], [keyKey(key), undefined]); }
            }
          }
          if (value !== undefined) {
            doc ??= (root.nextDoc++).toString(36);
            const { terms, length } = wordsOf(this.textOf(key, value));
            for (const [t, at] of terms) index.push([postingKey(t, doc), [length, ...at]]);
            index.push([docKey(doc), [key, length]], [keyKey(key), doc]);
            root.docs++; root.words += length;
          }
          if (i % 100 === 0) { onProgress?.({ done: i, total, stage: 'indexing' }); await turn(); }
        }
      }
      onProgress?.({ done: 0, total, stage: 'writing' });
      root.trees.d = await this.treeApply(root.trees.d, changes, () => onProgress?.({ done: ++pagesWritten, total, stage: 'writing' }));
      if (index.length) {
        // The index changes in key order, the last one to a key winning (an update deletes, then adds).
        const merged = await sortChanges(index);
        root.trees.i = await this.treeApply(root.trees.i, merged, () => onProgress?.({ done: ++pagesWritten, total, stage: 'writing' }));
      }
      await this.saveRoot(root);
      onProgress?.({ done: total, total, stage: 'writing' });
      return { written: total, pages: pagesWritten };
    });
  }

  /**
   * Full text search. Words must all be there (in any order); "a phrase" in quotes must be there as
   * written; a word ending in * matches every word starting with it (lov*). Best first (BM25).
   */
  async search<T = unknown>(query: string, options: { limit?: number; values?: boolean } = {}): Promise<PagesSearchResult<T>> {
    const started = Date.now();
    const root = await this.rootNow();
    if (!root.search) throw new Error('This pages store isn’t indexed for search');
    const limit = Math.max(1, Math.min(1000, options.limit ?? 20));
    const clauses: { kind: 'word' | 'prefix' | 'phrase'; terms: string[] }[] = [];
    for (const m of String(query ?? '').matchAll(/"([^"]*)"|(\S+)/g)) {
      if (m[1] !== undefined) { const terms = pagesWords(m[1]); if (terms.length) clauses.push({ kind: terms.length > 1 ? 'phrase' : 'word', terms }); continue; }
      const raw = m[2];
      const star = raw.endsWith('*');
      const terms = pagesWords(star ? raw.slice(0, -1) : raw);
      if (!terms.length) continue;
      if (star) { clauses.push(...terms.slice(0, -1).map((t) => ({ kind: 'word' as const, terms: [t] }))); clauses.push({ kind: 'prefix', terms: [terms[terms.length - 1]] }); }
      else clauses.push(...terms.map((t) => ({ kind: 'word' as const, terms: [t] })));
    }
    if (!clauses.length) return { hits: [], total: 0, ms: Date.now() - started };

    const tree = root.trees.i;
    /** A word's documents and where in each it is (a word's start: every word starting with it). */
    const withLength = root.index === 2;
    /** Each document's length, as its entries in the index give it (index 2). */
    const lengths = new Map<string, number>();
    const postings = async (term: string, prefix: boolean): Promise<Map<string, number[]>> => {
      const out = new Map<string, number[]>();
      for await (const [k, v] of this.treeScan(tree, { prefix: prefix ? `t ${term}` : `t ${term} ` })) {
        const doc = k.slice(k.lastIndexOf(' ') + 1);
        let at = v as number[];
        if (withLength) { lengths.set(doc, at[0]); at = at.slice(1); }
        const had = out.get(doc);
        if (had) had.push(...at); else out.set(doc, [...at]);
      }
      return out;
    };
    const scored: { doc: string; tf: number[]; df: number[] }[] = [];
    let docs: Map<string, number[]> | null = null as Map<string, number[]> | null;
    const perClause: { tf: Map<string, number>; df: number }[] = [];
    for (const c of clauses) {
      let hits: Map<string, number[]>;
      if (c.kind === 'phrase') {
        const lists = [];
        for (const t of c.terms) lists.push(await postings(t, false));
        hits = new Map();
        for (const [doc, first] of lists[0]) {
          if (!lists.every((l) => l.has(doc))) continue;
          const sets = lists.map((l) => new Set(l.get(doc)));
          const at = first.filter((p) => sets.every((s, i) => s.has(p + i)));
          if (at.length) hits.set(doc, at);
        }
      } else hits = await postings(c.terms[0], c.kind === 'prefix');
      perClause.push({ tf: new Map([...hits].map(([d, p]) => [d, p.length])), df: hits.size });
      const was: Map<string, number[]> | null = docs;
      docs = was ? new Map([...was.entries()].filter((x) => hits.has(x[0]))) : hits;
      if (!docs.size) break;
      await turn();
    }
    const found = docs ? [...docs.keys()] : [];
    for (const doc of found) scored.push({ doc, tf: perClause.map((x) => x.tf.get(doc) ?? 0), df: perClause.map((x) => x.df) });
    const N = Math.max(1, root.docs);
    const avg = root.words / N || 1;
    // An earlier pages store's index has no lengths: each document's, read (several pages at once).
    if (!withLength) {
      const ds = await inLanes(scored, READ_LANES, (x) => this.treeGet(tree, docKey(x.doc)) as Promise<[string, number] | undefined>);
      scored.forEach((x, i) => { if (ds[i]) lengths.set(x.doc, ds[i]![1]); });
    }
    const ranked: { doc: string; score: number }[] = [];
    for (let i = 0; i < scored.length; i++) {
      const s = scored[i];
      const len = lengths.get(s.doc) || 1;
      let score = 0;
      for (let j = 0; j < s.tf.length; j++) {
        const idf = Math.log(1 + (N - s.df[j] + 0.5) / (s.df[j] + 0.5));
        score += idf * (s.tf[j] * (BM25_K1 + 1)) / (s.tf[j] + BM25_K1 * (1 - BM25_B + BM25_B * len / avg));
      }
      ranked.push({ doc: s.doc, score });
      if (i % 5000 === 0) await turn();
    }
    // Best first; among equals, the document written first.
    ranked.sort((a, b) => b.score - a.score || parseInt(a.doc, 36) - parseInt(b.doc, 36));
    const top = ranked.slice(0, limit);
    // Only the ones shown need their keys (and values): read several pages at once.
    const keys = await inLanes(top, READ_LANES, async (r) => ((await this.treeGet(tree, docKey(r.doc))) as [string, number] | undefined)?.[0]);
    const hits: PagesHit<T>[] = top.map((r, i) => ({ key: keys[i] as string, score: r.score })).filter((h) => typeof h.key === 'string');
    if (options.values !== false) {
      const values = await inLanes(hits, READ_LANES, (h) => this.get<T>(h.key));
      hits.forEach((h, i) => { h.value = values[i]; });
    }
    return { hits, total: ranked.length, ms: Date.now() - started };
  }
}
