# PeerPigeon files and blobs

**Revision 1** (2026-12-10). Normative. Section numbers are stable: a later revision adds sections or
words, it does not renumber or reuse them.

The key words MUST, MUST NOT, SHOULD, SHOULD NOT and MAY are as in RFC 2119.

Two ways content goes by its hash: **file shares** (§2), a file passed peer to peer in a room while
someone who has it is online (`src/files.ts`), and **blobs** (§3), content of up to 160 KiB kept sealed on
the storage servers and passed between neighbours (`src/storage-servers.ts`), as pages stores
(`pages.md`) and apps' files use them.

Every MUST below is held by a test that names its section. A MUST with no test is a bug in this spec or
in the tests.

---

## §0 Post-quantum is required

§0.1 Content here is checked by SHA-256 and sealed with AES-256-GCM under keys from SHA-256: there is
no signature or key exchange of its own, and this is post-quantum enough.

§0.2 Anything that signs for files or blobs in a later revision (who shared a file, who may delete a
blob) MUST use UnSea hybrid signatures, as `storage.md` §0 says.

---

## §1 Relays carry none of it

§1.1 A relay MUST NOT carry a file's pieces or a blob, and MUST NOT store them. Pieces go over the
peers' own WebRTC links; blobs go to storage servers (which are peers) and between neighbours.

---

## §2 File shares

§2.1 A shared file is cut into pieces of exactly 256 KiB (the last may be shorter; an empty file has one
empty piece). Its manifest is

```
{ v: 1, name, size, type, piece: 262144, hashes: [sha256 hex of each piece, ...] }
```

with `name` at most 200 characters and `type` the file's MIME type or `application/octet-stream`.

§2.2 A file's id MUST be the SHA-256 (hex) of `JSON.stringify` of the manifest with its fields in the
order `v, name, size, type, piece, hashes`.

§2.3 A downloader MUST check the manifest it is given against the id, and each piece against its hash,
and MUST drop a source that sends anything that does not match, asking another for that piece.

§2.4 A peer with the file announces it to the room by gossip, `{ __ppType: 'pp-files-have', id, name,
size, type }`, and says `{ __ppType: 'pp-files-gone', id }` when it stops sharing it. A holder not heard
from for 16 s is no longer counted.

§2.5 Pieces go on a side channel named `f:<id>` (reliable, ordered) on the peers' own link. The asker
sends JSON text `{ t: 'manifest' }` or `{ t: 'piece', i }`; the holder answers `{ t: 'manifest', m }`,
`{ t: 'none', i }`, or a piece as binary frames of at most 48 KiB of data (under Safari's 64 KiB
message limit):

```
'P' 'F' | piece index (u32) | offset in the piece (u32) | the piece's length (u32) | bytes
```

all integers big-endian.

§2.6 `pp-files-*` messages are reserved: they MUST NOT reach the app's own message handlers.

§2.7 A peer that has downloaded a whole file MAY share it in turn.

**Known gap (revision 1).** A holder re-announces every 5 s on a timer. The rule across these repos is
to push on a change, not on a timer: an announce SHOULD go when the file is shared and when a new peer
joins, and `gone` when it stops. This is changed with the code, not here.

---

## §3 Blobs

§3.1 A blob is at most `MAX_BLOB_BYTES` (160 KiB) of content, found by its SHA-256 `hash`. It is kept at
the address `sha256("pp-blob-addr-v1:" + hash)` as AES-256-GCM ciphertext under the key
`sha256("pp-blob-key-v1:" + hash)` with the IV the first 12 bytes of `sha256("pp-blob-iv-v1:" + hash)`.

§3.2 So a server or neighbour cannot read a blob whose hash it was not given, and the same content is
kept once wherever it comes from. The fixed IV is safe only because the key is unique to the content;
the key MUST NOT be used for anything else.

§3.3 A reader MUST open a blob with its hash and check that the bytes have that SHA-256; anything else
MUST be treated as not found.

§3.4 A blob goes to the 3 servers closest to its address (`storage.md` §8.1). A reader asks its own
cache, a few neighbours (`pp-blob-swarm`: `sget` / `shave`, only between peers linked now, never routed
on) and the servers at once; the first good answer wins, and is cached for this peer and its neighbours.

§3.5 Between nodes that read bytes a blob goes as bytes (`bin`); to one that does not, as base64.

§3.6 A full server MUST answer a blob put not ok at once (`storage.md` §7.3).

§3.7 Leases are in `pages.md` §5: a blob put without one is kept for good.

---

## §4 Tests

| § | Test |
|---|---|
| §3.1–§3.3 formats | `tests/storage-conformance.test.mjs` |
| §3.4–§3.6 | `tests/storage-servers.test.mjs` |
| §2.1, §2.2 | `tests/files-conformance.test.mjs` |
| §2.3–§2.7 | not yet: a two-peer file test is added with the next files change |
