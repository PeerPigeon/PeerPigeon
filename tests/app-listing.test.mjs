// spec/storage.md §13: the directory of apps. A node lists its app only when the app asks.
import assert from 'node:assert/strict';
import test from 'node:test';
import { APPS_ROOM, PeerPigeonNode, appListing } from '../dist/index.js';

const site = { protocol: 'https:', host: 'app.example.com', hostname: 'app.example.com', origin: 'https://app.example.com' };
const page = (where = site, more = {}) => ({ where, title: 'My app', storage: true, ...more });
const at = Date.UTC(2026, 11, 11, 23, 30);

test('§13.1 an app that did not ask is not listed: no option, or false', () => {
  assert.equal(appListing(undefined, page(), 'mynet', at), null);
  assert.equal(appListing(false, page(), 'mynet', at), null);
});

test('§13.1 a node made without listApp holds no ask to list, with storage on or off', async () => {
  const nodes = [new PeerPigeonNode({ networkId: 'mynet' }), new PeerPigeonNode({ networkId: 'mynet', storage: {} }), new PeerPigeonNode({ networkId: 'mynet', storage: {}, listApp: { name: 'Mine' } })];
  try {
    assert.equal(nodes[0].listAppOption, false);
    assert.equal(nodes[1].listAppOption, false);
    assert.deepEqual(nodes[2].listAppOption, { name: 'Mine' });
  } finally {
    // Never started: destroy lets go of what the constructor set up, so the test ends.
    for (const node of nodes) await node.destroy().catch(() => {});
  }
});

test('§13.1 an app that asked is listed, by true or by a name', () => {
  assert.equal(appListing(true, page(), 'mynet', at)?.value.name, 'My app');
  assert.equal(appListing({ name: 'Named' }, page(), 'mynet', at)?.value.name, 'Named');
  assert.equal(appListing({}, page(), 'mynet', at)?.value.name, 'My app');
});

test('§13.2 asked, but not on a public https page with storage on: not listed', () => {
  const on = (host, protocol = 'https:') => ({ protocol, host, hostname: host.replace(/:\d+$/, ''), origin: `${protocol}//${host}` });
  assert.equal(appListing(true, page(site, { storage: false }), 'mynet', at), null);
  assert.equal(appListing(true, page(null), 'mynet', at), null);
  assert.equal(appListing(true, page(on('app.example.com', 'http:')), 'mynet', at), null);
  for (const host of ['localhost', 'localhost:5173', 'my.localhost', 'site.test', 'printer.local', 'box.internal', '127.0.0.1', '10.0.0.5', '192.168.1.20:8443', '172.16.4.4', '172.31.0.1', '0.0.0.0']) {
    assert.equal(appListing(true, page(on(host)), 'mynet', at), null, host);
  }
  assert.equal(appListing(true, page({ protocol: 'https:', host: '[::1]:8443', hostname: '[::1]', origin: 'https://[::1]:8443' }), 'mynet', at), null);
  assert.equal(appListing(true, page(), '', at), null);
  // A public address just outside the private ranges is listed.
  assert.ok(appListing(true, page(on('172.32.0.1')), 'mynet', at));
});

test('§13.3 the listing: its key, its value, the name cut to 80, and never a room', () => {
  const listing = appListing({ name: '  Chess  ' }, page({ ...site, host: 'app.example.com:8443', origin: 'https://app.example.com:8443' }), 'mynet', at);
  assert.equal(APPS_ROOM, 'pigeon-apps');
  assert.deepEqual(listing, { key: 'app/mynet/app.example.com:8443/2026-12', value: { v: 1, network: 'mynet', url: 'https://app.example.com:8443', name: 'Chess', at } });
  assert.deepEqual(Object.keys(listing.value).sort(), ['at', 'name', 'network', 'url', 'v']);
  assert.equal(appListing({ name: 'x'.repeat(200) }, page(), 'mynet', at).value.name.length, 80);
  // No name given and no title: the network.
  assert.equal(appListing(true, page(site, { title: undefined }), 'mynet', at).value.name, 'mynet');
  // The month is UTC: 23:30 UTC on the 31st is still December.
  assert.equal(appListing(true, page(), 'mynet', Date.UTC(2026, 11, 31, 23, 30)).key, 'app/mynet/app.example.com/2026-12');
});
