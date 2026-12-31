import assert from 'node:assert/strict';
import { handleReport, handleLocation, sanitizeReport, jsonResponse } from '../lib/report-store.mjs';

// Meniru API @netlify/blobs v11: Store.set / get / list (ListResultBlob = { key, etag })
function memStore() {
  const map = new Map();
  let n = 0;
  return {
    map,
    async set(key, value, opts) { map.set(key, { value, metadata: opts?.metadata, etag: `e${++n}` }); },
    async get(key) { return map.has(key) ? map.get(key).value : null; },
    async list({ prefix = '' } = {}) {
      return {
        blobs: [...map.entries()]
          .filter(([k]) => k.startsWith(prefix))
          .map(([k, v]) => ({ key: k, etag: v.etag })),
        directories: [],
      };
    },
  };
}

const tests = [];
const test = (name, fn) => tests.push([name, fn]);

test('POST laporan valid tersimpan dan mengembalikan id', async () => {
  const store = memStore();
  const req = new Request('http://localhost/api/report', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ summary: { Perangkat: 'desktop' }, screen: { 'Lebar layar': '1920 px' }, injection: 'drop me' }),
  });
  const res = await handleReport(req, store);
  assert.equal(res.status, 201);
  const body = await res.json();
  assert.equal(body.ok, true);
  assert.match(body.id, /^\d{14}-[a-z0-9]{6}$/);
  assert.equal(store.map.size, 1);
  const saved = JSON.parse(store.map.get(`reports/${body.id}.json`).value);
  assert.equal(saved.summary.Perangkat, 'desktop');
  assert.equal(saved.injection, undefined, 'field asing harus dibuang');
  assert.ok(saved.receivedAt);
});

test('POST JSON rusak ditolak 400', async () => {
  const res = await handleReport(new Request('http://localhost/api/report', { method: 'POST', body: '{bukan json' }), memStore());
  assert.equal(res.status, 400);
  const body = await res.json();
  assert.match(body.error, /JSON tidak valid/);
});

test('POST body bukan objek ditolak 400', async () => {
  for (const payload of ['[1,2,3]', '"halo"', 'null']) {
    const res = await handleReport(new Request('http://localhost/api/report', { method: 'POST', body: payload }), memStore());
    assert.equal(res.status, 400, payload);
  }
});

test('POST terlalu besar ditolak 400', async () => {
  const big = JSON.stringify({ summary: 'x'.repeat(250 * 1024) });
  const res = await handleReport(new Request('http://localhost/api/report', { method: 'POST', body: big }), memStore());
  assert.equal(res.status, 400);
});

test('GET daftar laporan terurut terbaru (id berawalan timestamp)', async () => {
  const store = memStore();
  const first = await (await handleReport(new Request('http://localhost/api/report', { method: 'POST', body: JSON.stringify({ summary: { a: 1 } }) }), store)).json();
  await new Promise(r => setTimeout(r, 1050));
  const second = await (await handleReport(new Request('http://localhost/api/report', { method: 'POST', body: JSON.stringify({ summary: { a: 2 } }) }), store)).json();
  const res = await handleReport(new Request('http://localhost/api/report'), store);
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.count, 2);
  assert.equal(body.reports[0].id, second.id);
  assert.equal(body.reports[1].id, first.id);
  assert.ok(body.reports[0].etag);
});

test('GET laporan by id, id ngawur ditolak', async () => {
  const store = memStore();
  const post = await handleReport(new Request('http://localhost/api/report', { method: 'POST', body: JSON.stringify({ summary: { ok: true } }) }), store);
  const { id } = await post.json();
  const res = await handleReport(new Request(`http://localhost/api/report?id=${id}`), store);
  assert.equal(res.status, 200);
  assert.equal((await res.json()).summary.ok, true);

  const bad = await handleReport(new Request('http://localhost/api/report?id=../../etc'), store);
  assert.equal(bad.status, 400);

  const missing = await handleReport(new Request('http://localhost/api/report?id=tidak-ada-123'), store);
  assert.equal(missing.status, 404);
});

test('method lain ditolak 405', async () => {
  const res = await handleReport(new Request('http://localhost/api/report', { method: 'DELETE' }), memStore());
  assert.equal(res.status, 405);
});

test('sanitizeReport menolak array dan null', () => {
  assert.throws(() => sanitizeReport([]), /objek JSON/);
  assert.throws(() => sanitizeReport(null), /objek JSON/);
});

test('location menolak parameter kosong / non-angka / di luar jangkauan', async () => {
  assert.equal((await handleLocation(new Request('http://localhost/api/location'))).status, 400);
  assert.equal((await handleLocation(new Request('http://localhost/api/location?lat=abc&lon=10'))).status, 400);
  assert.equal((await handleLocation(new Request('http://localhost/api/location?lat=999&lon=10'))).status, 400);
  assert.equal((await handleLocation(new Request('http://localhost/api/location?lat=1&lon=2', { method: 'POST' }))).status, 405);
});

test('jsonResponse header no-store', () => {
  const res = jsonResponse({ x: 1 }, 201);
  assert.equal(res.status, 201);
  assert.equal(res.headers.get('Cache-Control'), 'no-store');
});

let failed = 0;
for (const [name, fn] of tests) {
  try {
    await fn();
    console.log(`PASS  ${name}`);
  } catch (err) {
    failed++;
    console.error(`FAIL  ${name}\n      ${err.stack || err}`);
  }
}
console.log(`\n${tests.length - failed}/${tests.length} lulus`);
process.exit(failed ? 1 : 0);
