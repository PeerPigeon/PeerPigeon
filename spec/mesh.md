# PeerPigeon mesh

**Revision 5** (2027-01-02). Normative. Section numbers are stable: a later revision adds sections or
words, it does not renumber or reuse them.

Changelog:

- Revision 5 (2027-01-02): §4.4 added. A large direct message is not spread over the mesh. Nothing on the wire changes;
  peers from before this still spread theirs, and a peer with this revision stops what reaches it.
- Revision 4 (2026-12-27): §0.1 relaxed. An identity that lasts only while the peer runs may be P-256 alone.
  Nothing on the wire changes.

The key words MUST, MUST NOT, SHOULD, SHOULD NOT and MAY are as in RFC 2119.

This spec covers what a PeerPigeon peer is on the mesh: its identity (§2), what it signs (§3), gossip
and direct messages (§4), encryption on the mesh (§5), reserved messages (§6), leaving the relays
(§7), running in Node (§9) and diagnosis (§10). Two specs it builds on are normative and are not repeated here:

- **PSP**, the Peer Signaling Protocol (draeder/peer-signaling-protocol-specification, rev 3): how
  peers find each other through relays and set up WebRTC.
- **CECR**, membership, overlay repair and delivery (docs.peerpigeon.io/blocks/cecr), held by
  `tests/cecr-conformance.test.mjs`.

The code is `src/index.ts` (`PartialMesh`, `PeerPigeonNode`), `src/gossip.ts`, `src/peer-sign.ts` and
`src/crypto.ts`. Relays are in `relays.md`; storage in `storage.md`.

Every MUST below is held by a test that names its section. A MUST with no test is a bug in this spec or
in the tests.

---

## §0 Post-quantum is required

§0.1 A peer whose identity lasts only as long as it runs (§1) MAY have a P-256 key alone, and sign what it
signs (§3, §5.3) with it: once the peer has stopped nothing trusts that key, so breaking it later gives nothing. An
identity kept longer than one run MUST include an ML-DSA-65 key, and what it signs MUST be an UnSea hybrid signature
(`pq1.<ecdsa>.<mldsa>`), verified against both halves. Neither covers a signature kept with data that outlives the
peer: those are `storage.md` §0.

Note (not normative): decided by the maintainer, Dec 27, 2026, because peer ids are ephemeral. What is left is someone
who breaks P-256 while the peer is still online and poses as it.

§0.2 A direct message encrypted to a peer (§5.2) MUST use the UnSea hybrid seal (ECDH P-256 and
ML-KEM-768). A peer MUST NOT send ECDH alone; it MAY read an ECDH-only message from an older peer.

§0.3 Symmetric room encryption (AES-256-GCM, §5.1) stays.

**Known gaps (revision 1).** These are where the code does not yet meet §0.

- `crypto.ts` sends a direct message with ECDH alone to a peer that has not announced a `kpub`.
  §0.2 has it wait for the `kpub` (or refuse) instead.
- `tests/crypto-pq.test.mjs` asserts the ECDH-only fallback that §0.2 forbids; that test changes with
  the code.

---

## §1 Terms

- **peer**: one running PeerPigeon node, with one peer id for as long as it runs.
- **network**: the namespace peers meet in (`networkId`); peers in different networks never meet.
- **room**: a group within a network that shares a room key (§5.1).
- **neighbour**: a peer this peer has an open WebRTC data channel with.
- **relay**: a freertc signaling server (`relays.md`); it introduces peers and nothing more.

---

## §2 Identity

§2.1 A peer id is 64 lower-case hex: `sha256(JSON.stringify(['freertc-peer', 1, publicKey]))`, where
`publicKey` is the peer's P-256 public key as UnSea writes it (`x.y`, base64url). (An identity
kept longer than one run, §0.1, would name both its keys; no peer has one.)

§2.2 A signature "by a peer id" MUST be checked by both: the key's hash is the id (§2.1), and the
signature verifies against the key. Either failing MUST refuse the frame.

§2.3 The short form shown to people is the first four characters of the id, exactly; an id of four
characters or fewer is shown as it is.

---

## §3 What a peer signs

