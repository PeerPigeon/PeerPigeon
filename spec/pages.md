# PeerPigeon pages

**Revision 3** (2026-12-20). Normative. Section numbers are stable: a later revision adds sections or
words, it does not renumber or reuse them.

Changelog:

- Revision 3 (2026-12-20): §6.9 added. A root that could not be read was taken as a new, empty pages
  store while the reader kept the `seen` of an earlier read, so its fold wrote only the newer records over
  it, and every new reader then missed the rest (a Jot workspace: 5 of 18 cards). Nothing on the wire changes.
- Revision 2 (2026-12-13): §6.8 added, how a node finds its own records to write again (§6.4): from a
  list it keeps of what it wrote, never by listing every record of the room. Listing the room each hour,
  and on a page's first fold, filled the link to the server and held up every other ask behind it.
  Nothing on the wire changes.

The key words MUST, MUST NOT, SHOULD, SHOULD NOT and MAY are as in RFC 2119.

A pages store is a sorted key/value store of any size, kept as immutable pages (blobs named by their
SHA-256) on the storage servers, with full-text search. A storage room uses one to fold its records so a
reader lists the pages store and only what came after it (§6). The code is `src/pages.ts`, and the
folding in `src/storage.ts`. Storage and the servers are in `storage.md`; blobs in `files.md` §3.

Every MUST below is held by a test that names its section. A MUST with no test is a bug in this spec or
in the tests.

---

## §0 Post-quantum is required

§0.1 A pages store has no signatures and no key exchange of its own: it is AES-256-GCM with keys from
SHA-256 or PBKDF2-SHA-256 (§3), which is post-quantum enough.

§0.2 A room pages store's entries are storage changes, and MUST be checked as `storage.md` §3 and §0
check them (hybrid signatures). The known gaps of `storage.md` §0 hold here too.

---

## §1 Keys, values and order

§1.1 A key is any string (empty, colons, pipes, quotes, newlines, emoji, NUL). A value is any JSON value.
A value of `undefined` deletes the key.

§1.2 Keys MUST be sorted by JavaScript's string order (UTF-16 code units), the same on every device.

§1.3 A change to many keys at once (`setMany`) MUST apply the last change given for a key.

---

## §2 Layout

§2.1 The store has two trees: `d`, the entries, and `i`, the search index. A tree is a list of chunks;
a chunk is a blob listing up to 256 pages; a page is a blob `{ e: [[key, value], ...] }` sorted by key,
about `pageBytes` (32 KiB by default) of JSON.

§2.2 A page or chunk, once written, MUST NOT change: a change writes new pages and a new root. A blob is
named by the SHA-256 of the bytes that leave the device (after encryption, §3).

§2.3 The root is the store's one changing record:

```
{ v: 1, kind: 'peerpigeon-pages', trees: { d, i }, docs, words, nextDoc, search, index: 2, at }
```

kept under the key `pages` as `{ v: 1, enc: false, root }`, or `{ v: 1, enc: true, d: base64(sealed
root) }` when encrypted.

§2.4 A lookup MUST read only the chunk and page its key falls in (by their first keys); a range reads
only the pages it covers.

§2.5 An entry too big for a page (over about 150 KiB) MUST be refused with an error, not stored in part.

§2.6 One writer at a time: two devices changing one store at once keep the last root written. (Rooms
avoid losing records this way; see §6.4.)

---

## §3 Encryption

§3.1 With a `passphrase`, the key MUST be PBKDF2-SHA-256, 210 000 iterations, salt
`"peerpigeon-pages-v1|" + name`, giving an AES-256-GCM key.

