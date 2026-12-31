/* Cek Perangkat — pembaca spesifikasi browser & perangkat.
 * Semua pembacaan berjalan lokal. Pengiriman hanya terjadi saat pengguna menekan "Kirim laporan".
 */
(() => {
  'use strict';

  const LISTS = ['summary', 'screen', 'device', 'cpu', 'gpu', 'network', 'sensors', 'browser', 'storage'];
  const els = {};
  const state = {
    location: null,
    camera: null,
    microphone: null,
    storage: { local: 0, session: 0, cookies: 0 },
  };
  let cameraStream = null;

  function $(id) { return document.getElementById(id); }

  function safe(fn, fallback = 'tidak tersedia') {
    try {
      const v = fn();
      return v === undefined || v === null || v === '' ? fallback : v;
    } catch (e) {
      return fallback;
    }
  }

  function fmtNum(n) {
    if (typeof n !== 'number' || Number.isNaN(n)) return 'tidak tersedia';
    return n.toLocaleString('id-ID');
  }

  function escapeAttr(s) {
    return (typeof CSS !== 'undefined' && CSS.escape) ? CSS.escape(s) : String(s).replace(/["\\]/g, '\\$&');
  }

  function setRow(listId, key, value, cls) {
    const dl = els[listId];
    if (!dl) return;
    let dt = dl.querySelector(`dt[data-k="${escapeAttr(key)}"]`);
    let dd;
    if (dt) {
      dd = dt.nextElementSibling;
    } else {
      dt = document.createElement('dt');
      dt.textContent = key;
      dt.dataset.k = key;
      dd = document.createElement('dd');
      dl.append(dt, dd);
    }
    dd.textContent = value;
    dd.className = cls || '';
  }

  function buildList(listId, rows) {
    const dl = els[listId];
    dl.textContent = '';
    for (const [k, v, cls] of rows) setRow(listId, k, v, cls);
  }

  // ---------- Deteksi dasar ----------
  function detectBrowser() {
    const ua = navigator.userAgent || '';
    const brands = safe(() => (navigator.userAgentData?.brands || []).map(b => `${b.brand} ${b.version}`).join(', '));
    return {
      userAgent: ua,
      brands: Array.isArray(brands) ? brands.join(', ') : brands,
      platform: navigator.platform || 'tidak tersedia',
      vendor: navigator.vendor || 'tidak tersedia',
      language: navigator.language || 'tidak tersedia',
      languages: (navigator.languages || []).join(', ') || 'tidak tersedia',
      cookieEnabled: !!navigator.cookieEnabled,
      doNotTrack: navigator.doNotTrack || 'tidak diset',
      online: navigator.onLine,
    };
  }

  function collect() {
    const dpr = window.devicePixelRatio || 1;
    const screenData = {
      'Lebar layar': `${screen.width} px`,
      'Tinggi layar': `${screen.height} px`,
      'Area tersedia': `${screen.availWidth} × ${screen.availHeight} px`,
      'Viewport': `${window.innerWidth} × ${window.innerHeight} px`,
      'Device Pixel Ratio': String(dpr),
      'Resolusi fisik': `${Math.round(screen.width * dpr)} × ${Math.round(screen.height * dpr)} px`,
      'Kedalaman warna': `${screen.colorDepth}-bit`,
      'Orientasi': safe(() => (screen.orientation?.type || (window.innerWidth > window.innerHeight ? 'landscape' : 'portrait'))),
      'Max touch points': String(navigator.maxTouchPoints ?? 0),
      'Mode gelap (prefers-color-scheme)': safe(() => matchMedia('(prefers-color-scheme: dark)').matches ? 'ya' : 'tidak'),
      'Mode hemat gerak': safe(() => matchMedia('(prefers-reduced-motion: reduce)').matches ? 'ya' : 'tidak'),
    };

    const nav = navigator;
    const deviceData = {
      'Jenis': /Mobi|Android|iPhone|iPad|iPod/i.test(nav.userAgent || '') ? 'ponsel / tablet' : 'desktop / laptop',
      'Sistem (platform)': nav.platform || 'tidak tersedia',
      'Bahasa': nav.language || 'tidak tersedia',
      'Zona waktu': safe(() => Intl.DateTimeFormat().resolvedOptions().timeZone),
      'Offset waktu': `UTC${-new Date().getTimezoneOffset() / 60 >= 0 ? '+' : ''}${-new Date().getTimezoneOffset() / 60}`,
      'Status jaringan': nav.onLine ? 'online' : 'offline',
      'Touch': (nav.maxTouchPoints || 0) > 0 ? 'ya' : 'tidak',
      'Pointer halus (mouse/trackpad)': safe(() => matchMedia('(pointer: fine)').matches ? 'ya' : 'tidak'),
    };

    const cpuData = {
      'Jumlah core logis': nav.hardwareConcurrency ? fmtNum(nav.hardwareConcurrency) : 'tidak tersedia',
      'RAM perangkat (perkiraan)': nav.deviceMemory ? `${nav.deviceMemory} GB (dibatasi browser, perkiraan)` : 'tidak tersedia',
      'Batasan memori JS (heap)': safe(() => {
        const m = performance.memory || performance.webkitMemory || performance.mozMemory;
        return m ? `${(m.jsHeapSizeLimit / (1024 * 1024)).toFixed(0)} MB` : 'tidak tersedia';
      }),
      'Heap terpakai': safe(() => {
        const m = performance.memory;
        return m ? `${(m.usedJSHeapSize / (1024 * 1024)).toFixed(1)} MB` : 'tidak tersedia';
      }),
    };

    // GPU via WebGL
    let gpuVendor = 'tidak tersedia', gpuRenderer = 'tidak tersedia';
    try {
      const canvas = document.createElement('canvas');
      const gl = canvas.getContext('webgl2') || canvas.getContext('webgl') || canvas.getContext('experimental-webgl');
      if (gl) {
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        if (ext) {
          gpuVendor = gl.getParameter(ext.UNMASKED_VENDOR_WEBGL) || gpuVendor;
          gpuRenderer = gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || gpuRenderer;
        } else {
          gpuVendor = gl.getParameter(gl.VENDOR) || gpuVendor;
          gpuRenderer = gl.getParameter(gl.RENDERER) || gpuRenderer;
        }
      }
    } catch (e) { /* noop */ }

    const gpuData = {
      'GPU vendor': gpuVendor,
      'GPU renderer': gpuRenderer,
      'WebGL 2': safe(() => !!document.createElement('canvas').getContext('webgl2') ? 'didukung' : 'tidak didukung'),
      'WebGPU': safe(() => ('gpu' in navigator) ? 'didukung' : 'tidak didukung'),
      'Kamera (getUserMedia)': safe(() => ('mediaDevices' in navigator && 'getUserMedia' in navigator.mediaDevices) ? 'didukung' : 'tidak didukung'),
      'Berbagi layar': safe(() => ('mediaDevices' in navigator && 'getDisplayMedia' in navigator.mediaDevices) ? 'didukung' : 'tidak didukung'),
    };

    const conn = nav.connection || nav.mozConnection || nav.webkitConnection;
    const networkData = {
      'Tipe koneksi': conn?.effectiveType || 'tidak tersedia',
      'Kecepatan turun (estimasi)': conn?.downlink != null ? `${conn.downlink} Mbps` : 'tidak tersedia',
      'RTT (estimasi)': conn?.rtt != null ? `${conn.rtt} ms` : 'tidak tersedia',
      'Hemat data': conn?.saveData == null ? 'tidak tersedia' : (conn.saveData ? 'ya' : 'tidak'),
      'Online': nav.onLine ? 'ya' : 'tidak',
      'Koneksi API tersedia': conn ? 'ya' : 'tidak',
    };

    const sensorsData = {
      'Lokasi': state.location ? state.location.label : 'belum diminta',
      'Lokasi — izin': state.location ? state.location.permission : 'belum diminta',
      'Kamera': state.camera ? state.camera.label : 'belum diminta',
      'Kamera — izin': state.camera ? state.camera.permission : 'belum diminta',
      'Mikrofon': state.microphone ? state.microphone.label : 'belum diminta',
      'Mikrofon — izin': state.microphone ? state.microphone.permission : 'belum diminta',
      'Akelerometer': safe(() => ('DeviceMotionEvent' in window) ? 'didukung' : 'tidak didukung'),
      'Baterai': safe(() => ('getBattery' in navigator) ? 'didukung' : 'tidak didukung'),
      'Berbagi (Web Share)': safe(() => (navigator.share ? 'didukung' : 'tidak didukung')),
      'Clipboard': safe(() => (navigator.clipboard ? 'didukung' : 'tidak didukung')),
    };

    const browserData = {
      'User-Agent': detectBrowser().userAgent,
      'Brand': detectBrowser().brands,
      'Platform': detectBrowser().platform,
      'Vendor': detectBrowser().vendor,
      'Bahasa utama': detectBrowser().language,
      'Semua bahasa': detectBrowser().languages,
      'Cookie aktif': detectBrowser().cookieEnabled ? 'ya' : 'tidak',
      'Do Not Track': detectBrowser().doNotTrack,
      'Referrer': safe(() => document.referrer || '(langsung)'),
      'Judul halaman': document.title,
      'URL saat ini': location.href,
    };

    const storageData = {
      'Item localStorage': String(state.storage.local),
      'Item sessionStorage': String(state.storage.session),
      'Cookie (estimasi panjang)': `${state.storage.cookies} karakter`,
    };

    const summaryRows = [
      ['Perangkat', deviceData['Jenis']],
      ['Layar', `${screen.width} × ${screen.height} px @${dpr}x`],
      ['CPU', cpuData['Jumlah core logis'] + ' core logis'],
      ['RAM (perkiraan)', cpuData['RAM perangkat (perkiraan)']],
      ['GPU', gpuRenderer],
      ['Browser', browserData['Brand'] !== 'tidak tersedia' ? browserData['Brand'] : browserData['User-Agent']],
      ['Bahasa', browserData['Bahasa utama']],
      ['Koneksi', `${networkData['Tipe koneksi']} · ${networkData['Kecepatan turun (estimasi)']} · RTT ${networkData['RTT (estimasi)']}`],
    ];

    const report = {
      generatedAt: new Date().toISOString(),
      summary: Object.fromEntries(summaryRows),
      screen: screenData,
      device: deviceData,
      cpu: cpuData,
      gpu: gpuData,
      network: networkData,
      sensors: sensorsData,
      browser: browserData,
      storage: storageData,
      location: state.location ? state.location.data : null,
      camera: state.camera ? state.camera.data : null,
      microphone: state.microphone ? state.microphone.data : null,
    };

    return { summaryRows, screenData, deviceData, cpuData, gpuData, networkData, sensorsData, browserData, storageData, report };
  }

  function render(reportOnly = false) {
    const c = collect();
    buildList('summary', c.summaryRows);
    buildList('screen', Object.entries(c.screenData));
    buildList('device', Object.entries(c.deviceData));
    buildList('cpu', Object.entries(c.cpuData));
    buildList('gpu', Object.entries(c.gpuData));
    buildList('network', Object.entries(c.networkData));
    buildList('sensors', Object.entries(c.sensorsData));
    buildList('browser', Object.entries(c.browserData));
    buildList('storage', Object.entries(c.storageData));

    // Warnai baris izin
    for (const id of ['list-sensors']) {
      const dl = els[id];
      if (!dl) continue;
      for (const dd of dl.querySelectorAll('dd')) {
        const t = dd.textContent;
        dd.classList.remove('permission-granted', 'permission-denied', 'permission-prompt');
        if (t === 'granted') dd.classList.add('permission-granted');
        else if (t === 'denied') dd.classList.add('permission-denied');
        else if (t === 'prompt' || t === 'belum diminta') dd.classList.add('permission-prompt');
      }
    }

    els.raw.textContent = JSON.stringify(c.report, null, 2);
    window.__lastReport = c.report;
    return c.report;
  }

  function getReport() {
    return collect().report;
  }

  // ---------- Storage ----------
  function countStorage() {
    try { state.storage.local = localStorage.length; } catch (e) { state.storage.local = 0; }
    try { state.storage.session = sessionStorage.length; } catch (e) { state.storage.session = 0; }
    state.storage.cookies = safe(() => document.cookie.length, 0);
  }

  // ---------- Sensor: Lokasi ----------
  async function getLocation() {
    const btn = $('btn-location');
    const dot = $('dot-location');
    dot.className = 'dot warn';
    $('detect-hint').textContent = 'Meminta izin lokasi…';
    if (!('geolocation' in navigator)) {
      state.location = { label: 'tidak didukung', permission: 'tidak didukung', data: null };
      dot.className = 'dot bad';
      render();
      return;
    }
    try {
      if (navigator.permissions) {
        const perm = await navigator.permissions.query({ name: 'geolocation' });
        state.location = { label: 'meminta izin…', permission: perm.state, data: null };
      }
    } catch (e) { /* abaikan */ }

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const c = pos.coords;
        state.location = {
          label: `${c.latitude.toFixed(6)}, ${c.longitude.toFixed(6)} (±${Math.round(c.accuracy)} m)`,
          permission: 'granted',
          data: {
            latitude: c.latitude,
            longitude: c.longitude,
            accuracy: c.accuracy,
            altitude: c.altitude,
            altitudeAccuracy: c.altitudeAccuracy,
            heading: c.heading,
            speed: c.speed,
            timestamp: pos.timestamp,
          },
        };
        dot.className = 'dot ok';
        $('detect-hint').textContent = 'Lokasi diperoleh. Koordinat ditampilkan di kartu "Sensors & izin" dan JSON.';
        render();
      },
      (err) => {
        const msg = err.code === 1 ? 'denied' : err.code === 2 ? 'tidak tersedia' : 'timeout';
        state.location = { label: err.message || msg, permission: msg, data: null };
        dot.className = 'dot bad';
        $('detect-hint').textContent = `Lokasi gagal: ${err.message || msg}`;
        render();
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
    );
  }

  // ---------- Sensor: Kamera ----------
  async function getCamera() {
    const dot = $('dot-camera');
    dot.className = 'dot warn';
    $('detect-hint').textContent = 'Meminta izin kamera…';
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      state.camera = { label: 'tidak didukung', permission: 'tidak didukung', data: null };
      dot.className = 'dot bad';
      render();
      return;
    }
    stopCamera();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false,
      });
      cameraStream = stream;
      const track = stream.getVideoTracks()[0];
      const settings = track ? track.getSettings() : {};
      const label = track ? (track.label || 'kamera') : 'kamera';
      state.camera = {
        label,
        permission: 'granted',
        data: {
          label,
          width: settings.width ?? null,
          height: settings.height ?? null,
          frameRate: settings.frameRate ?? null,
          facingMode: settings.facingMode ?? null,
          deviceIdPresent: !!settings.deviceId,
        },
      };
      const video = $('camera-preview');
      video.srcObject = stream;
      $('camera-preview-wrap').hidden = false;
      dot.className = 'dot ok';
      $('detect-hint').textContent = 'Kamera aktif. Pratinjau tampil di bawah — tidak ada gambar yang dikirim.';
      render();
    } catch (err) {
      const denied = err && (err.name === 'NotAllowedError' || err.name === 'SecurityError');
      state.camera = {
        label: err?.message || err?.name || 'gagal',
        permission: denied ? 'denied' : 'error',
        data: null,
      };
      dot.className = 'dot bad';
      $('detect-hint').textContent = `Kamera gagal: ${err?.name || 'Error'} — ${err?.message || ''}`;
      render();
    }
  }

  function stopCamera() {
    if (cameraStream) {
      for (const t of cameraStream.getTracks()) t.stop();
      cameraStream = null;
    }
    const video = $('camera-preview');
    if (video) video.srcObject = null;
    const wrap = $('camera-preview-wrap');
    if (wrap) wrap.hidden = true;
  }

  function snapPhoto() {
    const video = $('camera-preview');
    if (!cameraStream || !video.videoWidth) return;
    const canvas = $('snap-canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const img = $('snap-result');
    img.src = canvas.toDataURL('image/jpeg', 0.9);
    img.hidden = false;
  }

  // ---------- Sensor: Mikrofon ----------
  async function getMicrophone() {
    const dot = $('dot-mic');
    dot.className = 'dot warn';
    $('detect-hint').textContent = 'Meminta izin mikrofon…';
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      state.microphone = { label: 'tidak didukung', permission: 'tidak didukung', data: null };
      dot.className = 'dot bad';
      render();
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const track = stream.getAudioTracks()[0];
      const label = track ? (track.label || 'mikrofon') : 'mikrofon';
      const settings = track ? track.getSettings() : {};
      state.microphone = {
        label,
        permission: 'granted',
        data: { label, sampleRate: settings.sampleRate ?? null, channels: settings.channelCount ?? null },
      };
      for (const t of stream.getTracks()) t.stop();
      dot.className = 'dot ok';
      $('detect-hint').textContent = 'Mikrofon dapat diakses (stream langsung dihentikan, tidak ada rekaman).';
      render();
    } catch (err) {
      const denied = err && (err.name === 'NotAllowedError' || err.name === 'SecurityError');
      state.microphone = {
        label: err?.message || err?.name || 'gagal',
        permission: denied ? 'denied' : 'error',
        data: null,
      };
      dot.className = 'dot bad';
      $('detect-hint').textContent = `Mikrofon gagal: ${err?.name || 'Error'} — ${err?.message || ''}`;
      render();
    }
  }

  // ---------- Ekspor ----------
  async function copyReport() {
    const text = JSON.stringify(getReport(), null, 2);
    try {
      await navigator.clipboard.writeText(text);
      $('detect-hint').textContent = 'Laporan JSON disalin ke clipboard.';
    } catch (e) {
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
      $('detect-hint').textContent = 'Laporan JSON disalin ke clipboard.';
    }
  }

  function downloadJson() {
    const text = JSON.stringify(getReport(), null, 2);
    const blob = new Blob([text], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `cek-perangkat-${new Date().toISOString().replace(/[:.]/g, '-')}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(a.href);
    $('detect-hint').textContent = 'File JSON diunduh.';
  }

  async function sendReport() {
    const status = $('send-status');
    status.hidden = false;
    status.textContent = 'Mengirim laporan…';
    const payload = getReport();
    try {
      // 1) simpan ke Netlify Blobs
      const res = await fetch('/api/report', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
      let msg = `Tersimpan. ID laporan: ${data.id || '-'}`;
      // 2) kirim ke email admin (opsional, tergantung RESEND_API_KEY)
      try {
        const mail = await fetch('/api/send-report', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ...payload, pageUrl: location.href }),
        });
        const mailData = await mail.json().catch(() => ({}));
        if (mail.ok) msg += ` · Terkirim ke email admin.`;
        else msg += ` · Email admin gagal: ${mailData.error || `HTTP ${mail.status}`}`;
      } catch (e) {
        msg += ` · Email admin gagal: ${e.message}`;
      }
      status.textContent = msg;
    } catch (err) {
      status.textContent = `Gagal mengirim: ${err.message || err}`;
    }
  }

  // ---------- Init ----------
  function init() {
    for (const id of LISTS) els[id] = $(`list-${id}`);
    els.raw = $('raw-json');
    countStorage();
    render();

    $('btn-location').addEventListener('click', getLocation);
    $('btn-camera').addEventListener('click', getCamera);
    $('btn-mic').addEventListener('click', getMicrophone);
    $('btn-copy').addEventListener('click', copyReport);
    $('btn-json').addEventListener('click', downloadJson);
    $('btn-send').addEventListener('click', sendReport);
    $('btn-snap').addEventListener('click', snapPhoto);
    $('btn-stop').addEventListener('click', () => {
      stopCamera();
      $('detect-hint').textContent = 'Kamera dimatikan.';
    });
    $('btn-clear').addEventListener('click', () => {
      try { localStorage.clear(); } catch (e) {}
      try { sessionStorage.clear(); } catch (e) {}
      countStorage();
      render();
      $('detect-hint').textContent = 'Data localStorage dan sessionStorage dihapus.';
    });

    window.addEventListener('resize', () => render());
    window.addEventListener('orientationchange', () => render());

    // URL hash tambahan untuk tab yang sedang dibuka (dokumentasi)
    document.documentElement.dataset.ready = '1';
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