§3.1 A peer signs every frame it originates that speaks for it, over these texts:

| Frame | Signed text |
|---|---|
| gossip | `JSON.stringify(['pp-gossip', 1, id, timestamp, sender, maxHops, data ?? null, metadata ?? {}])` |
| routed direct | `JSON.stringify(['pp-direct', 1, id, from, to, timestamp, maxHops, originConfigId ?? null, originViewId ?? null, data ?? null])` |
| membership record | `JSON.stringify(['pp-member', 1, peerId, incarnation, sequence, state, issuedAt, validUntil])` |
| capacity | `JSON.stringify(['pp-capacity', 1, peerId, maxPeers, connectedPeers, updatedAt])` |
| topology | `JSON.stringify(['pp-topology', 1, peerId, connectedPeerIds, updatedAt])` |

Fields that change on the way (`hops`, `path`, `sentAt`, travel time) are not signed.

§3.2 A peer MUST refuse a gossip or direct message whose signature is not by its `sender` / `from`
(§2.2), and MUST refuse a membership, capacity or topology statement not signed by the peer it is
about: no peer can say another is alive, has left, or has given links.

§3.3 Link-local frames (CECR state, delivery receipts, echoes, anti-entropy) are not signed; they MUST
be taken only from the neighbour on that link, and MUST NOT be passed on as from anyone else.

§3.4 Identity mode `transition` (revision 1 default): an unsigned frame from a peer that has never
signed MAY be taken; once a peer has signed anything, nothing unsigned is taken as from it. A bad
signature is never taken. Mode `required`: only signed frames.

**Known gap.** §3.4's `transition` exists for peers older than signing. It goes when `required`
becomes the default; that is a code change after this spec.

---

## §4 Gossip and direct messages

§4.1 A broadcast MUST reach every peer in the network that is connected to the sender through the
mesh, once each (by its `id`), within `maxHops`. A peer that missed it while away MAY get it again by
anti-entropy (CECR), but only within the broadcast's first-spread window and never into a later
membership view.

§4.2 A direct message MUST be delivered only to `to`, routed through neighbours when not one itself.

§4.3 A message's travel time MUST be worked out from local measurements on each link (link round trips
and time held), never by comparing clocks of different peers.

§4.4 A direct message longer than 16 KB (the whole frame, in characters) MUST NOT be spread. To a neighbour it goes
straight. Otherwise its sender MUST NOT give it to more than five neighbours (two when it knows a way to the target),
and a peer passing it on MUST NOT send it to more than one. One whose target is neither in a peer's live view nor at the
end of a way it knows MUST go no further there, whoever sent it. Shorter ones still look for their target over every
link.

Note (not normative): found Jan 2, 2027. A storage server from before storage.md §17.1 copied its blobs, about 170 KB
each, to a server nobody was linked to. Every peer passed each one on to all its neighbours: one machine took in 13 a
second and sent each 11 times, its servers were at a full core, and lookups took up to 8 s. In a 50-peer partial mesh a
large message now arrives every time as an answer (123 of 123) and after any one broadcast (41 of 41), and 117 of 123
times at a peer that nothing was heard from before.

---

## §5 Encryption on the mesh

§5.1 Room broadcasts are `{ __ppType: 'pp-encrypted-broadcast-v1', from, roomCipher: { alg: 'A256GCM',
iv, ct }, ... }` with the AES-256-GCM key `SHA-256("peerpigeon:room-broadcast:v1:" + roomId)`, or
`SHA-256("peerpigeon:room-broadcast:v1:" + roomId + ":" + roomSecret)` when the room has a secret. A
room's broadcasts MUST NOT be read in another room; a broadcast for another room is counted, not
reported as an error.

§5.2 Direct messages are `pp-encrypted-direct-v1`, sealed to the recipient with UnSea (§0.2).

§5.3 A peer announces its keys (`pp-crypto-public-info-v1`; asked with `pp-crypto-public-request-v1`)
signed by its identity over `JSON.stringify(['peerpigeon-keys', 1, from, pub, epub, kpub ?? null,
timestamp])`. A `kpub` MUST be refused unless it is 1579 base64url characters (1184 bytes). An
announcement not signed by the peer id it names MUST be refused.

