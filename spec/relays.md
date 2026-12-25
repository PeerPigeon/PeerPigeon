# PeerPigeon and relays

**Revision 4** (2026-12-25; revisions 2 and 3 the same day, revision 1 2026-12-10). Normative. Section numbers are stable: a later revision adds sections or
words, it does not renumber or reuse them.

The key words MUST, MUST NOT, SHOULD, SHOULD NOT and MAY are as in RFC 2119.

This spec covers how a PeerPigeon peer uses relays: what a relay is for (§1), which relay it picks
(§2–§4), what it shares about relays (§5) and how it shows them (§6). The relay itself, and the wire
protocol between a peer and a relay, are freertc's (`freertc/spec/freertc.md`) and PSP's. The code is
`src/relay-choice.ts` and the relay parts of `src/index.ts`.

Every MUST below is held by a test that names its section. A MUST with no test is a bug in this spec or
in the tests.

---

## §0 Post-quantum is required

§0.1 Choosing a relay signs nothing and seals nothing. What a peer signs or seals through a relay
(signaling, PSP) MUST meet `mesh.md` §0 and freertc's §0.

---

## §1 What a relay is for

§1.1 A relay introduces peers: it carries signaling until they have a WebRTC link, and nothing else. A
peer MUST NOT send a relay app data, storage records or blobs, or file pieces to keep, and MUST NOT
rely on a relay storing anything.

§1.2 A peer MUST NOT use a TURN server. Peers that cannot link directly link through other peers
(signaling over the mesh, PSP), never through a relay carrying their traffic.

§1.3 Once peers are linked, the mesh MUST keep working with no relay at all (`mesh.md` §7).

---

## §2 Candidates

§2.1 A room's routing key is `sha256(JSON.stringify(['freertc-kad', 1, 'scope', network, room]))`,
the key freertc relays publish the room under.

§2.2 Each relay is placed at `RELAY_VIRTUAL_IDS` (4) points: its node id (64 hex), and
`sha256(nodeId + ":" + i)` for i = 1..3. A relay's distance to a key is its nearest point's XOR
distance. A relay without a 64-hex node id MUST be ignored; a URL listed twice is kept once.

§2.3 (rev 4) **Rooms are names, not places** (the maintainer, Dec 25, 2026: "rooms are logical PeerPigeon
names, why do peers have to converge on one relay?"). Relays federate and find a room's peers wherever
they are, so a peer MUST NOT pick relays by the room key: every known relay is a candidate, and peers
spread over them by their own ids (§3.2). Revisions 1 to 3 took the `RELAY_CANDIDATES` (5) relays nearest
the room key, so a room's peers gathered on a few relays; §2.1's key is now the relays' business only.

§2.4 (rev 2, rev 3) **Local relays first, XOR second** (the maintainer, Dec 25, 2026). Whenever a peer
tries relays one after another, local relays MUST come first and the rest after them, each group by XOR
distance to the peer id (§2.2's ids; SHA-256 of the host when a relay's node id is unknown), so peers
spread over the local relays as over the cloud ones. A relay is local when the DNS
directory lists it (freertc §14, an expired entry included), when a relay list said `relay_kind: local`
for it at its own address (not a tunnel), or when an earlier relay list on this device said so: a peer
MUST remember those (`peerpigeon:local-relays`, at most 32) so it asks them first before any list has
answered. The relay list (`/api/v1/relays`) MUST be asked of one relay at a time in that order until one
answers. A relay that does not answer, or answers with an error (429 when
Cloudflare's daily limit is reached), is passed over. A tunnel URL (`/t/<node id>/ws`) is not asked:
its path is not that relay's own list.

---

## §3 Order

§3.1 A relay is healthy unless it is at 90% or more of its capacity, or it failed more than 5% of at
least two attempts. Failures count half after 10 minutes, a quarter after 20, and so on.

§3.2 (rev 4) Candidates MUST be ordered by tier, then XOR distance to the peer id (§2.2), then score
(revisions 1 to 3: tier, score, XOR):

| Tier | Relays |
|---|---|
| 0 | direct, healthy |
| 1 | direct, not healthy |
| 2 | local, healthy, at its own address |
| 2.5 | local, healthy, reached only through a cloud relay's tunnel (`/t/<node id>/ws`) (rev 4) |
| 3 | cloud, healthy |
| 4 | local, not healthy |
| 5 | cloud, not healthy |

§3.3 `score = joinMs + 2000 · failureRate + 1000 · loadRatio (+ 300 when reached only through a
tunnel)`; a relay nobody measured has `joinMs` 600.

§3.4 Hysteresis: the relay used last MUST stay first unless the best is in a lower tier, or in the same
tier and scores at least 30% less (`RELAY_SWITCH_MARGIN`).

§3.5 The same inputs MUST always give the same order.

§3.6 An https page MUST NOT pick a plain `ws://` relay other than one on this machine. A named host
MUST be reached with `wss://`; a relay at a bare public IP keeps `ws://`.

---

## §4 Measurements

§4.1 A peer measures its own joins (connect to registered, an exponential moving average with weight
0.3) and failures, and keeps them in `localStorage` (`peerpigeon:relay-scores:v1`) when there is one,
so a returning peer starts from what worked.

§4.2 A peer's own measurement MUST count three times what neighbours share. Shared measurements MUST be
bounded (at most 16 sources per relay, values clamped) and ignored when older than 24 hours or from the
future.

---

## §5 Sharing scores

§5.1 Peers share relay scores with neighbours as `pp-relay-scores`. These are reserved (`mesh.md` §6):
they MUST go to the score book, never to the app.

---

## §6 Showing a relay

§6.1 A relay MUST be shown by its host name or its node id, never by a label with an IP address in it,
and never by a private address.

---

## §7 Tests

| § | Test |
|---|---|
| §2, §3.1–§3.5, §4, §5 | `tests/relay-choice.test.mjs` |
| §2.2, §2.4, §3.6 | `tests/signaling-selection.test.mjs` |
| §6 | `tests/relay-name.test.mjs` |
| §1 | not yet: a test that a node sends a relay nothing but signaling is added with the next relay change |
