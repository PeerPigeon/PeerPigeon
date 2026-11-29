/**
 * PigeonIdP accounts in the demo: the same accounts as PigeonChess, PigeonMeet, Jot and the console.
 * Nobody has to sign in; a peer without an account shows its peer id.
 *
 * An account is a signed record (pigeonidp/records): name, public keys, and the private keys sealed with
 * the password. A local freertc relay keeps them (it is a PigeonIdP server); the room's storage keeps a
 * copy too, so a record put here can be found by the room's other peers on any relay. A relay keeps a
 * name for the key that registered it first. Accounts are post-quantum (version 2 records, unsea 3);
 * an older one is moved over at its next login.
 *
 * Who is who: a signed-in peer tells the room "account <name> is on peer <id>", signed with the
 * account's key. The others check it against the account's record before showing the name.
 */
import * as unsea from 'unsea';
import {
  aliasKey, createAccountRecord, isPostQuantumRecord, openAccountRecord, upgradeAccountRecord,
  validAlias, verifyAccountRecord,
} from 'pigeonidp/records';

/** PigeonChess's namespace: an account made there signs in here, and a name is one person on both. */
export const NAMESPACE = 'pigeon-chess';
const storeKey = (alias) => `account:${aliasKey(alias)}:${NAMESPACE}`;

