import test from 'node:test';
import assert from 'node:assert/strict';
import { onRequestPost } from '../functions/api/e.js';
import { channelFromUrl } from '../site/js/analytics.js';

const post = (body, env) => onRequestPost({ request: new Request('https://x/api/e', { method: 'POST', body }), env });
const sink = () => { const pts = []; return { pts, EVENTS: { writeDataPoint: d => pts.push(d) } }; };

test('a valid event stores only event, channel, version and phone or computer', async () => {
  const env = sink();
  const r = await post(JSON.stringify({ e: 'visit', c: 'db1', v: '2026-11', d: 'phone', assets: 500000 }), env);
  assert.equal(r.status, 204);
  assert.deepEqual(env.pts, [{ blobs: ['visit', 'db1', '2026-11', 'phone'], indexes: ['visit'] }]);
});

test('a device other than phone or computer is stored as blank', async () => {
  const env = sink();
  await post(JSON.stringify({ e: 'visit', d: 'computer' }), env);
  await post(JSON.stringify({ e: 'visit', d: 'iPhone 15 Pro' }), env);
  await post(JSON.stringify({ e: 'visit' }), env);
  assert.deepEqual(env.pts.map(p => p.blobs[3]), ['computer', '', '']);
});

test('finishing the six questions is not an event: the page promises no time or device with the answers', async () => {
  const env = sink();
  assert.equal((await post(JSON.stringify({ e: 'views_done', c: 'db1', v: '2026-11', d: 'phone' }), env)).status, 400);
  assert.equal(env.pts.length, 0);
});

test('unknown events and bad bodies are rejected without writing', async () => {
  const env = sink();
  assert.equal((await post(JSON.stringify({ e: 'evil' }), env)).status, 400);
  assert.equal((await post('not json', env)).status, 400);
  assert.equal((await post('null', env)).status, 400);
  assert.equal(env.pts.length, 0);
});

test('a malformed channel is stored as direct', async () => {
  const env = sink();
  await post(JSON.stringify({ e: 'visit', c: '<script>', v: '2026-11' }), env);
  assert.equal(env.pts[0].blobs[1], 'direct');
});

test('a malformed version is not stored verbatim', async () => {
  const env = sink();
  await post(JSON.stringify({ e: 'visit', c: 'db1', v: 'x'.repeat(5000) }), env);
  assert.equal(env.pts[0].blobs[2], '');
});

test('a missing analytics binding does not break the request', async () => {
  assert.equal((await post(JSON.stringify({ e: 'visit' }), {})).status, 204);
});

test('channel comes from the ch parameter and is sanitised', () => {
  assert.equal(channelFromUrl('https://x/?ch=db1'), 'db1');
  assert.equal(channelFromUrl('https://x/'), 'direct');
  assert.equal(channelFromUrl('https://x/?ch=%3Cscript%3E'), 'direct');
});

test('drawing a life is a countable event', async () => {
  const { EVENTS } = await import('../functions/api/e.js');
  assert.ok(EVENTS.has('life_draw'));
});

test('copying is no longer a countable event', async () => {
  const { EVENTS } = await import('../functions/api/e.js');
  assert.ok(!EVENTS.has('copy_text'));
});

test('opening a link with numbers is a countable event, to tell whether a site dropped them', async () => {
  const { EVENTS } = await import('../functions/api/e.js');
  assert.ok(EVENTS.has('link_open'));
});

test('the funnel steps after the first change are countable events', async () => {
  const { EVENTS } = await import('../functions/api/e.js');
  for (const name of ['fill_core', 'calc_example', 'result_seen', 'zone_faster', 'zone_risk', 'zone_example', 'card_example', 'card_save', 'return_visit']) assert.ok(EVENTS.has(name), name);
});
