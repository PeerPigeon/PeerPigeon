import { createHash } from 'node:crypto';
export const sha = (s) => createHash('sha256').update(s).digest('hex');
export const settle = (ms = 60) => new Promise((r) => setTimeout(r, ms));
let n = 0;
export const serverId = () => sha(`id-${n++}`);
// A scope for storage servers in memory: nodes that see each other's roles, no network.
export function makeScope() {
  const nodes = new Map();
  const link = (a, b) => {
    if (a.links.has(b.id) || a.off || b.off) return;
    a.links.add(b.id); b.links.add(a.id);
    queueMicrotask(() => { a.emit('peerConnected', b.id); b.emit('peerConnected', a.id); });
  };
  const node = (id, role = null) => {
    const listeners = new Map();
    const n = {
      id, role, links: new Set(), got: 0, off: false,
      on(event, cb) { if (!listeners.has(event)) listeners.set(event, new Set()); listeners.get(event).add(cb); },
      emit(event, data) { for (const cb of listeners.get(event) ?? []) cb(data); },
      async start() {}, async destroy() { n.down(); nodes.delete(id); },
      getClientId: () => id,
      getDiscoveredPeers: () => [...nodes.values()].filter((o) => o.id !== id && !o.off).map((o) => o.id),
      getConnectedPeers: () => [...n.links],
      getPeerRole: (peer) => nodes.get(peer)?.role ?? null,
      connectToPeer: (peer) => { const o = nodes.get(peer); if (o) link(n, o); },
      sendDirect(to, data) {
        if (!n.links.has(to)) return null;
        const text = JSON.stringify(data);
        queueMicrotask(() => { const o = nodes.get(to); if (!o || o.off) return; o.got += text.length; o.emit('message', { kind: 'direct', fromPeerId: id, data: JSON.parse(text) }); });
        return 'ok';
      },
      sendBytes(to, meta, bytes) {
        if (!n.links.has(to)) return false;
        const copy = bytes.slice(), text = JSON.stringify(meta);
        queueMicrotask(() => { const o = nodes.get(to); if (!o || o.off) return; o.got += copy.length + text.length; o.emit('message', { kind: 'direct', fromPeerId: id, data: { ...JSON.parse(text), bytes: copy } }); });
        return true;
      },
      down() { n.off = true; for (const to of [...n.links]) { n.links.delete(to); const o = nodes.get(to); o?.links.delete(id); o?.emit('peerDisconnected', id); n.emit('peerDisconnected', to); } },
      up() { n.off = false; },
    };
    nodes.set(id, n);
    return n;
  };
  return { node, nodes };
}
