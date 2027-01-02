# PeerPigeon storage

**Revision 15** (2027-01-02). Normative. Section numbers are stable: a later revision adds sections or
words, it does not renumber or reuse them.

Changelog:

- Revision 15 (2027-01-02): §17.4 added. A server copies blobs only over its link to the other one. Nothing on the wire changes.
- Revision 14 (2027-01-02): §17.2 and §17.3 added. A server asks another which blobs it has before copying, and sends only
  the others. On the wire: `bhave`, answered with `bhas`, between servers. Servers from before this are still served.
- Revision 13 (2027-01-01): §9.4, §20.11, §20.12 and §20.13 added. Erasing or clearing a room takes the post-quantum key too, a server
  keeps one list for each key for good, servers can be strict before readers are, and what people wrote before they had a
  list is put in it. On the wire: `clear` and `cleared` may carry `qpub` and `qsig`, and `wl` is sent in both modes. Servers and nodes from
  before this ignore both.
- Revision 12 (2026-12-31): §20 added, §3.5 added, and §0.1 says where the post-quantum signature is. A person keeps ONE pages
  store of what they wrote, in every room, with one hybrid signature on its root. Records and rooms do not grow:
  a hybrid signature on each change (§0.1 until now) is about 4.5 KB for each record, and a list for each person
  in each room about 8 KB a person. On the wire: a new kind of record on the servers, which servers from before
  this keep like any other. §3.5: a listing checks what the servers hold as a read does.
- Revision 11 (2026-12-27): §19 added. A server counts a record as given to another server only once that server
  has it. Until now it counted a record as given when it was put into the link, so a server that came back
  after being off, or whose link broke, could go without what it missed, and serve the older record.
  On the wire: `sync` may carry a `req`, answered with `back`. Servers from before this are still served.
- Revision 10 (2026-12-27): §18 added. A storage server keeps its relay.
- Revision 9 (2026-12-27): §17.1 added. The receiving server sets the pace of a copy.
- Revision 8 (2026-12-27): §17 added. A server copies its blobs to another one at a time, and counts one as
  given only once it went out.
- Revision 7 (2026-12-27): §10.4 added. A server may tell its owner about its machine (the relay there).
- Revision 6 (2026-12-23): §16 added. A device keeps its own records, and a room opened with `openStorage`
  syncs between the devices that have it open, as the node's own room always did (§6). Until now a room
  was kept only by its storage servers: a device that had every record of it could not give them to
  another device, so with the servers down a new device (a fresh PigeonOS install) found nothing. And
  with servers up, a device dropped its own copy of what it wrote unless the app kept that prefix. On the
  wire, a room's sync messages now travel on the mesh, in the §6.3 envelope keyed by that room's name.

