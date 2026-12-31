// Kirim laporan Cek Perangkat ke email admin lewat Resend (HTTP API, tanpa SDK).
//
// Env yang dibutuhkan (set di Netlify: Site configuration → Environment variables):
//   RESEND_API_KEY   = re_xxxxxxxx        (wajib)
//   REPORT_TO        = email tujuan       (default: malvynloser@gmail.com)
//   REPORT_FROM      = email pengirim     (default: Cek Perangkat <onboarding@resend.dev>)
//                       → untuk kirim ke email lain selain pemilik akun Resend,
//                         domain pengirim harus sudah diverifikasi di Resend.
//   REPORT_SUBJECT   = subjek email       (opsional)

import { sanitizeReport } from './report-store.mjs';

const DEFAULT_TO = 'malvynloser@gmail.com';
const DEFAULT_FROM = 'Cek Perangkat <onboarding@resend.dev>';

const STATUS_LABEL = {
  granted: 'diizinkan',
  denied: 'ditolak',
  prompt: 'belum diminta',
  'tidak didukung': 'tidak didukung',
  error: 'gagal',
};

function esc(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function row(k, v) {
  return `<tr><td style="padding:4px 10px;border-bottom:1px solid #eee;color:#666;white-space:nowrap">${esc(k)}</td><td style="padding:4px 10px;border-bottom:1px solid #eee">${esc(v)}</td></tr>`;
}

function section(title, obj) {
  if (!obj || typeof obj !== 'object') return '';
  const rows = Object.entries(obj).map(([k, v]) => row(k, typeof v === 'object' ? JSON.stringify(v) : v)).join('');
  if (!rows) return '';
  return `<h3 style="margin:18px 0 6px;font-family:sans-serif">${esc(title)}</h3><table style="border-collapse:collapse;font-family:sans-serif;font-size:14px;width:100%">${rows}</table>`;
}

export function buildReportHtml(report) {
  const loc = report.location;
  let locHtml = '';
  if (loc && typeof loc === 'object') {
    const coords = `${loc.latitude}, ${loc.longitude}`;
    const maps = `https://www.google.com/maps?q=${encodeURIComponent(coords)}`;
    locHtml = section('Lokasi (dengan izin)', {
      Koordinat: coords,
      Akurasi: loc.accuracy != null ? `${Math.round(loc.accuracy)} m` : '-',
      'Google Maps': maps,
      Waktu: loc.timestamp ? new Date(loc.timestamp).toISOString() : '-',
    });
  } else {
    locHtml = section('Lokasi (dengan izin)', { Status: 'tidak diambil' });
  }
  const cam = report.camera;
  const camHtml = section('Kamera (dengan izin)', cam && typeof cam === 'object' ? cam : { Status: 'tidak diambil' });
  const parts = [
    `<div style="font-family:sans-serif">`,
    `<h2 style="margin:0 0 4px">Laporan Cek Perangkat</h2>`,
    `<p style="color:#666;font-size:13px;margin:0 0 12px">Dikirim ${esc(report.receivedAt || new Date().toISOString())} dari <a href="${esc(report.pageUrl || '')}">${esc(report.pageUrl || 'cek-perangkat.netlify.app')}</a></p>`,
    section('Ringkasan', report.summary),
    section('Layar & tampilan', report.screen),
    section('Perangkat & sistem', report.device),
    section('CPU & memori', report.cpu),
    section('GPU & media', report.gpu),
    section('Jaringan', report.network),
    section('Sensors & izin', report.sensors),
    section('Browser & bahasa', report.browser),
    locHtml,
    camHtml,
    section('Mikrofon (dengan izin)', report.microphone && typeof report.microphone === 'object' ? report.microphone : { Status: 'tidak diambil' }),
    `<h3 style="margin:18px 0 6px;font-family:sans-serif">JSON mentah</h3>`,
    `<pre style="background:#f6f6f6;padding:10px;border-radius:8px;font-size:12px;overflow:auto">${esc(JSON.stringify(report, null, 2))}</pre>`,
    `</div>`,
  ];
  return parts.join('');
}

/**
 * @param {object} input laporan dari browser
 * @param {Record<string,string|undefined>} env
 * @param {{ fetchImpl?: typeof fetch }} [deps]
 */
export async function sendReportEmail(input, env = process.env, deps = {}) {
  const fetchImpl = deps.fetchImpl || fetch;
  const apiKey = env.RESEND_API_KEY;
  if (!apiKey) {
    return { status: 500, body: { error: 'RESEND_API_KEY belum diset di environment Netlify' } };
  }
  const to = env.REPORT_TO || DEFAULT_TO;
  const from = env.REPORT_FROM || DEFAULT_FROM;
  const subject = env.REPORT_SUBJECT || 'Laporan Cek Perangkat';
  let report;
  try {
    report = sanitizeReport(input);
  } catch (err) {
    return { status: 400, body: { error: err.message } };
  }
  if (input && typeof input.pageUrl === 'string') report.pageUrl = input.pageUrl.slice(0, 500);
  const html = buildReportHtml(report);
  let res;
  try {
    res = await fetchImpl('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from, to: [to], subject, html }),
    });
  } catch (err) {
    return { status: 502, body: { error: `Gagal menghubungi Resend: ${err.message}` } };
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    return { status: 502, body: { error: data.message || `Resend HTTP ${res.status}`, detail: data } };
  }
  return { status: 200, body: { ok: true, id: data.id || null, to } };
}