§3.2 With a `secret` (already long and random, as a storage room's seed), the key MUST be
`SHA-256("peerpigeon-pages-key-v1|" + name + "|" + secret)`.

§3.3 When encrypted, every page, chunk and the root MUST leave the device as `iv (12 bytes) ‖
AES-GCM ciphertext`, with a random IV. A server sees only ciphertext, how many blobs there are, their
sizes, and which are read.

§3.4 Opening with the wrong key MUST fail with an error, not return data.

---

## §4 Search

§4.1 Every string in a value (nested too, object keys in sorted order) is split into words: with
`Intl.Segmenter` (word-like segments) where there is one, else letters and digits with inner
apostrophes. A word is indexed as `pagesTerm(word)`: NFKD, marks removed, lower case, NFC, at most 64
characters.

§4.2 Positions run on within a string and jump by 1000 between strings, so a phrase never matches across
two strings.

§4.3 Index entries are `t <term> <doc>` (a word in a document: its length, then its positions),
`d <doc>` (a document's key and length) and `k <key>` (a key's document).

§4.4 A query is words, `"a phrase"`, and `word*` (every word starting with it). Results MUST be ranked by
BM25 with k1 = 1.2 and b = 0.75, best first.

§4.5 A store made with `search: false` has no index; `search()` on it MUST fail with an error. (A storage
room without an indexed pages store is searched by reading it all: §6.7.)

§4.6 Every word of a query MUST be there (any order); a phrase MUST be there as written.

---

## §5 Leases

§5.1 A store made with `lease: true` puts its blobs with a lease; a server MAY drop a leased blob nobody
renewed for its `pageDays` (7 by default). `renew()` MUST renew every chunk and page the root reaches.

§5.2 A blob put without a lease (a file, `files.md`) MUST be kept for good, even when the same bytes were
also put with one.

---

## §6 A storage room's pages store

§6.1 With storage servers, a room's records in the spaces `public`, `user` and `epublic` are also kept
in a pages store named `"peerpigeon-room:" + room`, encrypted with the room's server seed as its
`secret` (§3.2), with leases (§5). Entry keys are `space + " " + key`; the value is the storage change
(`storage.md` §3.4).

§6.2 The root is kept on the servers in a slot of its own: slot `sha256(seed + ":pages-root")`, tag the
first 16 hex of `sha256(seed + ":pages")`, sealed as records are, with the payload
`{ __ppType: 'pp-storage-pages-v1', root, seen }`, `seen` being each server's clock at the fold. In an
owned room it MUST be signed by the owner (`storage.md` §7.4), and only the owner folds.

§6.3 `frozen` and `private` records MUST NOT be put in a pages store. A reader MUST read an entry only
if it passes the checks a change from a peer passes (`storage.md` §2, §3): a forged or unsigned entry
in a signed room is ignored.

§6.4 Any peer MAY fold: when 200 records arrived since the last fold, or 5 minutes passed with at least
one (both settable). A fold MUST NOT remove anyone's records from the servers. A node MUST, at least
hourly, write again any record of its own that a fold left out or replaced with an older one (how it
finds them: §6.8).

§6.5 A reader MUST list a room as its pages store plus what the servers took after `seen` (`list` with
`since`, `storage.md` §8.4). A server that does not know `since` returns everything, which MUST be merged
with the pages store and give the same list.

§6.6 When the pages store's pages are gone (expired), a reader MUST fall back to the records and fold anew.

§6.7 A room's first pages store decides whether it is indexed. Searching a room with no index MUST read
the records and match them the same way (§4.1, §4.6). Only a record's value is indexed, not who signed
it or when.

§6.8 To find its own records for §6.4, a node MUST keep on the device a list of the records it wrote in
the spaces a pages store holds (each one's space, key and time; not its value), and MUST NOT list every
record of the room for this. For each listed record that the pages store left out or holds older, and
that was written before the pages store's `seen` (§6.5), it reads that one record from the servers and
writes it again only if the servers' newest is still its own upsert from that time or later. A record the
servers hold deleted, or newer from someone else, is dropped from the list and not written; one they don't
answer for is not written. A node SHOULD add to the list, once, the records of its own it already keeps on the device.

Note (not normative): a record written only by a device that is gone is not written again this way; it
stays on the servers and is read from them as any record not in the pages store.

§6.9 A node that reads no root (none on the servers, or no answer, or one it cannot open) MUST take the
pages store as new and empty AND MUST forget the `seen` of any earlier read: it lists the room from all the
servers' records (§6.5), and its next fold (§6.4) folds them all. It MUST NOT fold with `seen` kept from a
root it no longer has.

---

## §7 Tests

| § | Test |
|---|---|
| §1, §2, §3, §4 | `tests/pages.test.mjs` |
| §5, §6 | `tests/storage-pages.test.mjs` |
| §6.8 | `tests/storage-heal.test.mjs` |
| §6.9 | `tests/storage-pages.test.mjs` ("a fold after the pages store's root could not be read") |
| §2.2, §2.3, §3.1–§3.4, §4.1, §4.2 formats | `tests/pages-conformance.test.mjs` |
