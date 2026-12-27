/**
 * Signing as a peer, synchronously, in the same format as UnSea (P-256 ECDSA over SHA-256, the 64-byte
 * compact signature with low S, base64url; public keys as `x.y` in base64url). A peer's ID is the hash of
 * its public key (freertc's peer identity), so a signature by the key an ID names can only come from
 * that peer.
 *
 * Synchronous because what it signs is sent from code that must know at once whether a neighbour took
 * the frame (sendDirect): the signature has to exist before the send.
 */
import { p256 } from '@noble/curves/p256';
import { sha256 } from '@noble/hashes/sha2';
import { bytesToHex } from '@noble/hashes/utils';

export type SigningIdentity = { peerId: string; publicKey: string; privateKey: string };

const encoder = new TextEncoder();

function b64UrlToBytes(text: string): Uint8Array {
  if (!/^[A-Za-z0-9_-]*$/.test(text)) throw new Error('not base64url');
  const b64 = text.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((text.length + 3) % 4);
  return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
}

function bytesToB64Url(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function publicKeyBytes(publicKey: string): Uint8Array {
  const [x, y] = publicKey.split('.');
  if (!x || !y) throw new Error('not a public key');
  const xb = b64UrlToBytes(x);
  const yb = b64UrlToBytes(y);
  if (xb.length !== 32 || yb.length !== 32) throw new Error('not a P-256 public key');
  const out = new Uint8Array(65);
  out[0] = 4;
  out.set(xb, 1);
  out.set(yb, 33);
  return out;
}

/** A signature over `text` with a peer's private key (UnSea's plain signature format). */
export function signAsPeer(text: string, privateKey: string): string {
  const hash = sha256(encoder.encode(text));
  return bytesToB64Url(p256.sign(hash, b64UrlToBytes(privateKey), { lowS: true }).toCompactRawBytes());
}

/**
 * Answers already worked out, by key, signature and the text's hash: the same three always give the same
 * answer. Membership gossip brings each peer's signed entry again and again (from every neighbour, at every
 * renewal), and checking each copy in JavaScript kept an older machine's storage server (the iMac, Dec 27)
 * at a full core, a third of it in verify, so slow to answer that no new link to it could form.
 */
const verified = new Map<string, boolean>();
const VERIFIED_MAX = 20_000;

/** Whether `signature` is `publicKey`'s over `text`. */
export function verifyAsPeer(text: string, signature: string, publicKey: string): boolean {
  try {
    const sig = b64UrlToBytes(signature);
    if (sig.length !== 64) return false;
    const hash = sha256(encoder.encode(text));
    const key = `${publicKey}\n${signature}\n${bytesToHex(hash)}`;
    const known = verified.get(key);
    if (known !== undefined) return known;
    const ok = p256.verify(sig, hash, publicKeyBytes(publicKey), { lowS: true, format: 'compact' });
    if (verified.size >= VERIFIED_MAX) verified.clear();
    verified.set(key, ok);
    return ok;
  } catch {
    return false;
  }
}

const idByKey = new Map<string, string>();
/** The peer ID a public key names (freertc's peerIdOf, worked out synchronously). */
export function peerIdOfKey(publicKey: string): string {
  let id = idByKey.get(publicKey);
  if (!id) {
    id = bytesToHex(sha256(encoder.encode(JSON.stringify(['freertc-peer', 1, publicKey]))));
    if (idByKey.size > 10_000) idByKey.clear();
    idByKey.set(publicKey, id);
  }
  return id;
}

/** Whether `signature` over `text` is by the peer `peerId` names, with `publicKey` the key it is a hash of. */
export function signedByPeer(peerId: string, text: string, signature: unknown, publicKey: unknown): boolean {
  if (typeof signature !== 'string' || typeof publicKey !== 'string') return false;
  try {
    if (peerIdOfKey(publicKey) !== String(peerId).toLowerCase()) return false;
  } catch {
    return false;
  }
  return verifyAsPeer(text, signature, publicKey);
}
