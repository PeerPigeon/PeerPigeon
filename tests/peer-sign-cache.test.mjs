// A peer's signature is checked once: the same key, signature and text give the answer worked out before,
// so membership gossip that brings the same signed entry again and again costs one check, not one each time
// (Dec 27: the iMac's storage server spent a third of a core re-checking them). Anything changed is checked anew.
import assert from 'node:assert/strict';
import test from 'node:test';
import { createPeerIdentity } from 'freertc/client';
import { signAsPeer, verifyAsPeer, signedByPeer } from '../src/peer-sign.ts';

test('a signature checked before gives the same answer at once; anything changed is checked anew', async () => {
  const me = await createPeerIdentity();
  const other = await createPeerIdentity();
  const text = JSON.stringify(['member', me.peerId, 1, 7, 'alive']);
  const sig = signAsPeer(text, me.privateKey);

  assert.equal(verifyAsPeer(text, sig, me.publicKey), true);
  assert.equal(signedByPeer(me.peerId, text, sig, me.publicKey), true);
  // Changed text, another key, another peer id, a changed signature: each refused, cached answer or not.
  assert.equal(verifyAsPeer(text + ' ', sig, me.publicKey), false);
  assert.equal(verifyAsPeer(text, sig, other.publicKey), false);
  assert.equal(signedByPeer(other.peerId, text, sig, me.publicKey), false);
  const flipped = (sig[10] === 'A' ? 'B' : 'A');
  assert.equal(verifyAsPeer(text, sig.slice(0, 10) + flipped + sig.slice(11), me.publicKey), false);
  // And asked again after those, still the right answers.
  assert.equal(verifyAsPeer(text, sig, me.publicKey), true);
  assert.equal(verifyAsPeer(text + ' ', sig, me.publicKey), false);

  // The same entry 2000 times costs about what one check does, not 2000 checks.
  const fresh = JSON.stringify(['member', me.peerId, 2, 8, 'alive']);
  const freshSig = signAsPeer(fresh, me.privateKey);
  const t0 = performance.now();
  assert.equal(verifyAsPeer(fresh, freshSig, me.publicKey), true);
  const one = performance.now() - t0;
  const t1 = performance.now();
  for (let i = 0; i < 2000; i++) assert.equal(verifyAsPeer(fresh, freshSig, me.publicKey), true);
  const repeats = performance.now() - t1;
  assert.ok(repeats < Math.max(one * 50, 200), `2000 repeats took ${repeats.toFixed(0)} ms (one check: ${one.toFixed(1)} ms)`);
});