---

## §6 Reserved messages

§6.1 Payloads whose `__ppType` starts with `pp-storage-`, `pp-signal-`, `pp-relay-`, `pp-media-`,
`pp-files-` or `pp-blob-`, and the crypto protocol's own payloads, are PeerPigeon's. They MUST NOT reach
the app's message handlers, and an app MUST NOT send them.

---

## §7 Leaving the relays

§7.1 `pauseRelay()` MUST close this peer's relay links and open none until `resumeRelay()`. Open peer
links MUST stay up and keep carrying gossip, direct messages and storage. `relayPaused` says which it
is, and `onRelayPaused` hears each change (pushed, not polled).

§7.2 While paused, nobody new finds the room through this peer's relays; peers it reaches through the
mesh MAY still be dialled (signaling over the mesh, PSP).

---

## §8 Tests

| § | Test |
|---|---|
| §2.1, §2.2, §3.1–§3.4 | `tests/peer-signatures.test.mjs` |
| §2.3 | `tests/peer-id.test.mjs` |
| §4 | `tests/gossip-delivery.test.mjs`, `tests/cecr-conformance.test.mjs`, `tests/storage-large-direct.test.mjs` (§4.4) |
| §5.1 | `tests/room-isolation.test.mjs` |
| §5.2, §5.3 | `tests/crypto-pq.test.mjs`, `tests/gossip-delivery.test.mjs` (crypto API) |
| §6 | `tests/gossip-delivery.test.mjs` (reserved payloads) |
| §7 | not yet in this repo (PigeonChess's end-to-end test covers it): a unit test is added with the next mesh change |
| §2.1, §3.1 formats | `tests/mesh-conformance.test.mjs` |
| §0.2 | not yet: added with the change to direct messages |
| §9 | `tests/node-webrtc.test.mjs` |
| §10 | `tests/diagnose.test.mjs` |

---

## §9 Running in Node

§9.1 In Node, when `globalThis.RTCPeerConnection` is not a function, `PartialMesh.init()` (and so
`PeerPigeonNode.start()`) MUST load werift and install its WebRTC classes as the browser globals before
connecting, so the same code runs in a browser and in Node with no setup. It MUST NOT replace an
`RTCPeerConnection` that is already there (a browser's, or one the app installed).

§9.2 When no WebRTC implementation can be had (werift is not installed), `init()` MUST reject with an
error that says so and names the package to install, before any connection is tried. It MUST NOT fail
later with `RTCPeerConnection is not defined`.

§9.3 In Node without a global `WebSocket` (Node before 22), the same applies to `ws`.

*Note:* an AI agent installing PeerPigeon in Node got `RTCPeerConnection is not defined` and had to find
and wire up werift itself (Dec 17, 2026). werift is an optional dependency: it is installed with
PeerPigeon in Node, and a browser build never loads it.

## §10 Diagnosis

§10.1 `PeerPigeonNode.diagnose()` MUST resolve, never reject, with one report of: the runtime, whether
WebRTC and WebSocket are available and where WebRTC came from, the relay and whether it is connected, an
ICE check (the kinds of candidate gathered and how long it took), whether encryption is ready, whether
storage is on, the peers discovered and connected, and `problems`: plain sentences, empty when nothing
is wrong. `ok` is true exactly when `problems` is empty.

§10.2 The report MUST NOT contain an IP address or any key (public or secret): it is meant to be pasted
into a chat or a bug report. ICE candidates are counted by kind (host, srflx, prflx, relay), never listed.
Peers are given by peer id.

§10.3 The ICE check MUST give up after its timeout (default 5 s) and close what it opened. With
`{ ice: false }` it is not run.

*Note:* the same AI agent found that when a connection stalled, finding out why took trial and error
(Dec 17, 2026). `npx peerpigeon doctor` prints this report; `npx peerpigeon self-test` runs two nodes on a
local relay and checks linking, messages, encryption, storage and disconnects.

### Revisions
- Revision 2 (2026-12-17): §9 added (WebRTC in Node without setup).
- Revision 3 (2026-12-17): §10 added (diagnosis).