// Staying signed in on this device until logging out: the account's keys, encrypted with an AES key kept
// in IndexedDB beside them (the browser's own, not extractable, on a secure page; bytes on plain http).
const SESSION_DB = 'peerpigeon-demo-session';
const openDb = () => new Promise((resolve, reject) => {
  const req = indexedDB.open(SESSION_DB, 1);
  req.onupgradeneeded = () => req.result.createObjectStore('kv');
  req.onsuccess = () => resolve(req.result);
  req.onerror = () => reject(req.error);
});
const idb = async (mode, run) => {
  const db = await openDb();
  try {
    return await new Promise((resolve, reject) => {
      const req = run(db.transaction('kv', mode).objectStore('kv'));
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  } finally { db.close(); }
};
const deviceKey = async () => {
  const subtle = unsea.getSubtle();
  if (unsea.hasNativeSubtle()) {
    const kept = await idb('readonly', (s) => s.get('device-key'));
    if (kept) return kept;
    const key = await subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
    await idb('readwrite', (s) => s.put(key, 'device-key'));
    return key;
  }
  let raw = await idb('readonly', (s) => s.get('device-key-bytes'));
  if (!raw) {
    raw = crypto.getRandomValues(new Uint8Array(32));
    await idb('readwrite', (s) => s.put(raw, 'device-key-bytes'));
  }
  return subtle.importKey('raw', raw, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
};
async function keepSession(session) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await unsea.getSubtle().encrypt({ name: 'AES-GCM', iv }, await deviceKey(), new TextEncoder().encode(JSON.stringify(session)));
  await idb('readwrite', (s) => s.put({ iv, data }, 'session'));
}
/** The account signed in on this device before (until logging out), or null. */
export async function keptSession() {
  try {
    const kept = await idb('readonly', (s) => s.get('session'));
    if (!kept) return null;
    const plain = await unsea.getSubtle().decrypt({ name: 'AES-GCM', iv: kept.iv }, await deviceKey(), kept.data);
    const session = JSON.parse(new TextDecoder().decode(plain));
    return session?.alias && session.keys?.pub && session.keys?.priv ? session : null;
  } catch { return null; }
}

const coded = (message, code) => Object.assign(new Error(message), { code });

/**
 * The account functions, given how to reach the mesh: { relayRequest(body), storage() } where storage()
 * is the room's PeerPigeonStorage (or null before it is up).
 */
export function createIdentity({ relayRequest, storage }) {
  const askRelay = async (body) => {
    try {
      const answer = await relayRequest(body);
      return answer?.error === 'unsupported' ? null : answer;
    } catch { return null; } // not on a relay, or a cloud relay that keeps no accounts
  };

  async function storeGet(alias, waitMs) {
    const s = storage();
    if (!s) return null;
    const deadline = Date.now() + Math.max(0, waitMs || 0);
    for (;;) {
      const record = await s.retrieve('public', storeKey(alias), { timeoutMs: 3000 }).catch(() => null);
      if (record?.value) return record.value;
      if (Date.now() >= deadline) return null;
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }
  }

  /** Put a record wherever accounts are kept. 'taken': the relay has the name for another key. */
  async function publishRecord(record) {
    const answer = await askRelay({ action: 'idp-put', record });
    if (answer?.ok === false && answer.error === 'taken') return 'taken';
    await storage()?.put('public', storeKey(record.alias), JSON.parse(JSON.stringify(record))).catch(() => {});
    return 'ok';
  }

  /** The verified record for a name: from the relay first, then the room's storage. */
  async function findRecord(alias, waitMs = 0) {
    const answer = await askRelay({ action: 'idp-get', namespace: NAMESPACE, alias });
    if (answer?.record && await verifyAccountRecord(answer.record)) return answer.record;
    const record = await storeGet(alias, waitMs);
    return record && await verifyAccountRecord(record) && aliasKey(record.alias) === aliasKey(alias) ? record : null;
  }

  async function finish(alias, keys) {
    await keepSession({ alias, keys }).catch((e) => console.warn('Could not keep the session:', e));
    return { alias, keys };
  }

  async function createAccount(alias, password) {
    alias = String(alias || '').trim();
    if (!validAlias(alias)) throw coded("That name can't be used", 'bad-name');
    if (await findRecord(alias, 1000)) throw coded('That name is already taken', 'name-taken');
    const keys = await unsea.generateRandomPair(); // with post-quantum keys
    const record = await createAccountRecord({ alias, namespace: NAMESPACE, keys, password });
    if (await publishRecord(record) === 'taken') throw coded('That name is already taken', 'name-taken');
    await unsea.saveKeys(alias, keys, password).catch(() => {});
    return finish(alias, keys);
  }

  async function logIn(alias, password) {
    alias = String(alias || '').trim();
    // This device first: keys saved here at registration or an earlier login.
    let keys = null;
    try { keys = (await unsea.loadKeys(alias, password)) ?? null; } catch { keys = null; }
    const had = keys;
    let record = null;
    if (!keys) {
      record = await findRecord(alias, 15000);
      if (!record) throw coded('Account not found', 'not-found');
      keys = await openAccountRecord(record, password); // throws on a wrong password
    }
    // Bring the account up to date: post-quantum keys, and a version 2 record wherever accounts are kept.
    try {
      record ??= await findRecord(alias, 0);
      if (record && record.pub === keys.pub) {
        if (isPostQuantumRecord(record)) {
          if (keys.qpub !== record.qpub || !keys.qpriv || !keys.kpriv) keys = await openAccountRecord(record, password);
        } else {
          const upgraded = await upgradeAccountRecord(record, password);
          keys = upgraded.keys;
          record = upgraded.record;
          await publishRecord(record);
        }
      } else if (!record) {
        if (!unsea.hasPostQuantumKeys(keys)) keys = unsea.upgradePair(keys);
        await publishRecord(await createAccountRecord({ alias, namespace: NAMESPACE, keys, password }));
      } else {
        // The name's record is another key's: what was saved on this device is not that account.
        throw coded('Wrong username or password', 'bad-login');
      }
    } catch (error) {
      if (error?.code) throw error;
      console.warn('Could not bring the account up to date:', error);
    }
    if (keys !== had) await unsea.saveKeys(alias, keys, password).catch(() => {});
    return finish(record?.alias || alias, keys);
  }

  async function logOut() {
    await idb('readwrite', (s) => s.delete('session')).catch(() => {});
  }

  // Names on peers: "account <alias> is on peer <peerId>" (or has left it), signed with the account's key.
  const claimText = ({ alias, peerId, at, out }) => `pp-account|${NAMESPACE}|${aliasKey(alias)}|${peerId}|${at}|${out ? 'out' : 'in'}`;

  async function signClaim(account, peerId, out = false) {
    const at = Date.now();
    const claim = { alias: account.alias, peerId, at, out: !!out, pub: account.keys.pub, qpub: account.keys.qpub || null };
    claim.sig = await unsea.signMessage(claimText(claim), account.keys);
    return claim;
  }

  /** The claim's account name when its signature is the account's (by its record), else null. */
  async function checkClaim(claim) {
    if (!claim?.alias || !claim.peerId || !claim.sig || !Number.isFinite(claim.at)) return null;
    const record = await findRecord(claim.alias, 5000);
    if (!record || record.pub !== claim.pub) return null;
    const keys = isPostQuantumRecord(record) ? { pub: record.pub, qpub: record.qpub } : record.pub;
    const ok = await unsea.verifyMessage(claimText(claim), claim.sig, keys).catch(() => false);
    return ok ? record.alias : null;
  }

  return { findRecord, createAccount, logIn, logOut, signClaim, checkClaim };
}
