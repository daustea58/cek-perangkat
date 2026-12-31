// Server lokal tanpa Netlify CLI: meniru static + /api/report + /api/location.
// Jalankan: node scripts/dev-server.mjs   (default port 8888)
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { handleReport, handleLocation } from '../lib/report-store.mjs';
import { sendReportEmail } from '../lib/mailer.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..', 'public');
const port = Number(process.env.PORT || 8888);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

// Store in-memory sederhana untuk dev
const mem = new Map();
let blobSeq = 0;
const store = {
  async set(key, value, opts) { mem.set(key, { value, metadata: opts?.metadata, etag: `dev-${++blobSeq}` }); },
  async get(key) { return mem.has(key) ? mem.get(key).value : null; },
  async list({ prefix = '' } = {}) {
    return {
      blobs: [...mem.entries()]
        .filter(([k]) => k.startsWith(prefix))
        .map(([k, v]) => ({ key: k, etag: v.etag })),
      directories: [],
    };
  },
};

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    if (url.pathname === '/api/report' || url.pathname === '/api/location' || url.pathname === '/api/send-report') {
      const chunks = [];
      for await (const c of req) chunks.push(c);
      const body = Buffer.concat(chunks);
      const request = new Request(url, {
        method: req.method,
        headers: { 'content-type': req.headers['content-type'] || 'application/json' },
        body: req.method === 'GET' || req.method === 'HEAD' ? undefined : body.toString('utf8'),
      });
      let response;
      if (url.pathname === '/api/report') response = await handleReport(request, store);
      else if (url.pathname === '/api/location') response = await handleLocation(request);
      else {
        let parsed;
        try { parsed = JSON.parse(body.toString('utf8')); } catch { parsed = null; }
        const result = await sendReportEmail(parsed, process.env);
        response = new Response(JSON.stringify(result.body), { status: result.status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });
      }
      res.writeHead(response.status, Object.fromEntries(response.headers.entries()));
      res.end(await response.text());
      return;
    }

    let rel = decodeURIComponent(url.pathname);
    if (rel === '/') rel = '/index.html';
    const filePath = path.resolve(root, '.' + rel);
    if (!filePath.startsWith(root)) { res.writeHead(403); res.end('Forbidden'); return; }
    const data = await readFile(filePath);
    res.writeHead(200, { 'Content-Type': MIME[path.extname(filePath)] || 'application/octet-stream' });
    res.end(data);
  } catch (err) {
    if (err && err.code === 'ENOENT') { res.writeHead(404); res.end('Not found'); }
    else { res.writeHead(500); res.end(String(err && err.message || err)); }
  }
});

server.listen(port, () => {
  console.log(`Cek Perangkat dev server: http://localhost:${port}`);
});
