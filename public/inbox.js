/* Quick Transfer — Inbox (cloud) client.
   Files are encrypted on this device with AES-GCM before they leave it.
   The "inbox key" lives only on your devices (localStorage), never in the repo. */
(() => {
  'use strict';

  const CHUNK = 8 * 1024 * 1024;     // plaintext bytes per part
  const OVERHEAD = 12 + 16;           // IV + GCM tag per part
  const PARALLEL = 6;
  const CFG_KEY = 'qt-inbox';

  const enc = new TextEncoder();
  const dec = new TextDecoder();

  // ---------- base64url ----------
  const b64u = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const unb64u = (s) => {
    s = s.replace(/-/g, '+').replace(/_/g, '/');
    while (s.length % 4) s += '=';
    return Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  };
  function b64(bytes) { // for larger buffers (meta)
    let s = '';
    for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return btoa(s);
  }
  const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');

  // ---------- config ----------
  function load() {
    try { return JSON.parse(localStorage.getItem(CFG_KEY)) || {}; } catch { return {}; }
  }
  function save(cfg) {
    try { localStorage.setItem(CFG_KEY, JSON.stringify(cfg)); } catch {}
  }

  let cfg = load();
  let keys = null; // { auth, aes }

  const supported = () => !!(window.isSecureContext && crypto.subtle);

  function newKey() {
    return b64u(crypto.getRandomValues(new Uint8Array(32)));
  }

  async function derive(keyStr) {
    const raw = unb64u(keyStr);
    if (raw.length !== 32) throw new Error('That inbox key doesn’t look right.');
    const tag = enc.encode('qt-auth:');
    const both = new Uint8Array(tag.length + raw.length);
    both.set(tag); both.set(raw, tag.length);
    const auth = hex(await crypto.subtle.digest('SHA-256', both));
    const base = await crypto.subtle.importKey('raw', raw, 'HKDF', false, ['deriveKey']);
    const aes = await crypto.subtle.deriveKey(
      { name: 'HKDF', hash: 'SHA-256', salt: enc.encode('quick-transfer'), info: enc.encode('enc') },
      base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'],
    );
    return { auth, aes };
  }

  async function ensureKeys() {
    if (!cfg.key) throw new Error('Inbox isn’t set up on this device yet.');
    if (!keys) keys = await derive(cfg.key);
    return keys;
  }

  const ready = () => !!(cfg.url && cfg.key && cfg.linked);

  function normUrl(u) {
    u = String(u || '').trim();
    if (!u) return '';
    if (!/^https?:\/\//i.test(u)) u = 'https://' + u;
    return u.replace(/\/+$/, '');
  }

  // ---------- crypto helpers ----------
  const aadFor = (i) => { const a = new Uint8Array(4); new DataView(a.buffer).setUint32(0, i); return a; };

  async function seal(bytes, aad) {
    const { aes } = await ensureKeys();
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: aad }, aes, bytes));
    const out = new Uint8Array(12 + ct.length);
    out.set(iv); out.set(ct, 12);
    return out;
  }
  async function open(bytes, aad) {
    const { aes } = await ensureKeys();
    const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes.subarray(0, 12), additionalData: aad }, aes, bytes.subarray(12));
    return new Uint8Array(pt);
  }

  async function sealMeta(obj) { return b64(await seal(enc.encode(JSON.stringify(obj)), enc.encode('meta'))); }
  async function openMeta(item) {
    if (item.enc === '1') return JSON.parse(dec.decode(await open(unb64(item.meta), enc.encode('meta'))));
    return JSON.parse(item.meta || '{}');
  }

  // ---------- API ----------
  async function api(path, { method = 'GET', body, url = cfg.url, auth } = {}) {
    const a = auth || (await ensureKeys()).auth;
    let res;
    try {
      res = await fetch(url + path, {
        method,
        headers: { Authorization: `Bearer ${a}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
        body: body ? JSON.stringify(body) : undefined,
        cache: 'no-store',
      });
    } catch {
      throw new Error('Can’t reach your Worker. Check the URL and your internet.');
    }
    let data = {};
    try { data = await res.json(); } catch {}
    if (!res.ok) throw new Error(data.error || `Worker error (${res.status})`);
    return data;
  }

  // Test + save connection
  async function link(url, key) {
    url = normUrl(url);
    const k = await derive(key);
    const info = await api('/ping', { url, auth: k.auth });
    cfg = { ...cfg, url, key, linked: true };
    keys = k;
    save(cfg);
    return info;
  }

  function unlink() {
    cfg = {};
    keys = null;
    save(cfg);
  }

  // Start of setup: make a key once and keep it until linked
  async function pendingSetup() {
    if (!cfg.key) { cfg.key = newKey(); save(cfg); }
    keys = null;
    return { key: cfg.key, auth: (await ensureKeys()).auth };
  }

  // Link URL for other devices: config lives after "#" so it never reaches any server
  function shareLink(base) {
    const payload = b64u(enc.encode(JSON.stringify({ u: cfg.url, k: cfg.key })));
    return `${base}#join=${payload}`;
  }

  function readJoin(hash) {
    const m = /join=([\w-]+)/.exec(hash || '');
    if (!m) return null;
    try {
      const o = JSON.parse(dec.decode(unb64u(m[1])));
      return o.u && o.k ? { url: o.u, key: o.k } : null;
    } catch { return null; }
  }

  async function sync(me) {
    return api('/sync', { method: 'POST', body: me });
  }

  // ---------- upload ----------
  function putPart(url, auth, body, onProgress, signal) {
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('PUT', url);
      xhr.setRequestHeader('Authorization', `Bearer ${auth}`);
      xhr.upload.onprogress = (e) => onProgress(e.loaded);
      xhr.onload = () => {
        if (xhr.status === 200) { try { resolve(JSON.parse(xhr.responseText)); } catch { reject(new Error('Bad reply')); } }
        else { let m = `Upload failed (${xhr.status})`; try { m = JSON.parse(xhr.responseText).error || m; } catch {} reject(new Error(m)); }
      };
      xhr.onerror = () => reject(new Error('Connection lost'));
      xhr.onabort = () => reject(new DOMException('Cancelled', 'AbortError'));
      if (signal) {
        if (signal.aborted) return xhr.abort();
        signal.addEventListener('abort', () => xhr.abort(), { once: true });
      }
      xhr.send(body);
    });
  }

  /** Encrypt + upload a file. onProgress(sentBytes, totalStoredBytes). Returns item id. */
  async function upload(file, { to, from, fromName, kind = 'file', onProgress, signal }) {
    const { auth } = await ensureKeys();
    const n = Math.max(1, Math.ceil(file.size / CHUNK));
    const stored = file.size + n * OVERHEAD;
    const meta = await sealMeta({ name: file.name, type: file.type || 'application/octet-stream', fromName, kind });
    const { id, uploadId } = await api('/upload/start', { method: 'POST', body: { to, from, enc: true, meta, size: file.size, stored } });

    const sent = new Array(n).fill(0);
    const report = () => onProgress && onProgress(sent.reduce((a, b) => a + b, 0), stored);
    const parts = new Array(n);
    let next = 0;

    async function worker() {
      while (next < n) {
        const i = next++;
        const plain = new Uint8Array(await file.slice(i * CHUNK, Math.min(file.size, (i + 1) * CHUNK)).arrayBuffer());
        const sealed = await seal(plain, aadFor(i));
        let tries = 0;
        for (;;) {
          try {
            const p = await putPart(
              `${cfg.url}/upload/part?id=${encodeURIComponent(id)}&uploadId=${encodeURIComponent(uploadId)}&n=${i + 1}`,
              auth, sealed, (b) => { sent[i] = b; report(); }, signal,
            );
            parts[i] = { partNumber: p.partNumber, etag: p.etag };
            sent[i] = sealed.length; report();
            break;
          } catch (e) {
            if (e.name === 'AbortError' || ++tries >= 3) throw e;
            sent[i] = 0; report();
            await new Promise((r) => setTimeout(r, 800 * tries));
          }
        }
      }
    }

    try {
      await Promise.all(Array.from({ length: Math.min(PARALLEL, n) }, worker));
      await api('/upload/complete', { method: 'POST', body: { id, uploadId, parts } });
      return id;
    } catch (e) {
      api('/upload/abort', { method: 'POST', body: { id, uploadId } }).catch(() => {});
      throw e;
    }
  }

  // ---------- download ----------
  /** Download + decrypt. onProgress(receivedStoredBytes, totalStoredBytes). Returns Uint8Array[] chunks. */
  async function download(item, { onProgress, signal } = {}) {
    const { auth } = await ensureKeys();
    let res;
    try {
      res = await fetch(`${cfg.url}/item/${encodeURIComponent(item.id)}`, { headers: { Authorization: `Bearer ${auth}` }, signal, cache: 'no-store' });
    } catch (e) {
      if (e.name === 'AbortError') throw e;
      throw new Error('Connection lost');
    }
    if (!res.ok) { let m = 'Download failed'; try { m = (await res.json()).error || m; } catch {} throw new Error(m); }
    const total = Number(res.headers.get('Content-Length')) || Number(item.stored) || 0;
    const reader = res.body.getReader();
    const out = [];
    let got = 0;

    if (item.enc !== '1') {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        out.push(value); got += value.length; onProgress && onProgress(got, total);
      }
      return out;
    }

    // Collect incoming pieces; whenever a whole sealed part is available, decrypt it.
    const SEALED = CHUNK + OVERHEAD;
    let pieces = [], have = 0, idx = 0;
    const take = async (n) => {
      const part = new Uint8Array(n);
      let off = 0;
      while (off < n) {
        const p = pieces[0];
        const need = n - off;
        if (p.length <= need) { part.set(p, off); off += p.length; pieces.shift(); }
        else { part.set(p.subarray(0, need), off); pieces[0] = p.subarray(need); off += need; }
      }
      have -= n;
      out.push(await open(part, aadFor(idx++)));
    };
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      got += value.length;
      pieces.push(value); have += value.length;
      while (have >= SEALED) await take(SEALED);
      onProgress && onProgress(got, total);
    }
    if (have || idx === 0) await take(have);
    return out;
  }

  const accept = (id, byName) => api(`/item/${encodeURIComponent(id)}/accept`, { method: 'POST', body: { byName } });
  const decline = (id, byName) => api(`/item/${encodeURIComponent(id)}/decline`, { method: 'POST', body: { byName } });
  const takeBack = (id) => api(`/item/${encodeURIComponent(id)}/cancel`, { method: 'POST', body: {} });

  async function authToken() { return (await ensureKeys()).auth; }

  window.Inbox = {
    supported, ready, config: () => ({ ...cfg }), link, unlink, pendingSetup, shareLink, readJoin,
    sync, upload, download, accept, decline, takeBack, openMeta, authToken, normUrl, api,
  };
})();
