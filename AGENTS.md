# AGENTS.md: PeerPigeon

PeerPigeon is the library apps are built on: a WebRTC mesh between peers (gossip, direct messages,
media), peer identity, room storage replicated between peers and kept by storage servers, pages
(a room's records folded for fast lists and search), and files in chunks. It signals through freertc
and signs and seals through UnSea.

## The specs

All normative. Read the section that covers your change before touching code.

- **PSP** (signaling; https://docs.peerpigeon.io/blocks/psp, implemented by freertc): used, not
  redefined here.
- **CECR**, Convergent Extremal Coordinate Routing (https://docs.peerpigeon.io/blocks/cecr): how a
  message crosses a partly connected mesh. `tests/cecr-conformance.test.mjs` is its conformance test.
- `spec/mesh.md`: peer ids from keys, what a peer signs, gossip and direct messages, encryption on the
  mesh, reserved messages, `pauseRelay`.
- `spec/storage.md`: the spaces and who may write each, signed changes, versions, tombstones, mesh
  sync, and the storage server protocol (records, owned rooms, placement, clears, owners and passes).
- `spec/pages.md`: the pages store (layout, encryption, search, leases) and a room's pages store (who
  folds, when, what a reader checks).
- `spec/files.md`: file shares by hash, and blobs sealed by their hash on the servers.
- `spec/relays.md`: what a relay is for, and how a peer picks one.

Each spec's §0 lists where the code does not yet meet post-quantum (the known gaps); closing them is
code work that follows the spec, not a change to it. Each spec's last section maps sections to tests;
a `*-conformance.test.mjs` file holds the formats.

## Rules specific to PeerPigeon

- **Every app depends on this.** A change to anything on the wire (gossip, storage records, server
  answers, pages) must keep working with the previous published version for a transition period: test
  an old peer and a new peer together.
- **Storage servers can't be trusted with honesty, only with keeping bytes:** readers check every
  record's signature and owner, and every page entry. A test with a forged or omitted record goes
  with every storage change.
- **`dist/` is committed** and is what apps install from GitHub: rebuild it (`npm run build`) in the
  same pull request as the source change, and check its diff holds only that change.
- Larger changes go on `dev` (or a branch) and are merged to `main`, which publishes. Apps move to a
  new `main` through their dependency bots, so name in the pull request which apps need testing.

## Commands

- `npm run build`: tsup to `dist/` (ESM, CJS, types). `npm run build:browser` for the browser bundle.
- Unit tests: `node --test tests/*.test.mjs` (built `dist/`; build first). `npm run test:delivery` for gossip delivery.
- `npm test`: the end-to-end loop (Playwright, several browsers) against a local relay.
- A local relay and storage server for tests: freertc's Node relay (see its AGENTS.md) and PigeonFS
  `src/node/server.ts --signal ws://127.0.0.1:<port>/ws`. Browsers in tests need
  `--disable-features=WebRtcHideLocalIpsWithMdns` when outside hosts are blocked, or peers never connect.

## Used by

Every PeerPigeon app (Loft and its apps, Chess, Meet, Jot, Feed, Console, addy.pw, gitpigeon.dev),
PigeonFS, PigeonAI, PigeonStack's mail bridge.
## How work is done here: the spec comes first

The spec in `spec/` is the contract. The code implements it, and the tests prove it.

1. **Read the spec section** that covers what you are changing before touching code. If none
   covers it, the change starts with a new section.
2. **A change to behaviour that other implementations or other repos can see** (a wire format, a
   field, a signature input, a default that peers rely on, an error answer) changes the spec in the
   same pull request. Spec first, code second, in that order of commits.
3. **Normative words** follow RFC 2119: MUST, MUST NOT, SHOULD, SHOULD NOT, MAY. Use them only for
   what a conforming implementation is held to. Explanation goes in non-normative notes.
4. **Every MUST has a test** that names its section, e.g. `test('§6.2 a record without a signature is refused', …)`.
   A MUST with no test is a bug in the tests.
5. **Section numbers are stable.** Don't renumber; add new sections at the end of their chapter and
   mark withdrawn ones `Withdrawn in revision N`.
6. **Revisions are additive.** Each spec has a revision number and a changelog at its top. A change
   that an older peer would reject or misread is a breaking change: it needs a new major version of
   the format (its version field), a transition period where both are accepted, and a note in the
   changelog saying when the old one stops being accepted.
7. **When code and spec disagree,** don't silently pick one. Say which is wrong in the pull request
   and fix that one, with a test.
8. **Don't guess.** Check the spec, the code and the tests; run the code to see what it does. If
   something is still unclear, ask rather than assume.

## Rules that hold across every PeerPigeon repo

- **Relays introduce peers and nothing more.** A relay MUST NOT store application data, accounts,
  messages or files, and MUST NOT reveal a peer's private IP address. No TURN server.
- **No polling.** Changes are pushed when they happen (events, server push), never fetched on a timer
  to find out whether something changed.
- **Post-quantum is required, not optional.** New key pairs and accounts carry post-quantum keys
  (ML-DSA-65, ML-KEM-768); new signatures are hybrid and new sealed messages use the hybrid format.
  Classic-only (P-256 alone) formats are read, so old data keeps working, and never written for new data.
  See UnSea's spec, §0.
- **Storage servers hold ciphertext and hashes** wherever the data is private; they can't read it.
- **Signatures are checked by whoever receives the data**, never trusted because of where it came from.
- **Tests never reach public relays or storage servers.** Run a local relay and storage server on
  127.0.0.1 (see Testing). Never load-test or soak the public relays.
- **Commits** are authored by the maintainer (Daniel Raeder). Don't re-author commits, and don't set an
  AI as author or committer. Commit messages say what changed and why, in plain words.
- **`main` publishes to npm** (release.yml). Don't push to `main` without the maintainer's go-ahead;
  public repos follow the maintainer's push hours.

## Before you finish

- [ ] The spec section is updated (or a new one added), with its revision and changelog bumped if the
      behaviour others see changed.
- [ ] Every new or changed MUST has a test naming its section, and the whole suite passes.
- [ ] Nothing reached a public relay or storage server while testing.
- [ ] The README still matches (examples, options, defaults).
- [ ] Repos that depend on this one are named in the pull request, with what they need to change.
