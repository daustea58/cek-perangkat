// Logika penyimpanan laporan bersama untuk Netlify Functions.
// Dipisah agar bisa diuji tanpa runtime Netlify.

const MAX_BODY_BYTES = 200 * 1024; // 200 KB per laporan
const ALLOWED_FIELDS = ['summary', 'screen', 'device', 'cpu', 'gpu', 'network', 'sensors', 'browser', 'storage', 'location', 'camera', 'microphone', 'pageUrl'];

export function makeId() {
  const now = new Date();
  const stamp = now.toISOString().replace(/[-:T]/g, '').slice(0, 14);
  const rand = Math.random().toString(36).slice(2, 8);
  return `${stamp}-${rand}`;
}

export function sanitizeReport(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new Error('Laporan harus berupa objek JSON');
  }
  const out = { receivedAt: new Date().toISOString() };
  for (const key of ALLOWED_FIELDS) {
    if (input[key] !== undefined) out[key] = input[key];
  }
  const text = JSON.stringify(out);
  if (text.length > MAX_BODY_BYTES) {
    throw new Error('Laporan terlalu besar');
  }
  return out;
}

export function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}

/**
 * @param {Request} request
 * @param {{ set: (key: string, value: string, opts?: object) => Promise<any>, list?: (opts?: object) => Promise<any>, get: (key: string) => Promise<string|null> }} store
 */
export async function handleReport(request, store) {
  if (request.method === 'POST') {
    let body;
    try {
      const raw = await request.text();
      if (raw.length > MAX_BODY_BYTES) throw new Error('Laporan terlalu besar');
      body = JSON.parse(raw);
    } catch (err) {
      return jsonResponse({ error: `JSON tidak valid: ${err.message}` }, 400);
    }
    let report;
    try {
      report = sanitizeReport(body);
    } catch (err) {
      return jsonResponse({ error: err.message }, 400);
    }
    const id = makeId();
    await store.set(`reports/${id}.json`, JSON.stringify(report), { metadata: { id, receivedAt: report.receivedAt } });
    return jsonResponse({ ok: true, id }, 201);
  }

  if (request.method === 'GET') {
    const url = new URL(request.url);
    const id = url.searchParams.get('id');
    if (id) {
      if (!/^[a-zA-Z0-9-_]+$/.test(id)) return jsonResponse({ error: 'ID tidak valid' }, 400);
      const value = await store.get(`reports/${id}.json`);
      if (!value) return jsonResponse({ error: 'Laporan tidak ditemukan' }, 404);
      return jsonResponse(JSON.parse(value));
    }
    const list = [];
    if (typeof store.list === 'function') {
      const res = await store.list({ prefix: 'reports/' });
      for (const b of res.blobs || []) {
        list.push({
          // id diawali timestamp YYYYMMDDHHmmss sehingga bisa diurutkan
          id: b.key.replace(/^reports\//, '').replace(/\.json$/, ''),
          etag: b.etag || null,
        });
      }
      list.sort((a, b) => b.id.localeCompare(a.id));
    }
    return jsonResponse({ count: list.length, reports: list });
  }

  return jsonResponse({ error: 'Method not allowed' }, 405);
}

export async function handleLocation(request) {
  if (request.method !== 'GET') return jsonResponse({ error: 'Method not allowed' }, 405);
  const url = new URL(request.url);
  const lat = Number(url.searchParams.get('lat'));
  const lon = Number(url.searchParams.get('lon'));
  if (!url.searchParams.get('lat') || !url.searchParams.get('lon')) {
    return jsonResponse({ error: 'Parameter lat dan lon wajib' }, 400);
  }
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
    return jsonResponse({ error: 'lat/lon harus angka' }, 400);
  }
  if (lat < -90 || lat > 90 || lon < -180 || lon > 180) {
    return jsonResponse({ error: 'lat/lon di luar jangkauan' }, 400);
  }
  const upstream = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lon)}&accept-language=id`;
  const res = await fetch(upstream, {
    headers: { 'User-Agent': 'cek-perangkat/1.0 (Netlify function)', 'Accept': 'application/json' },
  });
  if (!res.ok) return jsonResponse({ error: `Upstream Nominatim HTTP ${res.status}` }, 502);
  const data = await res.json();
  return jsonResponse({
    display_name: data.display_name || null,
    address: data.address || null,
    lat: data.lat ? Number(data.lat) : lat,
    lon: data.lon ? Number(data.lon) : lon,
  });
}