- Revision 5 (2026-12-13): §15.4 and §15.5 added. A server put every part of a long listing into the link at
  once (up to the link's 1 MiB send buffer), so any other answer to that peer (a name check, a save) waited
  behind it; on 4G that is about 5 s, past a node's 4 s wait. A node also gave up on a listing 4 s after
  asking, however many parts were still arriving. Nothing on the wire changes.
- Revision 4 (2026-12-13): §15 added, what a node brings in when its room's servers link comes from the
  room's pages store and only what came after it, under what the node replicates or watches. Until now
  it listed every record of the room; on a phone that held the link to the server for seconds, and
  every other ask (a name check, a save) waited behind it or timed out. Nothing on the wire changes.
- Revision 3 (2026-12-12): §14 added, a write that waits for the servers says how many took it, and
  one that requires them fails without. Until now a write that waited resolved the same whether a server
  took it or none was linked, and read back at once it was the node's own copy: PigeonIdP accounts made
  that way were on no server (PigeonIdP spec §4.5). Nothing on the wire changes.
- Revision 2 (2026-12-11): §13 added, the directory of apps. A node lists its app there only when the
  app asks (`listApp`); until now the code listed every app on an https site unless it passed
  `listApp: false`. Nothing on the wire changes: an older peer still lists itself until it is updated,
  and its records are read as before.
- Revision 1 (2026-12-10): first revision.

The key words MUST, MUST NOT, SHOULD, SHOULD NOT and MAY are as in RFC 2119.

This spec covers the storage a PeerPigeon node keeps for a room: the record spaces and who may write
them (§2), signed changes (§3), versions and conflicts (§4), deletes (§5), the mesh sync messages and
their encryption (§6), what a device keeps and the sync of rooms between devices (§16), the storage servers that keep a room's records while nobody is in it (§7–§10),
and the directory where an app may list itself (§13).
A room's pages store (folding records into pages) is in `pages.md`; files and blobs shared by hash are in
`files.md`. The code is `src/storage.ts` (the node) and `src/storage-servers.ts` (the servers).

Every MUST below is held by a test that names its section (`§3.2` in the test's name or a comment). A
MUST with no test is a bug in this spec or in the tests.

---

## §0 Post-quantum is required

§0.1 Every signature a node makes for storage (a signed change, §3; an owner signature for a server,
§7.4; a clear, §9; a stats or follow ask and a pass, §10) MUST be an UnSea hybrid signature
(`pq1.<ecdsa>.<mldsa>`, UnSea spec §3), and a node or server MUST verify it against both the signer's
`pub` and `qpub`. For a signed change (§3) and an owner signature (§7.4) this is met through the signer's list
(§20): the record keeps its classic signature, and the hybrid one is on the root of the list that holds it.

§0.2 A classic signature (ECDSA alone) MAY be read for records written before this revision, and MUST
NOT be made for a new write.

§0.3 Symmetric encryption here (AES-256-GCM with keys from SHA-256, §6 and §8) is post-quantum enough
and stays.

**Known gaps (revision 1).** These are where the code does not yet meet §0; they are the work that
follows this spec.

- Changes and owner signatures are post-quantum only where the signer has a list (§20) and the reader is
  `required` (§20.7). By default nothing is refused yet.
- Stats and follow asks and passes (§10) are still signed with classic ECDSA. Clears carry both signatures (§9.4); the second is
  needed only by servers in `required`.
- The gaps of §20 itself are listed there.
- Waiting for the servers to be found is a local check every 200 ms (no network). It SHOULD wait on the
  event that says they are linked, as §6.5 asks of everything else.

---

## §1 Terms

- **room**: what a set of peers shares: a `sessionId` and a `syncSecret`. Nobody without the secret can
  read the room's records or find them on a server.
- **record**: one value under a `(space, key)` in a room.
- **signer**: the UnSea key (`pub`, and `qpub` per §0) that signed a change.
- **node**: a peer running PeerPigeon with storage on.
- **server**: a node with the role `storage` in the network `peerpigeon-storage`, room `servers`, that
  keeps records and blobs for rooms it cannot read (§7).

---

## §2 Spaces

§2.1 A record lives in exactly one space:

| Space | Who may write or delete | Sent to peers | Notes |
|---|---|---|---|
| `public` | anyone in the room | yes | |
| `user` | its owner only | yes | owner = the signer of its first write (§2.2) |
| `frozen` | the first writer, once | yes | never replaced, never deleted (§2.3) |
| `private` | this user only | **no** | encrypted per user (§6.4) |
| `epublic` | system writes only (`putSystem`) | yes | |

§2.2 A `user` record's owner MUST be the signer of its first write. A node MUST refuse a later change to
it, or a delete of it, not signed by that owner. A first write that names an `ownerId` other than its
signer MUST be refused.

§2.3 A `frozen` record MUST NOT be replaced or deleted once written, by anyone.

§2.4 A `private` record MUST NOT leave the node except encrypted for its own user (§6.4), and MUST NOT be
sent in a mutation, digest or answer to another peer.

**Known gap.** `resolveOwnerId` lets a signed writer take over a `user` record whose owner is in the old
peer-id format, when the node has no signing keys. §2.2 has no such exception; it goes.

---

## §3 Signed changes

§3.1 The text signed for a change is exactly:

```
JSON.stringify(['pp-storage-signed-v1', op, space, key, ownerId ?? null, value ?? null, version, updatedAt])
```

where `op` is `'upsert'` or `'delete'`. A delete signs `value` null, `version` 0 and `updatedAt` equal
to the mutation's `timestamp`.

§3.2 A node with signing keys MUST sign every change it makes, and MUST accept from others only changes
whose signature verifies against the signer (§0.1). For an accepted change the actor MUST be the signer;
an `actorId` that differs from `signer` MUST be ignored in favour of the signer.

§3.3 An unsigned change, or one whose signature does not verify, MUST be dropped without changing
anything.

§3.4 A change goes between peers as a mutation:

```
{ type: 'pp-storage-op-v1', opId, op, space, key, actorId, timestamp, record, signer, sig, ownerId }
```

§3.5 A listing MUST leave out a record a server holds that §3.2 or §3.3 would drop, as a read of that one record
does.

---

## §4 Versions and conflicts

§4.1 A version is the text `major.minor.patch.build.source`. A write MUST set the next major
(`previous major + 1`) with `.0.0.0.` and a source token for the writer.

§4.2 A node MUST take an incoming change only when its version is higher (compared on the four numbers,
left to right; the source does not count), or equal with a later `timestamp`. Anything else MUST be
dropped.

§4.3 A node MUST check the space's rules (§2) after the version and before storing; a change that wins
on version but breaks §2 MUST be dropped.

---

## §5 Deletes

§5.1 A delete MUST leave a tombstone in the space `~deleted` for that `(space, key)`, kept 180 days.

§5.2 While a tombstone is kept, a node MUST refuse a copy of the record that is not newer than the
delete (§4.2), from a peer or a server. A post deleted while a peer was away MUST stay deleted when that
peer comes back.

§5.3 A tombstone older than 180 days MAY be dropped.

---

## §6 Sync on the mesh

§6.1 Messages between nodes in a room:

| Type | What |
|---|---|
| `pp-storage-op-v1` | a change (§3.4) |
| `pp-storage-req-v1` | ask for a key |
| `pp-storage-res-v1` | the answer, addressed to the asker |
| `pp-storage-digest-v1` | what this node holds, sent when a peer connects |
| `pp-storage-cross-tab-v1` | the same between tabs of one browser |
| `pp-storage-wrote-req-v1`, `pp-storage-wrote-res-v1` | a writer's list, asked and given (§20.10) |

§6.2 On a new peer link a node MUST send a digest of the mutable keys it subscribes to (or the
namespaces it replicates). Its neighbour MUST push what the sender lacks or holds older, and ask for what
it holds newer, and MUST NOT push what the sender already holds as new.

§6.3 Every message in §6.1 MUST go inside the sync envelope:

```
{ type: 'pp-storage-sync-v1', from, timestamp, cipher: { alg: 'A256GCM', iv, ct } }
```

with the AES-256-GCM key `SHA-256("peerpigeon:storage-sync:v1:" + sessionId + ":" + syncSecret)`, a
random 12-byte IV, and base64url `iv` and `ct`.

§6.4 A `private` value MUST be encrypted with the key
`SHA-256("peerpigeon:storage-private:v1:" + userId + ":" + sessionId + ":" + syncSecret)`.

§6.5 A node MUST NOT poll for changes. Changes are pushed when they happen; a server tells the peers
watching a room (§8.3).

---

## §7 Storage servers: records

§7.1 Everything a node puts on a server MUST be derived from the seed
`"peerpigeon:storage-servers:v1:" + sessionId + ":" + syncSecret` (all hashes SHA-256, hex):

| Field | Value |
|---|---|
| room | `sha256(seed + ":room")`, or `ownedRoomOf(owner)` for an owned room (§7.5) |
| slot | `sha256(seed + ":slot:" + space + ":" + key)` |
| tag | first 16 hex of `sha256(seed + ":space:" + space)` |
| write token | `sha256(seed + ":write:" + slot)` |

§7.2 A server record is `{ room, slot, tag, at, blob, wh, once?, seen?, owner?, osig? }`: `blob` is the
room-encrypted mutation (§6.3), `at` its timestamp, and `wh = sha256(write token)`. A server MUST keep
only `wh`, never the token, and MUST NOT be able to read `blob`.

§7.3 A server MUST take a record only when all hold, and answer `ack` with the reason otherwise:

1. its owner signature holds, when it has an owner (§7.4) (else `bad-signature`);
2. for an owned room, its `owner` is the room's owner (else `not-owner`);
3. when the slot already has a record: the same `wh` (else `not-yours`); the same `owner` when the kept
   one has one (else `not-owner`); and, when the kept one is `once`, the same `at` (else `frozen`);
4. it is newer than what the slot holds (an older or equal one is answered ok and not stored);
5. it is newer than the slot's last clear (§9.2) (an older one is answered ok, `cleared`, not stored).

A store that is full MUST answer not ok, `full`, at once, not leave the ask to time out.

§7.4 A `user` record, and every record in an owned room, MUST carry `owner` (the signer's key) and
`osig`, its signature (§0.1) of

```
"pp-ss-owner-v1:" + room + ":" + slot + ":" + at + ":" + sha256(JSON.stringify(blob))
```

§7.5 `ownedRoomOf(owner) = "o" + sha256("pp-ss-owned-room-v1:" + owner)`. A room id MUST be 64 hex (a
shared room) or `o` and 64 hex (an owned room); a server MUST refuse any other. Nobody but the owner MUST
be able to put a record in an owned room, whether or not they know the room's secret.

§7.6 `frozen` records MUST be put with `once`. A `once` slot MUST NOT take a record with another `at`.

---

## §8 Storage servers: placement, reading and watching

§8.1 A room's records MUST go to the `STORAGE_REPLICAS` (3) servers whose `sha256(peer id)` is closest
to the room id by XOR (an owned room's leading `o` dropped). When a closer server joins, records MUST
move to it.

§8.2 A put MUST resolve no later than `PUT_GRACE_MS` (1.5 s) after the first server took it, not wait for
a server that never answers.

§8.3 A node watching a room (`watch`) MUST be told of each record a server takes for it (`changed`),
without asking again.

§8.4 `list` MAY carry `tag` (one space) and `since` (records the server took after that time, by its
own clock, `seen`). A server MUST answer with records and `more`, and `now`, its clock. A list that
waits for the servers MUST include a record that arrived while it waited.

§8.5 Messages to servers are `{ pp: 'pp-ss-v1', t, ... }`; the types are listed in
`src/storage-servers.ts` (`Msg`). Records go in batches of at most 64 records or 96 KiB.

---

## §9 Clearing records off servers

§9.1 A server's owner (not a pass) MAY clear up to 200 slots of a room at once, signed (§0.1), within 5
minutes of `at`, over

```
JSON.stringify(['pp-ss-clear', 1, serverId, room, sortedSlots, at])            // moved aside
JSON.stringify(['pp-ss-clear', 2, serverId, room, sortedSlots, at, 'erase'])   // deleted outright
```

An owned room's owner MAY clear (or erase) their own room the same way (`by`: their key).

§9.2 After a clear a server MUST NOT take that slot's record again at or before `at`, from anyone.

A server MUST refuse any other clear (`not-owner`).

§9.3 A server MUST tell the room's watchers (`cleared`, with the signature and `by`). A node MUST drop
its own copies only when it trusts `by` as a clearer for that room.

§9.4 **Signed with both keys.** A node with hybrid keys (§20.1) MUST send with a clear its `qpub` and `qsig`, the hybrid signature
of the text in §9.1, beside `sig`; a server from before this revision reads only `sig`. A server MUST refuse (`bad-signature`) a clear
whose `qsig` does not hold, in either mode. In `required`, when the key that signs has a known list (§20.11), a server MUST refuse
(`not-proven`) a clear without them, or whose `qpub` is not that list's, whether it is the room's owner or the
server's own. `cleared` MUST carry them on, and in `required` a node MUST drop its copies only when `qsig` holds with the `qpub` it trusts for `by`
(§20.6), never the one in the message.

---

## §10 Server owners and passes

§10.1 A server MUST tell anyone who runs it (`owner`), and MUST give its stats, history and follows only
to an ask signed, within 5 minutes, over `"pp-ss-stats-v1:" + serverId + ":" + at` by its owner or by
someone holding the owner's pass.

§10.2 A pass is the owner's signature over `JSON.stringify(['pp-console-grant', 1, owner, member,
until])`, `until` 0 for no end. A server MUST refuse a pass past `until`, and one the owner took back
(`JSON.stringify(['pp-ss-revoke', 1, serverId, member, at, restore])`).

§10.3 A server MUST count a room's visitors by `sha256("peerpigeon:visitor:v1:" + room + ":" + key)`,
so it cannot tell who they are, nor link them across rooms.

§10.4 A server MAY tell its owner about the machine it runs on: an object, `machine`, in the same answer as
its stats and only to an ask §10.1 allows (PigeonFS gives the relay on its machine, so a relay that only
its own network can reach still shows in its owner's Console). A node MUST treat it as what the server
says, not as proven.

---

## §11 What relays never do

§11.1 A relay (freertc) MUST NOT store records or blobs; it introduces peers only. Storage is on nodes
and on storage servers, which are nodes.

---

## §12 Tests

| § | Test |
|---|---|
| §2.2, §3.2, §3.3 | `tests/storage-signed.test.mjs` |
| §2.3, §7.5, §7.6 | `tests/storage-servers.test.mjs` (frozen slot), `tests/storage-rejoin.test.mjs` (owned room) |
| §5 | `tests/storage-delete-stays.test.mjs` |
| §6.2 | `tests/storage-digest.test.mjs` |
| §6.1 cross-tab | `tests/storage-cross-tab.test.mjs` |
| §7–§10 | `tests/storage-servers.test.mjs` |
| §7.1, §7.4, §7.5, §10.2, §10.3 formats | `tests/storage-conformance.test.mjs` |
| §3.5 | `tests/storage-listing-checked.test.mjs` |
| §0.1 (signed changes), §20.1–§20.9 | `tests/storage-wrote.test.mjs` |
| §20.10 | `tests/storage-wrote-mesh.test.mjs` |
| §9.4, §20.11–§20.13 | `tests/storage-strict-servers.test.mjs` |
| §0.1 (clears, asks, passes) | not yet |
| §13.1, §13.2, §13.3 | `tests/app-listing.test.mjs` |
| §14.1, §14.2, §14.3 | `tests/storage-wait-servers.test.mjs` |
| §15.1, §15.2, §15.3 | `tests/storage-pull.test.mjs` |
| §15.4, §15.5 | `tests/storage-server-pace.test.mjs` |
| §16.1, §16.2, §16.3, §16.4 | `tests/storage-own-data.test.mjs` |
| §17, §17.1, §17.2, §17.3 | `tests/storage-blob-copy.test.mjs` |
| §17.4 | `tests/storage-large-direct.test.mjs` |
| §18 | `tests/relay-on-demand.test.mjs` |
| §19.1–§19.6 | `tests/storage-handover.test.mjs` |

---

## §13 The directory of apps

The directory is the storage room `pigeon-apps`, space `public`: a place where an app can say that it
exists, with its network and its address. It is open: anyone can write to it, and its records are not
signed.

§13.1 A node MUST NOT write to the directory unless its app asked to be listed (the `listApp` option,
`true` or `{ name }`). With the option left out, or `false`, the node writes nothing there and does
not open the room.

§13.2 A node that was asked to list MUST NOT do so unless it runs in a page on an `https` address
that is not a local or test one (`localhost`, a name ending in `.localhost`, `.test`, `.local` or
`.internal`, or an IP address in a loopback or private range), with storage on.

§13.3 A listing is one record a month for each network and site. Its key MUST be
`app/<network>/<host>/<YYYY-MM>` (`host` as in the page's address, with its port if it has one; the
month in UTC), and its value MUST be `{ v: 1, network, url, name, at }`, where `url` is the page's
origin, `name` is at most 80 characters (the name the app gave, else the page's title, else the
network) and `at` is the time in milliseconds. A listing MUST NOT name a room.

§13.4 A node SHOULD NOT write a listing where one with the same key is already there, and SHOULD NOT
look again for the rest of that month on the same device.

§13.5 A listing proves nothing about who made or owns an app: anyone can write one for any network.
A reader SHOULD NOT show a listing as belonging to the person reading, nor add it to anything of theirs
without that person choosing it.

---

## §14 A write that waits for the servers

§14.1 A `put` with `waitForServers` MUST resolve only after the room's linked storage servers have
answered it (or at once when none is linked), with the record carrying `servers`: how many of them took
it (answered ok, §7.3). `servers` is 0 when no server is linked or none took it.

§14.2 A `put` with `requireServers` MUST do the same and, when `servers` would be 0, MUST reject with an
error whose `code` is `no-servers`. The write is then kept in this node alone, as any write is first
(§6); the caller learns that no server has it.

§14.3 A `put` with neither option MUST NOT wait for the servers: it sends the write on and resolves.

---

## §15 What a node brings in when its room's servers link

§15.1 When a room's storage servers link, a node brings in the `public` and `user` records it keeps
locally (under a `replicate` prefix, or a key it watches). It MUST read them from the room's pages store
(`pages.md` §6), only the pages under those prefixes and keys, plus what the servers took after the pages
store's `seen` (`list` with `since`, §8.4). It MUST NOT list every record the room's servers hold, except
when the room has no pages store, or it can't be read just now: then it lists the records, as before.

§15.2 A node that replicates nothing and watches no key in a space MUST NOT ask the servers for that
space's records when they link.

§15.3 What comes in this way MUST pass the checks a change from a peer passes (§2, §3; `pages.md` §6.3):
a forged or unsigned pages entry in a signed room is not applied.

§15.4 A server answering a `list` with more than one part MUST NOT put a part into its link to that peer
while the link's send buffer holds more than 64 KiB, when it can see that buffer; it puts the parts in one
at a time, in order. Its other answers to that peer (`got`, `ack` and the rest) MUST NOT wait behind the
listing's parts that are not yet in the link. A server that can't see the buffer sends the parts one at a
time, each after the link took the one before.

§15.5 A node waiting for a `list` answer MUST restart its wait when a part of it arrives (`more: true`), so
a listing that keeps arriving is not given up on.

Note (not normative): the rule behind this, set by the maintainer on 2026-12-13, is that every lookup
and search goes through pages. Write-once records (`frozen`, name claims) are the exception, since a
folder could leave out the first claim (`pages.md` §6.3); each such exception is reviewed when it comes up.

---

## §16 Devices keep their own data, and rooms sync between them

§16.1 A node MUST keep, in its own store, every record it signed (its signing key is the record's
`signer`) and every record of an owned room whose owner is its signing key, after the storage servers
hold them too. `moveToServers` (§7) drops only other writers' records that the node neither replicates
nor watches. Whoever signs in to an account on a device therefore keeps that account's data there.

§16.2 A room opened with `openStorage` MUST sync on the mesh as the node's own room does: its changes are
broadcast (§6.1), it sends a digest on each new peer link (§6.2), and it answers asks. Every message goes
in the §6.3 envelope with that room's name as `sessionId`, so only nodes that have the room open (and its
secret) read it; a message a room can't decrypt MUST be ignored.

§16.3 A change from the mesh in an owned room MUST be applied only when its verified signer is the room's
owner, as a server takes it (§7.5) and as a pages entry is read (§15.3). The other checks of §2 and §3
apply as to any change from a peer.

§16.4 A node that has a room's records MUST give them to another node with that room open over the mesh
alone, with no storage server linked: a node that replicates a prefix of the room receives every record
under it from a neighbour that holds them (§6.2).

---

## §17 Copying blobs between servers

A server copying its blobs to the other servers closest to them (§8) MUST have at most one blob waiting for a
given server's send buffer at a time, and MUST count a blob as given to that server only once it went out; one
that didn't go is offered again. It SHOULD leave a pause between blobs, so it goes on answering (links, stats,
records) while it copies. (The maintainer, Dec 27, 2026: the Mac mini copying 43 GB to a new iMac put every
blob into the link at once; each one the link refused was retried on its own timer and dropped after 15 s,
counted as given, and the iMac's server, kept at a full core, answered nobody.)

§17.1 The receiving server sets the pace. A server copying a blob to another MUST send it with a `req` and wait
for that server's answer (`back`, which every version sends) before sending it the next one, and SHOULD then
pause at least as long as that blob took, so each server spends at most about half its time on the copy. A blob
counts as given only when the answer says it was kept. (The maintainer, Dec 27, 2026: with only §17, the Mac mini
still sent faster than the iMac could take in, and each was at a full core in turn.)

§17.2 Asked first. Before it copies blobs to another server, a server MUST ask which of them it has (`bhave`: up to
1,000 addresses, and which of those the asker keeps as pages that expire) and MUST NOT send the ones that are there.
The answer (`bhas`) names the ones that are not, by their place in the ask; one that the asker keeps for good and the
answerer as a page that expires counts as not there, so that it is then kept for good. A server answers only another
server. A server that does not answer is asked again at the next look; only one that has never
answered, six asks in a row, is taken for one from before this revision, and sent everything as before. (Found Jan 2, 2027: a server has a new peer ID
each time it starts, so each restart of one made the other send it every blob it already had, 43 GB in each
direction, and both were too busy to answer people: reading one name took up to 29 s.)

§17.3 A look with nothing to copy MUST NOT go through the blobs again: a server remembers the ones that every one of their
linked servers has until its servers or its links to them change.

§17.4 Copies go over the link between the two servers only: a server MUST NOT send a blob it copies to one it is not
linked to at that moment (`mesh.md` §4.4 is what the other peers do about one that does).

---

## §18 A storage server keeps its relay

A node with the storage server role (§1) MUST keep its relay link while it runs: it MUST NOT let relay on demand
(PSP §19) release it, however healthy its mesh. Apps and the Console find servers in the relays' lists. (The
maintainer, Dec 27, 2026: the iMac's server, linked to 19 peers, had let its relay go, so no relay listed it and
the Console couldn't find it.)

---

## §19 Records between servers: given means kept

§8.1 puts a room's records on the servers closest to it. This is how a server knows the others have them.

§19.1 A server MUST keep, for each other server closest to a room, which of the room's records it still owes
that server: all of them when the server becomes one of the closest, and then each record it takes for the room
(a `put`), whether or not the other server is linked at that moment. A record MUST stop being owed only when the
other server has it (§19.2, §19.3) or is no longer one of the closest. What is owed is sent when the link opens,
when a record is taken, and looked at again at least every 10 s while anything is owed.

§19.2 `sync` SHOULD carry a `req`. A server MUST answer a `sync` that has one, once it has gone through its
records, with `back`: `ok` true when it needs none of them again (kept, already there as new, or refused for good:
§7.3), false when it could not keep one (`full`). After `ok` false the records stay owed, and the sender SHOULD
wait a minute before trying that server again.

§19.3 A server from before this revision ignores the `req`. When no `back` comes, the sender MUST ask that server
for one of the records it sent (`get`): the records are given when it has it as new, and are sent again when it
doesn't. A server that answers the `get` three times and still doesn't have the record is refusing it: no longer
owed. One that answers nothing is still owed, and the next look MUST start with another room it is owed, so one
room that server can't take in doesn't keep the others from it.

§19.4 A server MUST have at most one unanswered `sync` of owed records waiting per other server, apart from the
records it takes meanwhile, which it sends at once. So a new server is not flooded, and a write doesn't wait
behind a whole room.

§19.5 Handing over records MUST NOT wait for blobs being copied (§17), which can take hours.

§19.6 What a server takes in a `sync` is checked as in a `put` (§7.3): a forged record in it is refused, and
the others in it are kept.

*Note:* the maintainer, Dec 27, 2026: "losing shit is unacceptable". Found with two PigeonFS servers and a reader:
one stopped, a record written, started again; the other sent the room as soon as its side of the new link was open,
the returning server's side was not listening yet, and it was never sent again (3 runs of 3).

---

## §20 What a person wrote: one list, one post-quantum signature

A change is signed with ECDSA P-256 (§3). A quantum computer can work out the private key from the public one, and
then sign as that person. A list closes that: each person keeps one list of what they wrote, in every room, and signs
its root with a hybrid signature. Nothing is added to a record, to a room, or for each person in a room. A reader
looks up only the people whose records it wants proven.

§20.1 **The list.** A writer with hybrid keys (`pub`, `qpub`) has one pages store (`pages.md`), whatever number of rooms
they write in: name `"peerpigeon-wrote:" + pub`, not encrypted, `search: false`, 4 KB pages, with leases. It has one
entry for each record slot they wrote, the newest change to it (a delete too): writing a slot again replaces its entry,
so an older version of a record is no longer proven. An entry is `[V, at]` under the key `K`:

```
V  = b64url(sha256(seed + "\n" + signedText))                 (seed: §7.1; signedText: §3.1)
at = the change's timestamp
K  = b64url(sha256("pp-wrote-slot-v1:" + room + ":" + slot))   for a `user` record, and any record of an owned room
K  = b64url(sha256(seed + ":wrote:" + space + ":" + key))      for any other
```

`room` and `slot` are those of §7.1. A room's seed holds its name and its secret, so a list MUST NOT tell what was
written, nor in which room, to someone who does not have both. (Anyone who has the two keys can see how many
records the person wrote and when.) `private` records MUST NOT be in it.

§20.2 **Its root.** The root is kept on the servers as a record (§7.2) of a room of its own, made from BOTH keys:

```
room = sha256("pp-wrote-room-v1:" + pub + ":" + qpub)
slot = sha256("pp-wrote-root-v1:" + room)
tag  = first 16 hex of sha256("pp-wrote-tag-v1")
blob = { pp: 'pp-wrote-v1', pub, qpub, seq, prev, near, root, qsig }
qsig = the hybrid signature of JSON.stringify(['pp-wrote-v1', pub, qpub, seq, prev, near, root])
```

`root` is the pages store's root, `seq` MUST be higher than that of the root it was made from, whose `seq` is `prev` (0: none), and
SHOULD be the time in ms. `near` is `''` for this root; other values are for §20.10. The record's `at` MUST equal `seq`. Pages are found by their SHA-256, so the signature on the
root covers every entry. The write token MUST be made from `qpriv`, so a server from before this revision, which
checks nothing else, is written only by who has it (`sha256("pp-wrote-write-v1:" + qpriv)`).

§20.3 **Writing it.** A writer with hybrid keys MUST put every signed change in its list, also in a room with no list yet, and MUST keep each
entry on the device until it has seen it in a root from the servers, so a closed app or a lost link loses none.
Before it writes, a writer MUST have the newest root from the servers. When no server answers it MUST NOT write
(it would start an empty list over the real one), and it writes when they are linked again. Two devices of one person
can write at once: the one whose root did not hold (§20.4 `behind`), or that hears of a newer root without its
entries, MUST read the newest one and add its entries to that.

§20.4 **A server and roots.** A server MUST take a record that has the tag of §20.2, or whose slot already holds a root, only when the room, slot, `at` and `qsig`
all hold (else `bad-signature`), and, in a `put`, only when `prev` is not lower than the `seq` it has (else `behind`). A
root that holds MUST replace anything in its slot that is not one, whatever its write token, so nobody can sit in it first.

§20.5 **Keeping it.** Pages not renewed are dropped (`pages.md` §5), and a person may be away for a year. So a server
that holds a root MUST renew every page it names, at least once a day, on whichever servers hold them. A writer
SHOULD too.

§20.6 **Reading it.** `proof(record)` says one of three things, and a reader needs the signer's `qpub` from somewhere it
trusts, never from the record or the list:

- `proven`: a root signed by both keys names the entry, and `V` and `at` are the record's;
- `unproven`: the list was read, is as new as the record, and does not hold it;
- `unknown`: no `qpub`, no list, a list older than the record, or one that could not be read.

Anything a reader does not understand MUST be `unknown`, and only `proven` proves anything. A reader MUST NOT go back to a root older
than one it has seen from that writer. Of several servers' answers it MUST take the newest root that holds, so one
server's bad or old answer does not hide a good one. A server or a peer that holds a list back can make a record
`unknown`; it cannot make a forged one `proven`.

§20.7 **`transition` and `required`.** In `transition` (the default) lists are made and can be read, and nothing is refused
for want of one, so apps and servers from before this revision go on working. In `required`, a node MUST treat a change
that is not `proven` as one whose signature does not verify (§3.3), wherever it came from (the mesh, a server, a pages store),
and MUST have its own entry kept for its list (§20.3) before it sends a change, and in the list on the servers before it sends
the change to them. `required` MUST NOT be turned on where someone still writes with an app that
makes no list.

§20.8 **Overwriting on a server.** Someone with a forged P-256 key could also put a record over the real one. In `required`,
a `user` record, or one of an owned room, goes to the servers with `wl`: the room (§20.2) of its writer's list. A server
has the same two modes as a node. In `transition` (the default) it keeps `wl` and refuses nothing for it, so apps can go back to
`transition`, or to a version from before this one, and still write over their records. In `required` it
MUST take a record with `wl` only when that list is `owner`'s and its entry for the slot has the record's `at`
(else `not-proven`; when it cannot read the list, `later`, and it stays owed), and MUST NOT replace a record that has `wl` with one that
does not have the same. The record grows by 64 characters; no signature is kept with it.

§20.9 **The cost** MUST NOT depend on how many people are in a room: a room's records, and what a node downloads to join
one, are the same size with lists as without. A server keeps `wl` beside a record, 64 characters, and MUST NOT give it to nodes:
only servers use it.

§20.10 **With no server: on the mesh.** What a writer has not yet seen in its list on the servers it also keeps in a
list of its own on the device: the same pages store and root as §20.1 and §20.2, with `prev` 0 and `near` 16 random
hex of that device and visit. It has only those entries, so it is made without knowing the list on the servers, and two devices
that are both away make two. A server MUST refuse it (`bad-signature`), and a writer MUST NOT put it or its pages there: it never takes the place of the
list on the servers. It MAY be made only once someone asks.

Two messages (§6.1), in the envelope of §6.3, go to one peer, by any route, except an ask with `who`, which is broadcast:

```
{ __ppType: 'pp-storage-wrote-req-v1', req, actorId, origin, list, have?, addrs?, who? }
{ __ppType: 'pp-storage-wrote-res-v1', req, actorId, roots?, blobs?, holds? }
```

`list` is the list's room (§20.2). `have` is `{ near: seq }`, what the asker has; `roots` are the newest records of
§20.2 the peer has seen that are newer, at most 5. `addrs`, at most 4, are addresses of pages (`files.md` §3), and `blobs` those the peer has, sealed, by
address, in base64. `who` asks which peers have the list at all, and is answered `holds: true` alone.

- A node with a change to prove that came by the mesh MUST ask the neighbour that passed it on first, then the peer it
  is from. That neighbour got it, and proves it, before this node, so asks follow the change's own way
  back and do not all go to the writer. A peer still reading the list itself SHOULD answer when it has it.
- A node MUST give what it has read of others' lists as well as its own, so a change can be proven when its writer is gone and a peer
  that proved it is there.
- A reader MUST check every root (§20.2) and every page (its hash), whoever gave it, and an entry in any root of the writer's proves a
  record. That something is not in a root from the mesh MUST NOT be read as `unproven`.
- A node from before this revision does not answer, and takes the messages as nothing.

§20.11 **Whose list is whose, on a server.** A server MUST keep, for each P-256 key, the first list whose root it saw hold
(§20.4) with that `pub`: the key's **known list**. It learns it, in either mode, from the roots it keeps or is asked to keep, and, since a
list's servers are not always those of the record, from a record it took whose `wl` (§20.8) names a list it did not know: it MUST read
that list's root where it is kept, and know it only when the root holds and its `pub` is the record's `owner`. It MUST
keep it through restarts, and MUST NOT change it: an account's `qpub` never changes (PigeonIdP §4.3). When it starts, it
takes them from the roots it already has, the oldest root first. In `required`, for a key with a known list, a server
MUST refuse (`not-yours`) a root of another list with that `pub`, and (`not-proven`, or `later` when it cannot read the list or the list is
older than the record) any record whose `owner` is that key and which the known list does not prove (§20.8), whatever
`wl` it carries: also in a slot nobody has written. A key with no known list (a guest's, or an
account only older apps have used) is taken as before this revision. An owned room's pages store root (`pages.md` §6) has an `owner`, so
its owner MUST list it too: `V` is then made from the text its `osig` signs (§7.4).

§20.12 **Servers can be strict before readers.** A node with hybrid keys MUST send `wl` (§20.8) in both modes, so that servers can
be in `required` while nodes are in `transition`. A node whose record is answered `later` or `not-proven` MUST have its list on the
servers (§20.3) and then send the record again, and MUST NOT count it as kept by that server until then.
A server's `required` MUST NOT be turned on while an app from before this revision, or one that gives storage half a key pair, is still used
with the same accounts: what it writes is refused.

§20.13 **What was written before.** Records from before a person's apps kept a list are in none. In `transition`, a node that
has a room open with hybrid keys, and is linked to its servers, MUST once put in its person's list the records there that
the person signed and the list lacks: in an owned room whose owner they are, every record the room's pages store and
the servers have; in any other room, those this device keeps or noted that it wrote (§16.1, `pages.md` §6.8).

- It MUST list a record only when the servers hold that very change now, its signature holds, and nothing newer of that slot is there. A device that was
  away keeps old copies: one of those in the list would make the newer record on the servers `unproven`.
- It MUST NOT replace an entry with an older one.
- It MUST NOT write the records again, and MUST NOT do any of this in `required`: by then P-256 may be broken, and
  listing would vouch for a forgery.
- It SHOULD wait until the page has settled, list all of a room's in one write, and remember on the device that the room is done.

**Known gaps (revision 13).**

- With no server, a change is proven only while its writer, or a peer that has proven it since it started, is on the
  mesh: a node keeps others' roots in memory, not on the device. In `required` a node that comes later takes the change once one
  of them is back, or a server.
- A known list (§20.11) is the first one a server saw: a server that is new after P-256 is broken can be given a
  forged one first. Readers refuse what it keeps for that; the other servers still hold the real one.
- A record nobody covered (§20.13: no device of theirs came back, or its room is only ever open for a moment) is `unknown` to readers,
  and a strict server does not take it from another server: it stays where it is. A server can count them (`checkProofs`)
  before it is made strict.
- A server that keeps neither a person's list nor anything they wrote since this revision does not know their list yet.
- What a guest writes is in no list, so strict readers would not show it. Whether they should is still to be decided.
- A person's list whose page is gone from every server cannot be added to until that page is back.
- A change of `qpub` starts a new list.
- A server owner's passes, taking one back, and the asks for stats and follows (§10) are still signed with P-256 alone. They
  show who visits a server; they change no record.
- Only keys an app passes whole (`qpub` and `qpriv` too) make a list; a node's own key does not yet.
- A reader asks all of a room's servers at once, so it downloads up to three copies of a root and of each page.

*Note:* the maintainer, Dec 31, 2026: "1 room post-quantum not 1 room + each peer!!", and that PeerPigeon is to handle
millions of peers in a mesh.
