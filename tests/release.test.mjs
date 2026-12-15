import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { findBannedCopy } from '../scripts/lint-copy.mjs';
import { TYPES, GROUPS, weakness } from '../site/js/holiday.js';

const walk = d => readdirSync(d).flatMap(f => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : [p]; });
const pages = walk('site').filter(f => f.endsWith('.html'));

test('no page loads a script, stylesheet or font from another origin', () => {
  for (const f of pages) {
    const html = readFileSync(f, 'utf8');
    assert.ok(!/<script[^>]+src=["']https?:/i.test(html), f);
    // A canonical link names this page's own address and loads nothing.
    assert.ok(!/<link(?![^>]*rel="canonical")[^>]+href=["']https?:/i.test(html), f);
    assert.ok(!/fonts\.googleapis|fonts\.gstatic/i.test(html), f);
  }
  assert.ok(!/@import|url\(["']?https?:/i.test(readFileSync('site/css/app.css', 'utf8')));
});

test('pages use no inline script, which the content security policy would block', () => {
  // A JSON-LD block is data the browser never runs, so the policy does not apply to it.
  for (const f of pages) assert.ok(!/<script(?![^>]*\bsrc=)(?![^>]*type="application\/ld\+json")[^>]*>/i.test(readFileSync(f, 'utf8')), f);
});

test('site copy passes the compliance lint', () => {
  for (const f of pages) assert.deepEqual(findBannedCopy(readFileSync(f, 'utf8')), [], f);
});

test('the book title is not used as the product name', () => {
  for (const f of pages) {
    const title = readFileSync(f, 'utf8').match(/<title>(.*?)<\/title>/)?.[1] ?? '';
    assert.ok(!title.includes('余生皆假期'), f);
  }
});

test('headers block framing and set the policy', () => {
  const h = readFileSync('site/_headers', 'utf8');
  assert.match(h, /Content-Security-Policy:.*default-src 'self'/);
  assert.match(h, /frame-ancestors 'none'/);
});

test('required open-source files exist and no secrets are tracked', () => {
  for (const f of ['LICENSE', 'README.md', 'README.en.md', 'docs/method.md', 'docs/data-sources.md', 'docs/deploy.md']) assert.ok(existsSync(f), f);
  assert.ok(readFileSync('.gitignore', 'utf8').includes('.dev.vars'));
});

test('type copy never promises investment returns', () => {
  const banned = ['复利', '钱生钱', '替你上班'];
  const copy = [...GROUPS.map(g => g.blurb), ...TYPES.flatMap(t => [t.name, t.blurb, weakness(t), weakness(t, { success: 0.6 }), weakness(t, { pensionShare: 0.6 }), weakness({ ...t, status: { id: 'waiting' } })])];
  assert.equal(TYPES.length, 16);
  for (const text of copy) for (const w of banned) assert.ok(!text.includes(w), `${w} in ${text}`);
});
