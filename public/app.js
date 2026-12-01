/* Quick Transfer — client (Nearby over Wi‑Fi + Inbox via your own Cloudflare) */
(() => {
  'use strict';

  // ---------- tiny helpers ----------
  const $ = (s, el = document) => el.querySelector(s);
  const h = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; };
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2) + Date.now().toString(36));
  const store = {
    get(k) { try { return localStorage.getItem(k); } catch { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch {} },
    json(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } },
  };

  function fmtBytes(n) {
    if (!isFinite(n) || n < 0) return '—';
    // Decimal units (1 GB = 1,000,000,000 bytes) — same as Cloudflare and iPhone
    if (n < 1000) return `${Math.round(n)} B`;
    const u = ['KB', 'MB', 'GB', 'TB'];
    let i = -1;
    do { n /= 1000; i++; } while (n >= 1000 && i < u.length - 1);
    return `${n < 10 ? n.toFixed(1) : Math.round(n)} ${u[i]}`;
  }
  const fmtSpeed = (bps) => (bps > 0 ? `${fmtBytes(bps)}/s` : '—');
  function fmtTime(sec) {
    if (!isFinite(sec) || sec < 0) return '—';
    if (sec < 1) return '<1s';
    if (sec < 60) return `${Math.round(sec)}s`;
    const m = Math.floor(sec / 60), s = Math.round(sec % 60);
    return m < 60 ? `${m}m ${s}s` : `${Math.floor(m / 60)}h ${m % 60}m`;
  }
  function ago(ms) {
    const s = (Date.now() - ms) / 1000;
    if (s < 60) return 'just now';
    if (s < 3600) return `${Math.floor(s / 60)}m ago`;
    if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
    return `${Math.floor(s / 86400)}d ago`;
  }

  class Meter {
    constructor() { this.samples = []; this.start = 0; }
    add(bytes) {
      const now = performance.now();
      if (!this.start) this.start = now;
      this.samples.push([now, bytes]);
      while (this.samples.length > 2 && now - this.samples[0][0] > 3000) this.samples.shift();
    }
    speed() {
      const s = this.samples;
      if (s.length < 2) return 0;
      const [t0, b0] = s[0], [t1, b1] = s[s.length - 1];
      return t1 > t0 ? ((b1 - b0) / (t1 - t0)) * 1000 : 0;
    }
    elapsed() { return this.start ? (performance.now() - this.start) / 1000 : 0; }
  }

  // ---------- icons ----------
  const I = {
    phone: '<svg class="icon" viewBox="0 0 24 24"><rect x="7" y="2.5" width="10" height="19" rx="2.5"/><path d="M11 18.5h2"/></svg>',
    tablet: '<svg class="icon" viewBox="0 0 24 24"><rect x="4.5" y="2.5" width="15" height="19" rx="2.5"/><path d="M11 18.5h2"/></svg>',
    desktop: '<svg class="icon" viewBox="0 0 24 24"><rect x="3.5" y="4.5" width="17" height="11" rx="1.8"/><path d="M2 19h20"/></svg>',
    file: '<svg viewBox="0 0 24 24"><path d="M14 2.5H7A2.5 2.5 0 0 0 4.5 5v14A2.5 2.5 0 0 0 7 21.5h10a2.5 2.5 0 0 0 2.5-2.5V8z"/><path d="M14 2.5V8h5.5"/></svg>',
    image: '<svg viewBox="0 0 24 24"><rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="8.5" cy="8.5" r="1.8"/><path d="m21 15-5-5L5 21"/></svg>',
    video: '<svg viewBox="0 0 24 24"><rect x="2.5" y="5" width="14" height="14" rx="2.5"/><path d="m16.5 10 5-3v10l-5-3"/></svg>',
    pdf: '<svg viewBox="0 0 24 24"><path d="M14 2.5H7A2.5 2.5 0 0 0 4.5 5v14A2.5 2.5 0 0 0 7 21.5h10a2.5 2.5 0 0 0 2.5-2.5V8z"/><path d="M14 2.5V8h5.5M8 13h8M8 17h5"/></svg>',
    text: '<svg viewBox="0 0 24 24"><path d="M4 6h16M4 12h16M4 18h10"/></svg>',
    audio: '<svg viewBox="0 0 24 24"><path d="M9 18V5l11-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="17" cy="16" r="3"/></svg>',
    up: '<svg viewBox="0 0 24 24"><path d="M12 19V5m0 0-6 6m6-6 6 6"/></svg>',
    down: '<svg viewBox="0 0 24 24"><path d="M12 5v14m0 0-6-6m6 6 6-6"/></svg>',
    x: '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg>',
    open: '<svg viewBox="0 0 24 24"><path d="M14 4h6v6M20 4l-9 9M18 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4"/></svg>',
    save: '<svg viewBox="0 0 24 24"><path d="M12 3v12m0 0-4-4m4 4 4-4M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"/></svg>',
    share: '<svg viewBox="0 0 24 24"><path d="M12 15V3m0 0L8 7m4-4 4 4"/><path d="M8 11H6a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-6a2 2 0 0 0-2-2h-2"/></svg>',
    print: '<svg viewBox="0 0 24 24"><path d="M6 9V3h12v6M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="7"/></svg>',
    copy: '<svg viewBox="0 0 24 24"><rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>',
    check: '<svg viewBox="0 0 24 24"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>',
    photos: '<svg viewBox="0 0 24 24"><rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="8.5" cy="8.5" r="1.8"/><path d="m21 15-5-5L5 21"/></svg>',
    folder: '<svg viewBox="0 0 24 24"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>',
    msg: '<svg viewBox="0 0 24 24"><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20.5l1.4-4.9A8 8 0 1 1 21 12z"/></svg>',
  };
  const devIcon = (type) => I[type] || I.desktop;
  function fileIcon(type = '', name = '', kind) {
    if (kind === 'text') return I.text;
    if (type.startsWith('image/')) return I.image;
    if (type.startsWith('video/')) return I.video;
    if (type.startsWith('audio/')) return I.audio;
    if (type === 'application/pdf' || /\.pdf$/i.test(name)) return I.pdf;
    if (type.startsWith('text/')) return I.text;
    return I.file;
  }

  // Shortcut uploads may arrive without a type — peek at the first bytes
  function sniffType(bytes, fallback) {
    if (fallback && fallback !== 'application/octet-stream') return fallback;
    const b = bytes || new Uint8Array(0);
    const s = (i, str) => [...str].every((c, j) => b[i + j] === c.charCodeAt(0));
    if (b[0] === 0xff && b[1] === 0xd8) return 'image/jpeg';
    if (s(1, 'PNG')) return 'image/png';
    if (s(0, 'GIF8')) return 'image/gif';
    if (s(0, '%PDF')) return 'application/pdf';
    if (s(4, 'ftypheic') || s(4, 'ftypheix') || s(4, 'ftypmif1')) return 'image/heic';
    if (s(4, 'ftypqt')) return 'video/quicktime';
    if (s(4, 'ftyp')) return 'video/mp4';
    if (s(0, 'RIFF') && s(8, 'WEBP')) return 'image/webp';
    return fallback || 'application/octet-stream';
  }
  const EXT = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/gif': 'gif', 'application/pdf': 'pdf', 'image/heic': 'heic', 'video/mp4': 'mp4', 'video/quicktime': 'mov', 'image/webp': 'webp' };

  document.body.appendChild(h(`<svg width="0" height="0" style="position:absolute"><defs>
    <linearGradient id="ringGrad" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#6d7cff"/><stop offset="1" stop-color="#22d3ee"/></linearGradient>
  </defs></svg>`));

  // ---------- identity ----------
  const ua = navigator.userAgent;
  const isIPad = /iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  const myType = isIPad ? 'tablet' : /iPhone|iPod|Android.+Mobile|Mobile/.test(ua) ? 'phone' : /Android/.test(ua) ? 'tablet' : 'desktop';
  const myOS = isIPad ? 'iPad' : /iPhone/.test(ua) ? 'iPhone' : /Android/.test(ua) ? 'Android'
    : /CrOS/.test(ua) ? 'Chromebook' : /Windows/.test(ua) ? 'Windows' : /Mac/.test(ua) ? 'Mac' : /Linux/.test(ua) ? 'Linux' : 'Device';

  const ADJ = ['Swift', 'Bright', 'Calm', 'Clever', 'Cosmic', 'Golden', 'Lucky', 'Mellow', 'Nimble', 'Quiet', 'Rapid', 'Silver', 'Sunny', 'Brave', 'Jolly', 'Zippy'];
  const ANI = ['Falcon', 'Otter', 'Panda', 'Fox', 'Koala', 'Tiger', 'Dolphin', 'Owl', 'Penguin', 'Lynx', 'Hawk', 'Moose', 'Gecko', 'Heron', 'Bison', 'Raven'];
  let myName = store.get('qt-name');
  if (!myName) {
    myName = `${ADJ[Math.floor(Math.random() * ADJ.length)]} ${ANI[Math.floor(Math.random() * ANI.length)]}`;
    store.set('qt-name', myName);
  }
  const lanId = uid(); // Nearby: one per tab
  let inboxId = store.get('qt-inbox-id'); // Inbox: stays the same on this device
  if (!inboxId) { inboxId = uid(); store.set('qt-inbox-id', inboxId); }

  $('#meAvatar').innerHTML = devIcon(myType);
  $('#meName').textContent = myName;

  // ---------- state ----------
  const lan = { available: false, peers: [], urls: [], es: null, online: false };
  const box = { devices: [], online: false, err: '', lastBeat: 0, timer: null, usage: null };
  let mode = 'nearby';
  const peerEls = new Map();
  const activity = new Map();

  const peersNow = () => (mode === 'nearby' ? lan.peers : box.devices);

  // ======================================================================
  // Nearby (local server on the same Wi‑Fi)
  // ======================================================================
  async function detectLan() {
    try {
      const r = await fetch('/api/info', { cache: 'no-store' });
      if (!r.ok) return false;
      const d = await r.json();
      lan.urls = d.urls || [];
      return typeof d.port === 'number';
    } catch { return false; }
  }

  function lanConnect() {
    if (lan.es) lan.es.close();
    const q = new URLSearchParams({ id: lanId, name: myName, type: myType, os: myOS });
    const es = (lan.es = new EventSource(`/api/events?${q}`));
    es.onopen = () => { lan.online = true; updateStatus(); };
    es.onerror = () => { lan.online = false; updateStatus(); };
    es.addEventListener('hello', (e) => { lan.urls = JSON.parse(e.data).urls || lan.urls; });
    es.addEventListener('peers', (e) => {
      lan.peers = JSON.parse(e.data).filter((p) => p.id !== lanId).map((p) => ({ ...p, sub: p.os || '' }));
      if (mode === 'nearby') renderPeers();
    });
    es.addEventListener('incoming', (e) => lanReceive(JSON.parse(e.data)));
    es.addEventListener('accepted', (e) => {
      const it = activity.get(JSON.parse(e.data).id);
      if (it && it.state === 'waiting') { it.meter.add(0); setState(it, 'active'); }
    });
    es.addEventListener('cancelled', (e) => {
      const d = JSON.parse(e.data);
      const it = activity.get(d.id);
      if (it && (it.state === 'waiting' || it.state === 'active')) fail(it, d.reason);
    });
  }

  const lanQueues = new Map();
  function lanSend(peerId, files, kind) {
    const peer = lan.peers.find((p) => p.id === peerId);
    if (!peer) return;
    for (const file of files) {
      const it = newOut(file, kind, peer, 'lan');
      it.cancel = () => fail(it, 'Cancelled');
      const prev = lanQueues.get(peerId) || Promise.resolve();
      const next = prev.then(() => (it.state === 'failed' ? null : lanUpload(it, file)));
      lanQueues.set(peerId, next.catch(() => {}));
    }
  }

  function lanUpload(it, file) {
    return new Promise((resolve) => {
      const q = new URLSearchParams({ from: lanId, to: it.peerId, tid: it.id, name: it.name, size: it.size, type: it.type, kind: it.kind });
      const xhr = new XMLHttpRequest();
      xhr.open('POST', `/api/send?${q}`);
      xhr.upload.onprogress = (e) => {
        if (it.state !== 'active') return;
        it.bytes = e.loaded; it.meter.add(e.loaded); schedulePaint();
      };
      xhr.onload = () => {
        if (xhr.status === 200) { it.bytes = it.size; finish(it); }
        else { let reason = 'Failed'; try { reason = JSON.parse(xhr.responseText).reason || reason; } catch {} fail(it, reason); }
        resolve();
      };
      xhr.onerror = () => { fail(it, it.state === 'active' ? 'Connection lost' : 'Could not send'); resolve(); };
      xhr.onabort = () => { fail(it, 'Cancelled'); resolve(); };
      it.cancel = () => xhr.abort();
      xhr.send(file);
    });
  }

  async function lanReceive(d) {
    const it = {
      id: d.id, via: 'lan', dir: 'in', kind: d.kind, peerId: d.from, peerName: d.fromName,
      name: d.name, size: d.size, type: d.type || 'application/octet-stream',
      bytes: 0, state: 'waiting', meter: new Meter(),
    };
    activity.set(it.id, it);
    addCard(it);
    toast(`Receiving ${d.kind === 'text' ? 'a message' : `“${d.name}”`} from ${d.fromName}`, it);
    const ctrl = new AbortController();
    it.cancel = () => ctrl.abort();
    try {
      const res = await fetch(`/api/recv/${encodeURIComponent(it.id)}`, { signal: ctrl.signal, cache: 'no-store' });
      if (!res.ok) throw new Error('Transfer expired');
      setState(it, 'active');
      it.meter.add(0);
      const reader = res.body.getReader();
      const chunks = [];
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        chunks.push(value); it.bytes += value.length; it.meter.add(it.bytes); schedulePaint();
      }
      if (it.size && it.bytes < it.size) throw new Error('Connection lost');
      it.size = it.bytes;
      await gotFile(it, chunks);
    } catch (err) {
      fail(it, ctrl.signal.aborted ? 'Cancelled' : (err.message && err.message !== 'Failed to fetch' ? err.message : 'Connection lost'));
    }
  }

  // ======================================================================
  // Inbox (your own Cloudflare Worker + R2)
  // ======================================================================
  const SENT_KEY = 'qt-sent';
  function saveSent() {
    const list = [...activity.values()]
      .filter((it) => it.via === 'inbox' && it.dir === 'out' && it.boxId && ['parked', 'done', 'failed'].includes(it.state))
      .slice(0, 40)
      .map((it) => ({ boxId: it.boxId, name: it.name, size: it.size, type: it.type, kind: it.kind, peerId: it.peerId, peerName: it.peerName, state: it.state, reason: it.reason, doneBy: it.doneBy, at: it.at }));
    store.set(SENT_KEY, JSON.stringify(list));
  }

  function restoreSent() {
    for (const s of store.json(SENT_KEY, []).reverse()) {
      const it = { id: uid(), via: 'inbox', dir: 'out', bytes: s.size, meter: new Meter(), ...s };
      activity.set(it.id, it);
      addCard(it);
      if (it.state === 'done') it.el.classList.add('finished');
      if (it.state === 'failed') it.el.classList.add('failed');
      if (it.state === 'parked') { it.el.classList.add('parked'); it.cancel = () => takeBack(it); }
    }
  }

  // Inbox uploads run one at a time, so each one checks for room only after the
  // previous one has finished — the Worker enforces the hard limit either way.
  const WORKER_VERSION = 3;

  // ---------- preferences (stored on this device only) ----------
  const prefs = {
    trust: () => store.json('qt-trust', {}),
    trusted: (id) => prefs.trust()[id] !== false,            // auto-accept is on unless you turn it off
    setTrust(id, on) { const t = prefs.trust(); t[id] = !!on; store.set('qt-trust', JSON.stringify(t)); },
    autosave: () => store.get('qt-autosave') === '1',
    notify: () => store.get('qt-notify') === '1' && 'Notification' in window && Notification.permission === 'granted',
  };
  function notifyArrival(text) {
    if (!prefs.notify() || document.visibilityState === 'visible') return;
    try { const n = new Notification('Quick Transfer', { body: text, icon: 'icon.svg', tag: 'qt' }); n.onclick = () => { window.focus(); n.close(); }; } catch {}
  }
  let boxQueue = Promise.resolve();
  const storedSize = (size) => size + Math.max(1, Math.ceil(size / (8 * 1024 * 1024))) * 28;
  const freeBytes = () => (box.usage ? Math.max(0, box.usage.cap - box.usage.used - box.usage.reserved) : Infinity);

  function boxSend(peerId, files, kind) {
    const peer = box.devices.find((p) => p.id === peerId);
    if (!peer) return;
    const items = files.map((file) => newOut(file, kind, peer, 'inbox'));
    // Online right now? Try a direct device-to-device connection first (Wi‑Fi speed).
    if (directReady() && peer.online) return sendDirect(peer, files, items, kind);
    items.forEach((it, i) => queueInbox(it, files[i], peerId, kind));
  }

  function queueInbox(it, file, peerId, kind) {
    it.via = 'inbox';
    it.cancel = () => fail(it, 'Cancelled');
    if (it.state !== 'waiting') setState(it, 'waiting');
    boxQueue = boxQueue
      .then(() => (it.state === 'waiting' ? boxUpload(it, file, peerId, kind) : null))
      .catch((e) => fail(it, e.message || 'Upload failed'));
  }

  function sendDirect(peer, files, items, kind) {
    const ctrl = new AbortController();
    for (const it of items) { it.via = 'direct'; it.cancel = () => ctrl.abort(); paint(it); }
    files.forEach((f) => { f.kind = kind; });
    Direct.send(peer, files, {
      signal: ctrl.signal,
      ringing: () => items.forEach((it) => { it.ringing = true; paint(it); }),
      route: (r) => items.forEach((it) => { it.route = r; paint(it); }),
      started: (i) => { const it = items[i]; it.meter = new Meter(); it.meter.add(0); setState(it, 'active'); },
      progress: (i, b) => { const it = items[i]; it.bytes = Math.min(it.size, b); it.meter.add(it.bytes); schedulePaint(); },
      fileDone: (i) => { const it = items[i]; it.bytes = it.size; finish(it); },
    }).catch((e) => {
      const left = items.map((it, i) => [it, i]).filter(([it]) => it.state === 'waiting' || it.state === 'active');
      if (e.code === 'fallback') {
        // Couldn't reach it directly (asleep, tab closed, strict network) — use the inbox instead
        left.forEach(([it, i]) => { it.bytes = 0; it.note = 'Not reachable directly — sending to inbox'; queueInbox(it, files[i], peer.id, kind); });
      } else if (e.code === 'declined') left.forEach(([it]) => fail(it, `Declined by ${peer.name}`));
      else if (e.code === 'cancelled') left.forEach(([it]) => fail(it, 'Cancelled'));
      else left.forEach(([it]) => fail(it, e.message || 'Connection lost'));
    });
  }

  // ---------- receiving directly ----------
  let directOn = false;
  const directMe = { id: inboxId, name: myName };
  const directReady = () => directOn;
  function startDirect() {
    if (directOn || box.outdated || !window.Direct || !Direct.supported()) return;
    directOn = true;
    Direct.start({
      me: directMe,
      api: (path, opts) => Inbox.api(path, opts),
      onIncoming: { offer: directOffer, cancelled: (sid) => {
        for (const it of activity.values()) if (it.offer && it.offer.sid === sid && ['pending', 'waiting'].includes(it.state)) removeCard(it);
      } },
    });
  }

  function directOffer(offer) {
    const auto = prefs.trusted(offer.from);
    const items = offer.files.map((f) => ({
      id: uid(), via: 'direct', dir: 'in', kind: f.kind || 'file', peerId: offer.from, peerName: offer.fromName,
      name: f.name, size: f.size, type: f.type || 'application/octet-stream',
      bytes: 0, state: auto ? 'waiting' : 'pending', meter: new Meter(), at: Date.now(), offer,
    }));
    offer.items = items;
    for (const it of items) { activity.set(it.id, it); addCard(it); }
    const what = items.length > 1 ? `${items.length} files` : items[0]?.kind === 'text' ? 'a message' : `“${items[0]?.name}”`;
    toast(`${offer.fromName} is sending ${what}`, items[0]);
    notifyArrival(`${offer.fromName} is sending ${what}`);
    updateBadge();
    if (auto) acceptDirect(offer);
  }

  function acceptDirect(offer) {
    const items = offer.items;
    for (const it of items) { it.el.querySelector('.actions')?.remove(); if (it.state === 'pending') setState(it, 'waiting'); }
    updateBadge();
    offer.accept({
      route: (r) => items.forEach((it) => { it.route = r; paint(it); }),
      started: (i) => { const it = items[i]; it.meter = new Meter(); it.meter.add(0); setState(it, 'active'); },
      progress: (i, b) => { const it = items[i]; if (!it) return; it.bytes = Math.min(it.size, b); it.meter.add(it.bytes); schedulePaint(); },
      fileDone: (i, chunks) => { const it = items[i]; it.bytes = it.size; gotFile(it, chunks); },
      // If we never got going, the sender switches to the inbox — so just clear these cards quietly
      failed: (e) => items.filter((it) => it.state === 'waiting' || it.state === 'active')
        .forEach((it) => (it.state === 'waiting' || /Could not connect|Cancelled by sender/.test(e.message) ? removeCard(it) : fail(it, e.message))),
    });
  }

  function declineDirect(offer) {
    offer.decline();
    offer.items.forEach(removeCard);
  }

  async function boxUpload(it, file, peerId, kind) {
    await boxSync(); // fresh usage numbers before checking for room
    if (storedSize(file.size) > freeBytes()) {
      fail(it, `Not enough room — ${fmtBytes(freeBytes())} free in your inbox`);
      return;
    }
    const ctrl = new AbortController();
    it.cancel = () => ctrl.abort();
    it.meter.add(0);
    setState(it, 'active');
    return Inbox.upload(file, {
        to: peerId, from: inboxId, fromName: myName, kind, signal: ctrl.signal,
        onProgress: (sent, total) => { it.bytes = Math.min(it.size, total ? (sent / total) * it.size : 0); it.meter.add(it.bytes); schedulePaint(); },
      }).then((id) => {
        it.boxId = id;
        it.bytes = it.size;
        it.meter.add(it.size);
        it.at = Date.now();
        it.cancel = () => takeBack(it);
        setState(it, 'parked');
        it.el.classList.remove('flash'); void it.el.offsetWidth; it.el.classList.add('flash');
        celebrate(peerId);
        saveSent();
        boxSync();
      }).catch((e) => { fail(it, e.name === 'AbortError' ? 'Cancelled' : e.message); boxSync(); });
  }

  async function takeBack(it) {
    if (!it.boxId) return;
    try { await Inbox.takeBack(it.boxId); fail(it, 'Taken back'); saveSent(); boxSync(); }
    catch (e) { toast(e.message); }
  }

  function renderUsage() {
    const el = $('#usage');
    const u = box.usage;
    const show = mode === 'inbox' && Inbox.ready() && u;
    el.hidden = !show;
    if (!show) return;
    const total = u.used + u.reserved;
    const pct = u.cap ? Math.min(100, (total / u.cap) * 100) : 0;
    el.classList.toggle('warn', pct >= 75 && pct < 92);
    el.classList.toggle('full', pct >= 92);
    el.querySelector('i').style.width = `${pct}%`;
    el.querySelector('span').textContent = box.outdated
      ? 'Your Worker needs an update — tap here'
      : `${fmtBytes(total)} of ${fmtBytes(u.cap)} used${u.reserved ? ` · ${fmtBytes(u.reserved)} uploading` : ''}`;
    el.classList.toggle('outdated', !!box.outdated);
  }

  let syncing = null;
  async function boxSync(opts) {
    if (!Inbox.ready()) return;
    if (syncing) return syncing; // join the one already running
    syncing = doSync(opts || {}).finally(() => { syncing = null; });
    return syncing;
  }

  async function doSync({ beat } = {}) {
    const now = Date.now();
    beat = beat || now - box.lastBeat > 60_000;
    try {
      const d = await Inbox.sync({ id: inboxId, name: myName, type: myType, os: myOS, beat });
      if (beat) box.lastBeat = now;
      box.online = true; box.err = '';
      box.usage = { used: d.usedBytes, reserved: d.reservedBytes || 0, cap: d.capBytes, ttl: d.ttlDays };
      box.outdated = (d.version || 1) < WORKER_VERSION;
      if (!box.outdated) startDirect();
      if ($('#setupPage').classList.contains('on')) renderDevices();
      renderUsage();

      box.devices = d.devices
        .filter((x) => x.id !== inboxId)
        .map((x) => {
          const online = d.now - Number(x.seen) < 120_000;
          return { ...x, online, sub: online ? 'Online' : `Seen ${ago(Number(x.seen))}` };
        })
        .sort((a, b) => Number(b.seen) - Number(a.seen))
        .slice(0, 8);
      if (mode === 'inbox') renderPeers();

      // Incoming files waiting for me
      const liveIn = new Set();
      for (const item of d.incoming) {
        liveIn.add(item.id);
        if ([...activity.values()].some((x) => x.boxId === item.id && x.dir === 'in')) continue;
        let meta;
        try { meta = await Inbox.openMeta(item); } catch { meta = { name: 'Unreadable file (different key?)', fromName: '?' }; }
        const it = {
          id: uid(), boxId: item.id, item, via: 'inbox', dir: 'in', kind: meta.kind || 'file',
          peerId: item.from, peerName: meta.fromName || 'Someone',
          name: meta.name || 'file', size: Number(item.size) || 0, type: meta.type || 'application/octet-stream',
          bytes: 0, state: 'pending', meter: new Meter(), at: Number(item.created),
        };
        activity.set(it.id, it);
        addCard(it);
        toast(`${it.peerName} sent ${it.kind === 'text' ? 'a message' : `“${it.name}”`}`, it);
        notifyArrival(`${it.peerName} sent ${it.kind === 'text' ? 'a message' : it.name}`);
        if (prefs.trusted(item.from)) acceptItem(it);
      }
      for (const it of activity.values()) {
        if (it.via === 'inbox' && it.dir === 'in' && it.state === 'pending' && !liveIn.has(it.boxId)) removeCard(it); // picked up elsewhere or expired
      }

      // Receipts for things I sent
      const rec = new Map(d.receipts.map((r) => [r.id, r]));
      const stillOut = new Set(d.outgoing.map((o) => o.id));
      let changed = false;
      for (const it of activity.values()) {
        if (it.via !== 'inbox' || it.dir !== 'out' || it.state !== 'parked') continue;
        const r = rec.get(it.boxId);
        if (r) {
          changed = true;
          if (r.status === 'accepted') { it.doneBy = r.byName; finish(it, true); celebrate(it.peerId); }
          else fail(it, `Declined${r.byName ? ` by ${r.byName}` : ''}`);
        } else if (!stillOut.has(it.boxId) && now - (it.at || 0) > 15_000) {
          changed = true;
          fail(it, 'Expired');
        }
      }
      if (changed) saveSent();
      updateBadge();
    } catch (e) {
      box.online = false; box.err = e.message;
    }
    updateStatus();
  }

  function startBoxLoop() {
    clearInterval(box.timer);
    if (!Inbox.ready()) return;
    boxSync({ beat: true });
    box.timer = setInterval(() => { if (document.visibilityState === 'visible') boxSync(); }, 20_000);
  }

  async function acceptItem(it) {
    it.el.querySelector('.actions')?.remove();
    it.meter = new Meter();
    it.meter.add(0);
    setState(it, 'active');
    const ctrl = new AbortController();
    it.cancel = () => ctrl.abort();
    try {
      const chunks = await Inbox.download({ ...it.item, id: it.boxId }, {
        signal: ctrl.signal,
        onProgress: (got, total) => { it.bytes = Math.min(it.size, total ? (got / total) * it.size : got); it.meter.add(it.bytes); schedulePaint(); },
      });
      it.bytes = it.size;
      await gotFile(it, chunks);
      Inbox.accept(it.boxId, myName).catch(() => {}).finally(() => boxSync());
      updateBadge();
    } catch (e) {
      if (e.name === 'AbortError') { it.bytes = 0; setState(it, 'pending'); addPendingActions(it); return; }
      fail(it, e.message);
    }
  }

  function removeCard(it) {
    it.state = 'gone';
    it.el.classList.add('removing');
    setTimeout(() => { it.el.remove(); activity.delete(it.id); checkEmpty(); }, 350);
    updateBadge();
  }

  async function declineItem(it) {
    try {
      await Inbox.decline(it.boxId, myName);
      removeCard(it);
      boxSync();
    } catch (e) { toast(e.message); }
  }

  function updateBadge() {
    const n = [...activity.values()].filter((it) => it.state === 'pending').length;
    document.title = n ? `(${n}) Quick Transfer` : 'Quick Transfer';
    $('#segBadge').textContent = n || '';
    $('#segBadge').hidden = !n;
  }

  // ======================================================================
  // Modes, status, radar
  // ======================================================================
  function setMode(m, { silent } = {}) {
    if (m === 'nearby' && !lan.available) m = 'inbox';
    mode = m;
    store.set('qt-mode', m);
    for (const b of document.querySelectorAll('.seg button')) b.classList.toggle('on', b.dataset.mode === m);
    $('#seg').dataset.mode = m;
    $('#radar').classList.toggle('cloud', m === 'inbox');
    $('#addDeviceLabel').textContent = m === 'inbox' && !Inbox.ready() ? 'Set up' : 'Add device';
    if (!silent) {
      for (const el of peerEls.values()) el.remove();
      peerEls.clear();
      $('#beams').innerHTML = '';
    }
    renderPeers();
    updateStatus();
    if (m === 'inbox' && Inbox.ready()) boxSync();
  }

  function updateStatus() {
    const st = $('#status'), tx = $('#statusText'), cta = $('#setupCta');
    cta.hidden = true;
    if (mode === 'nearby') {
      st.classList.toggle('online', lan.online);
      tx.textContent = lan.online ? 'Visible to devices on this Wi‑Fi' : 'Reconnecting…';
    } else if (!Inbox.supported()) {
      st.classList.remove('online');
      tx.textContent = 'Inbox needs a secure page — open your GitHub Pages link';
    } else if (!Inbox.ready()) {
      st.classList.remove('online');
      tx.textContent = 'Inbox isn’t set up on this device';
      cta.hidden = false;
    } else {
      st.classList.toggle('online', box.online);
      tx.textContent = box.online ? 'Inbox connected' : (box.err || 'Connecting to your inbox…');
    }
    $('#addDeviceLabel').textContent = mode === 'inbox' && !Inbox.ready() ? 'Set up' : 'Add device';
    renderUsage();
    hint();
  }

  function hint() {
    const list = peersNow();
    const hover = matchMedia('(hover: hover)').matches;
    let t;
    if (mode === 'nearby') {
      t = list.length
        ? (hover ? 'Click a device to send — or drag files onto it.' : 'Tap a device to send photos, files or text.')
        : 'Looking for devices… Open Quick Transfer on another device on the same Wi‑Fi.';
    } else if (!Inbox.ready()) {
      t = 'Inbox lets you send to devices that are off or asleep. Files wait, encrypted, until you accept them.';
    } else {
      t = list.length
        ? (hover ? 'Your devices — even sleeping ones. Click one (or drop files on it) to send.' : 'Your devices — even sleeping ones. Tap one to drop files in its inbox.')
        : 'No other devices yet. Tap “Add device” to link your phone or laptop.';
    }
    $('#hint').textContent = t;
  }

  function positions(n) {
    const r = n <= 4 ? 38 : 40;
    return Array.from({ length: n }, (_, i) => {
      const a = (-90 + (360 / n) * i) * (Math.PI / 180);
      return { x: 50 + r * Math.cos(a), y: 50 + r * Math.sin(a) };
    });
  }

  function renderPeers() {
    const list = peersNow();
    const wrap = $('#peers');
    const pos = positions(list.length);
    const live = new Set(list.map((p) => p.id));

    for (const [id, el] of peerEls) {
      if (!live.has(id)) {
        el.classList.add('leaving');
        setTimeout(() => el.remove(), 300);
        peerEls.delete(id);
        $(`#beam-${CSS.escape(id)}`)?.remove();
        $(`#glow-${CSS.escape(id)}`)?.remove();
      }
    }

    list.forEach((p, i) => {
      let el = peerEls.get(p.id);
      if (!el) {
        el = h(`<button class="peer" type="button">
          <span class="bubble">
            ${devIcon(p.type)}
            <svg class="prog" viewBox="0 0 80 80"><circle class="track" cx="40" cy="40" r="37"/><circle class="val" cx="40" cy="40" r="37" pathLength="100"/></svg>
            <span class="check">${I.check}</span>
            <span class="pct">0%</span>
          </span>
          <span class="peer-name"></span>
          <span class="peer-sub"></span>
        </button>`);
        el.addEventListener('click', () => openSendSheet(p.id));
        el.addEventListener('dragover', (e) => { e.preventDefault(); el.classList.add('drop-over'); dropTargetId = p.id; updateDropLabel(); });
        el.addEventListener('dragleave', () => el.classList.remove('drop-over'));
        wrap.appendChild(el);
        peerEls.set(p.id, el);
      }
      el.querySelector('.peer-name').textContent = p.name;
      el.querySelector('.peer-sub').textContent = p.sub || '';
      el.classList.toggle('asleep', mode === 'inbox' && p.sub !== 'Online');
      el.style.left = `${pos[i].x}%`;
      el.style.top = `${pos[i].y}%`;
      el._pos = pos[i];
      updateBeam(p.id);
    });

    $('#radar').classList.toggle('has-peers', list.length > 0);
    hint();
    refreshPeerProgress();
  }

  function updateBeam(peerId) {
    const el = peerEls.get(peerId);
    if (!el || !el._pos) return;
    const svg = $('#beams');
    let glow = $(`#glow-${CSS.escape(peerId)}`), beam = $(`#beam-${CSS.escape(peerId)}`);
    if (!beam) {
      glow = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      glow.setAttribute('class', 'beam-glow'); glow.id = `glow-${peerId}`;
      beam = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      beam.setAttribute('class', 'beam'); beam.id = `beam-${peerId}`;
      svg.append(glow, beam);
    }
    const { x, y } = el._pos;
    const d = (el._dir || 'out') === 'out' ? `M50 50 L${x} ${y}` : `M${x} ${y} L50 50`;
    beam.setAttribute('d', d);
    glow.setAttribute('d', d);
  }

  function refreshPeerProgress() {
    const per = new Map();
    for (const it of activity.values()) {
      if (it.state !== 'active' && it.state !== 'waiting') continue;
      const cur = per.get(it.peerId) || { done: 0, total: 0, dir: it.dir };
      cur.done += it.bytes; cur.total += it.size || 0; cur.dir = it.dir;
      per.set(it.peerId, cur);
    }
    for (const [id, el] of peerEls) {
      const st = per.get(id);
      const busy = !!st;
      el.classList.toggle('busy', busy);
      if (busy) {
        if (el._dir !== st.dir) { el._dir = st.dir; updateBeam(id); }
        const pct = st.total ? Math.min(100, (st.done / st.total) * 100) : 0;
        el.querySelector('.val').style.strokeDashoffset = String(100 - pct);
        el.querySelector('.pct').textContent = `${Math.floor(pct)}%`;
      }
      $(`#beam-${CSS.escape(id)}`)?.classList.toggle('on', busy);
      $(`#glow-${CSS.escape(id)}`)?.classList.toggle('on', busy);
    }
  }

  function celebrate(peerId) {
    const el = peerEls.get(peerId);
    if (!el) return;
    el.classList.remove('done'); void el.offsetWidth; el.classList.add('done');
    const bubble = el.querySelector('.bubble');
    const colors = ['#6d7cff', '#22d3ee', '#22c55e', '#a78bfa', '#f472b6'];
    for (let i = 0; i < 14; i++) {
      const a = (Math.PI * 2 * i) / 14 + Math.random() * 0.3;
      const d = 46 + Math.random() * 26;
      const s = h('<span class="spark"></span>');
      s.style.background = colors[i % colors.length];
      s.style.setProperty('--dx', `${Math.cos(a) * d}px`);
      s.style.setProperty('--dy', `${Math.sin(a) * d}px`);
      bubble.appendChild(s);
      setTimeout(() => s.remove(), 900);
    }
    setTimeout(() => el.classList.remove('done'), 1700);
    if (navigator.vibrate) navigator.vibrate(18);
  }

  // ======================================================================
  // Activity cards
  // ======================================================================
  function newOut(file, kind, peer, via) {
    const it = {
      id: uid(), via, dir: 'out', kind, peerId: peer.id, peerName: peer.name,
      name: file.name || 'file', size: file.size, type: file.type || 'application/octet-stream',
      bytes: 0, state: 'waiting', meter: new Meter(),
      thumbUrl: (file.type || '').startsWith('image/') ? URL.createObjectURL(file) : null,
    };
    activity.set(it.id, it);
    addCard(it);
    refreshPeerProgress();
    return it;
  }

  function checkEmpty() {
    const any = activity.size > 0;
    $('#clearBtn').hidden = !any;
    if (!any && !$('#emptyList')) {
      $('#list').appendChild(h(`<div class="empty" id="emptyList">${I.save}<p>Files you send and receive show up here.</p></div>`));
    }
    if (any) $('#emptyList')?.remove();
  }

  function addCard(it) {
    const thumb = it.thumbUrl ? `<img src="${it.thumbUrl}" alt="">` : fileIcon(it.type, it.name, it.kind);
    it.el = h(`<div class="card ${it.state === 'waiting' ? 'waiting' : ''}">
      <div class="thumb">${thumb}<span class="dir">${it.dir === 'out' ? I.up : I.down}</span></div>
      <div class="c-body">
        <div class="c-name"></div>
        <div class="c-meta"></div>
        <div class="bar"><i></i></div>
        <div class="stats"></div>
      </div>
      <button class="x" type="button" title="Cancel">${I.x}</button>
    </div>`);
    it.el.querySelector('.c-name').textContent = it.kind === 'text' ? 'Text message' : it.name;
    it.el.querySelector('.x').addEventListener('click', () => it.cancel && it.cancel());
    // Newest first, but “waiting for you” items stay on top
    const list = $('#list');
    if (it.state === 'pending') list.prepend(it.el);
    else list.insertBefore(it.el, [...list.children].find((c) => !c.classList.contains('pending')) || null);
    if (it.state === 'pending') addPendingActions(it);
    paint(it);
    checkEmpty();
  }

  function addPendingActions(it) {
    it.el.classList.add('pending');
    const row = h('<div class="actions"></div>');
    const a = h(`<button class="act primary" type="button">${I.down}<span>Accept</span></button>`);
    const d = h(`<button class="act" type="button">${I.x}<span>Decline</span></button>`);
    a.onclick = () => (it.via === 'direct' ? acceptDirect(it.offer) : acceptItem(it));
    d.onclick = () => (it.via === 'direct' ? declineDirect(it.offer) : declineItem(it));
    row.append(a, d);
    it.el.appendChild(row);
  }

  function setState(it, state) {
    if (state === 'active' && it.state !== 'active') { it.spd = 0; it.statsAt = 0; }
    it.state = state;
    it.el.classList.toggle('waiting', state === 'waiting');
    it.el.classList.toggle('pending', state === 'pending');
    it.el.classList.toggle('parked', state === 'parked');
    paint(it);
    refreshPeerProgress();
  }

  let paintQueued = false;
  function schedulePaint() {
    if (paintQueued) return;
    paintQueued = true;
    requestAnimationFrame(() => {
      paintQueued = false;
      for (const it of activity.values()) if (it.state === 'active' || it.state === 'waiting') paint(it);
      refreshPeerProgress();
    });
  }

  function paint(it) {
    const el = it.el;
    const who = it.dir === 'out' ? `To ${it.peerName}` : `From ${it.peerName}`;
    const meta = el.querySelector('.c-meta');
    const stats = el.querySelector('.stats');
    el.querySelector('.x').title = it.state === 'parked' ? 'Take back' : 'Cancel';
    if (it.state === 'waiting') {
      meta.textContent = `${who} · ${fmtBytes(it.size)}`;
      let w;
      if (it.dir === 'in') w = it.via === 'direct' ? 'Connecting directly…' : 'Connecting…';
      else if (it.via === 'direct') w = it.ringing ? `Waiting for ${esc(it.peerName)} to accept…` : 'Connecting directly…';
      else if (it.via === 'inbox') w = it.note ? esc(it.note) : 'Queued…';
      else w = 'Waiting for device…';
      stats.innerHTML = `<span class="live"><i></i>${w}</span>`;
    } else if (it.state === 'pending') {
      meta.textContent = `${who} · ${fmtBytes(it.size)} · ${ago(it.at || Date.now())}`;
      stats.innerHTML = '<span class="live"><i></i>Waiting for you</span>';
    } else if (it.state === 'active') {
      const pct = it.size ? Math.min(100, (it.bytes / it.size) * 100) : 0;
      el.querySelector('.bar i').style.width = `${pct}%`;
      // The bar moves every frame; the numbers only refresh twice a second so they're readable
      const t = performance.now();
      if (it.statsAt && t - it.statsAt < 500 && stats.childElementCount) return;
      it.statsAt = t;
      const raw = it.meter.speed();
      it.spd = it.spd ? it.spd * 0.65 + raw * 0.35 : raw;
      const spd = it.spd;
      let left = spd > 0 ? (it.size - it.bytes) / spd : Infinity;
      if (left > 60) left = Math.round(left / 10) * 10; else if (left > 15) left = Math.round(left / 5) * 5;
      const extra = it.via === 'direct' ? ` · ⚡ direct${routeLabel(it)}` : it.via === 'inbox' ? (it.dir === 'out' ? ' · encrypting & uploading' : ' · downloading') : '';
      meta.textContent = `${who} · ${fmtBytes(it.size)}${extra}`;
      stats.innerHTML = `<span><b>${Math.floor(pct)}%</b></span><span>${fmtBytes(it.bytes)} of ${fmtBytes(it.size)}</span><span><b>${fmtSpeed(spd)}</b></span><span>${fmtTime(left)} left</span>`;
    } else if (it.state === 'parked') {
      meta.innerHTML = `<span class="ok">In inbox</span> · ${esc(who)} · ${fmtBytes(it.size)}`;
      stats.innerHTML = '<span class="live"><i></i>Waiting to be accepted — you can close this page</span>';
    } else if (it.state === 'done') {
      const secs = it.meter.elapsed();
      const avg = secs > 0 ? it.size / secs : 0;
      const outBox = it.via === 'inbox' && it.dir === 'out';
      const word = it.dir === 'in' ? (it.via === 'direct' ? `Received ⚡${routeLabel(it)}` : 'Received') : outBox ? 'Accepted' : it.via === 'direct' ? `Sent ⚡ direct${routeLabel(it)}` : 'Sent';
      meta.innerHTML = `<span class="ok">${word}</span> · ${esc(outBox ? `by ${it.doneBy || it.peerName}` : who)} · ${fmtBytes(it.size)}`;
      stats.innerHTML = !outBox && secs > 0 ? `<span>${fmtTime(secs)}</span><span>avg <b>${fmtSpeed(avg)}</b></span>` : '';
    } else if (it.state === 'failed') {
      meta.innerHTML = `<span class="err">${esc(it.reason || 'Failed')}</span> · ${esc(who)}`;
      stats.innerHTML = '';
    }
  }

  const routeLabel = (it) => (it.route === 'local' ? ' (local Wi‑Fi)' : it.route === 'internet' ? ' (via internet)' : '');

  function finish(it, quiet) {
    if (!quiet) it.meter.add(it.size);
    setState(it, 'done');
    it.el.classList.add('finished');
    it.el.classList.remove('flash'); void it.el.offsetWidth; it.el.classList.add('flash');
    if (!quiet) celebrate(it.peerId);
    if (it.dir === 'in') addReceivedActions(it);
  }

  function fail(it, reason) {
    if (it.state === 'done' || it.state === 'failed' || it.state === 'gone') return;
    it.reason = reason;
    it.el.querySelector('.actions')?.remove();
    setState(it, 'failed');
    it.el.classList.add('failed');
    updateBadge();
  }

  async function gotFile(it, chunks) {
    it.type = sniffType(chunks[0], it.type);
    if (!/\.[a-z0-9]{2,5}$/i.test(it.name) && EXT[it.type] && it.kind !== 'text') it.name += `.${EXT[it.type]}`;
    it.file = new File(chunks, it.name, { type: it.type });
    it.url = URL.createObjectURL(it.file);
    if (it.kind === 'text') it.text = await it.file.text();
    if (it.type.startsWith('image/') && it.type !== 'image/heic') {
      const th = it.el.querySelector('.thumb');
      if (!th.firstElementChild.classList.contains('dir')) th.firstElementChild.remove();
      th.prepend(h(`<img src="${it.url}" alt="">`));
    }
    it.el.querySelector('.c-name').textContent = it.kind === 'text' ? 'Text message' : it.name;
    finish(it);
    if (prefs.autosave() && it.kind !== 'text') save(it);
  }

  $('#clearBtn').addEventListener('click', () => {
    for (const [id, it] of activity) {
      if (it.state === 'done' || it.state === 'failed') {
        it.el.remove();
        if (it.url) URL.revokeObjectURL(it.url);
        if (it.thumbUrl) URL.revokeObjectURL(it.thumbUrl);
        activity.delete(id);
      }
    }
    saveSent();
    checkEmpty();
  });

  // ---------- after receive: open / save / share / print / copy ----------
  const isPdf = (it) => it.type === 'application/pdf' || /\.pdf$/i.test(it.name);
  const isPrintable = (it) => (it.type.startsWith('image/') && it.type !== 'image/heic') || isPdf(it) || it.type.startsWith('text/') || it.kind === 'text';
  const isOpenable = (it) => /^(image|video|audio|text)\//.test(it.type) || isPdf(it);
  const canShare = (it) => { try { return !!(navigator.canShare && navigator.canShare({ files: [it.file] })); } catch { return false; } };

  function addReceivedActions(it) {
    const el = it.el;
    el.querySelector('.actions')?.remove();
    if (it.kind === 'text') {
      const pv = h('<div class="preview-text"></div>');
      pv.textContent = it.text;
      el.appendChild(pv);
    }
    const row = h('<div class="actions"></div>');
    const btn = (icon, label, fn, primary) => {
      const b = h(`<button class="act${primary ? ' primary' : ''}" type="button">${I[icon]}<span>${label}</span></button>`);
      b.addEventListener('click', () => fn(b));
      row.appendChild(b);
    };
    if (it.kind === 'text') {
      btn('copy', 'Copy', (b) => copyText(it.text, b), true);
      if (/^https?:\/\/\S+$/.test(it.text.trim())) btn('open', 'Open link', () => window.open(it.text.trim(), '_blank', 'noopener'));
      if (canShare(it)) btn('share', 'Share', () => share(it));
      btn('print', 'Print', () => printItem(it));
    } else {
      if (isOpenable(it)) btn('open', 'Open', () => window.open(it.url, '_blank'), true);
      btn('save', 'Save', () => save(it), !isOpenable(it));
      if (canShare(it)) btn('share', 'Share', () => share(it));
      if (isPrintable(it)) btn('print', 'Print', () => printItem(it));
      if (it.type.startsWith('image/') && window.ClipboardItem && window.isSecureContext) btn('copy', 'Copy', (b) => copyImage(it, b));
    }
    el.appendChild(row);
  }

  function save(it) {
    const a = document.createElement('a');
    a.href = it.url; a.download = it.name;
    document.body.appendChild(a); a.click(); a.remove();
  }

  async function share(it) {
    try { await navigator.share({ files: [it.file], title: it.name }); }
    catch (e) { if (e.name !== 'AbortError') toast('Sharing isn’t available here — try Save instead'); }
  }

  function flashBtn(b, label) {
    const span = b && b.querySelector('span');
    if (!span) return;
    const old = span.dataset.label || span.textContent;
    span.dataset.label = old;
    span.textContent = label;
    clearTimeout(span._t);
    span._t = setTimeout(() => (span.textContent = old), 1400);
  }

  async function copyText(text, b) {
    try { await navigator.clipboard.writeText(text); }
    catch {
      const ta = document.createElement('textarea');
      ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove();
    }
    flashBtn(b, 'Copied!');
  }

  async function copyImage(it, b) {
    try {
      let blob = it.file;
      if (blob.type !== 'image/png') {
        const img = await createImageBitmap(blob);
        const c = document.createElement('canvas');
        c.width = img.width; c.height = img.height;
        c.getContext('2d').drawImage(img, 0, 0);
        blob = await new Promise((r) => c.toBlob(r, 'image/png'));
      }
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      flashBtn(b, 'Copied!');
    } catch { flashBtn(b, 'Couldn’t copy'); }
  }

  async function printItem(it) {
    const pdf = isPdf(it);
    if (!pdf && !it.type.startsWith('image/') && it.text == null) it.text = await it.file.text();
    const frame = document.createElement('iframe');
    frame.setAttribute('aria-hidden', 'true');
    Object.assign(frame.style, { position: 'fixed', right: '0', bottom: '0', width: '1px', height: '1px', border: '0', opacity: '0' });
    frame.onload = () => {
      setTimeout(() => {
        try { frame.contentWindow.focus(); frame.contentWindow.print(); }
        catch { window.open(it.url, '_blank'); }
      }, pdf ? 600 : 250);
      setTimeout(() => frame.remove(), 60_000);
    };
    if (pdf) frame.src = it.url;
    else {
      const body = it.type.startsWith('image/') ? `<img src="${it.url}">` : `<pre>${esc(it.text ?? '')}</pre>`;
      frame.srcdoc = `<!doctype html><html><head><title>${esc(it.name)}</title><style>
        @page { margin: 12mm; } html, body { margin: 0; height: 100%; }
        body { display: flex; align-items: center; justify-content: center; }
        img { max-width: 100%; max-height: 100vh; object-fit: contain; }
        pre { white-space: pre-wrap; word-break: break-word; font: 12pt/1.5 system-ui, sans-serif; align-self: flex-start; width: 100%; margin: 0; }
      </style></head><body>${body}</body></html>`;
    }
    document.body.appendChild(frame);
  }

  // ---------- toast ----------
  let toastTimer;
  function toast(msg, it) {
    const t = $('#toast');
    t.innerHTML = `<span class="ti">${I.down}</span><span></span>`;
    t.lastChild.textContent = msg;
    t.onclick = it ? () => it.el.scrollIntoView({ behavior: 'smooth', block: 'center' }) : null;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('show'), 3400);
  }

  // ======================================================================
  // Bottom sheet (follows your finger 1:1, swipe down to dismiss)
  // ======================================================================
  const sheet = $('#sheet'), scrim = $('#scrim'), sheetBody = $('#sheetBody');
  let sheetOpen = false;

  function openSheet(html) {
    sheetBody.innerHTML = html;
    sheet.style.transform = '';
    scrim.classList.add('on');
    sheet.classList.add('on');
    sheetOpen = true;
  }
  function closeSheet() {
    if (!sheetOpen) return;
    sheetOpen = false;
    sheet.classList.remove('dragging');
    sheet.style.transform = '';
    sheet.classList.remove('on');
    scrim.classList.remove('on');
    document.activeElement?.blur?.();
  }
  scrim.addEventListener('click', closeSheet);
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (sheetOpen) closeSheet(); else if (page.classList.contains('on')) closeSetup();
  });

  (() => {
    let startY = 0, lastY = 0, lastT = 0, vel = 0, dragging = false, pending = false, pid = null, moved = false;
    sheet.addEventListener('pointerdown', (e) => {
      if (!sheetOpen || e.button > 0) return;
      if (e.target.closest('textarea, input, .url')) return;
      pending = true; moved = false; pid = e.pointerId;
      startY = lastY = e.clientY; lastT = performance.now(); vel = 0;
    });
    sheet.addEventListener('pointermove', (e) => {
      if (!pending || e.pointerId !== pid) return;
      const dy = e.clientY - startY;
      if (!dragging) {
        if (Math.abs(dy) < 6) return;
        dragging = true; moved = true;
        sheet.setPointerCapture(pid);
        sheet.classList.add('dragging');
      }
      const now = performance.now();
      vel = (e.clientY - lastY) / Math.max(1, now - lastT);
      lastY = e.clientY; lastT = now;
      const y = dy > 0 ? dy : -Math.pow(-dy, 0.6);
      sheet.style.transform = `translateY(${y}px)`;
      scrim.style.opacity = String(Math.max(0, 1 - Math.max(0, dy) / sheet.offsetHeight));
      e.preventDefault();
    });
    const end = (e) => {
      if (!pending || e.pointerId !== pid) return;
      pending = false;
      if (!dragging) return;
      dragging = false;
      const dy = e.clientY - startY;
      sheet.classList.remove('dragging');
      scrim.style.opacity = '';
      if (dy > sheet.offsetHeight * 0.3 || vel > 0.5) closeSheet();
      else sheet.style.transform = '';
    };
    sheet.addEventListener('pointerup', end);
    sheet.addEventListener('pointercancel', end);
    sheet.addEventListener('click', (e) => { if (moved) { e.stopPropagation(); e.preventDefault(); moved = false; } }, true);
  })();

  // ---------- send ----------
  let sendTarget = null;
  function sendTo(peerId, files, kind = 'file') {
    if (!files.length) return;
    if (mode === 'nearby') lanSend(peerId, files, kind);
    else boxSend(peerId, files, kind);
  }

  function openSendSheet(peerId) {
    const p = peersNow().find((x) => x.id === peerId);
    if (!p) return;
    sendTarget = peerId;
    const sub = mode === 'inbox'
      ? (p.sub === 'Online' ? 'Online · goes to their inbox' : `${esc(p.sub)} · it’ll wait in their inbox`)
      : esc(p.sub || '');
    openSheet(`
      <h3>Send to ${esc(p.name)}</h3>
      <p class="sub">${sub}</p>
      <div class="opts">
        <button class="opt" type="button" data-act="media"><span class="oi">${I.photos}</span>Photos</button>
        <button class="opt" type="button" data-act="files"><span class="oi">${I.folder}</span>Files</button>
        <button class="opt" type="button" data-act="text"><span class="oi">${I.msg}</span>Text</button>
      </div>`);
    sheetBody.querySelector('[data-act=media]').onclick = () => { closeSheet(); $('#pickMedia').click(); };
    sheetBody.querySelector('[data-act=files]').onclick = () => { closeSheet(); $('#pickFiles').click(); };
    sheetBody.querySelector('[data-act=text]').onclick = () => openTextSheet(peerId);
  }

  function openTextSheet(peerId) {
    const p = peersNow().find((x) => x.id === peerId);
    if (!p) return;
    openSheet(`
      <h3>Text to ${esc(p.name)}</h3>
      <p class="sub">Paste a link, note, code — anything.</p>
      <textarea id="txt" placeholder="Type or paste here…"></textarea>
      <button class="btn" id="sendTxt" type="button" disabled>Send</button>`);
    const ta = $('#txt'), b = $('#sendTxt');
    ta.oninput = () => (b.disabled = !ta.value.trim());
    setTimeout(() => ta.focus(), 350);
    b.onclick = () => {
      const f = new File([ta.value], 'Message.txt', { type: 'text/plain' });
      closeSheet();
      sendTo(peerId, [f], 'text');
    };
  }

  for (const id of ['#pickMedia', '#pickFiles']) {
    $(id).addEventListener('change', (e) => {
      const files = [...e.target.files];
      e.target.value = '';
      if (sendTarget && files.length) sendTo(sendTarget, files);
    });
  }

  // ---------- rename (in Settings) ----------
  function saveName() {
    const inp = $('#nameIn');
    const v = inp.value.trim().slice(0, 40);
    inp.blur();
    if (!v) { inp.value = myName; return; }
    if (v !== myName) {
      myName = v;
      store.set('qt-name', v);
      $('#meName').textContent = v;
      directMe.name = v;
      if (lan.available) lanConnect();
      if (Inbox.ready()) boxSync({ beat: true });
    }
    flashBtn($('#saveName'), 'Saved!');
  }
  $('#saveName').onclick = saveName;
  $('#nameIn').onkeydown = (e) => { if (e.key === 'Enter') saveName(); };

  // ---------- settings: toggles + devices list ----------
  $('#autosaveIn').onchange = (e) => store.set('qt-autosave', e.target.checked ? '1' : '0');
  $('#notifyIn').onchange = async (e) => {
    if (!e.target.checked) return store.set('qt-notify', '0');
    if (!('Notification' in window)) { e.target.checked = false; return toast('This browser can’t show notifications here'); }
    const p = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
    if (p !== 'granted') { e.target.checked = false; return toast('Notifications are blocked — allow them in your browser’s site settings'); }
    store.set('qt-notify', '1');
  };

  function devRow({ id, name, type, sub, me: isMe, removable = true }) {
    const on = prefs.trusted(id);
    return `<div class="devrow" data-id="${esc(id)}">
      <span class="dev-ic">${devIcon(type)}</span>
      <span class="dev-txt"><b>${esc(name)}</b><small>${esc(sub || '')}</small></span>
      ${isMe ? '<span class="dev-me">This device</span>' : `
        <label class="tog small" title="Auto-accept"><span>Auto-accept</span><input type="checkbox" data-trust="${esc(id)}" ${on ? 'checked' : ''}/><i></i></label>
        ${removable ? `<button class="dev-x" type="button" data-remove="${esc(id)}" title="Remove">${I.x}</button>` : ''}`}
    </div>`;
  }

  function renderDevices() {
    const sec = $('#devicesSection');
    sec.hidden = !Inbox.ready();
    if (sec.hidden) return;
    const rows = [devRow({ id: inboxId, name: myName, type: myType, sub: myOS, me: true })]
      .concat(box.devices.map((d) => devRow({ ...d, sub: `${d.os ? d.os + ' · ' : ''}${d.sub}` })))
      .concat([devRow({ id: 'shortcut', name: 'iPhone Share-button Shortcut', type: 'phone', sub: 'Files sent with the Shortcut', removable: false })]);
    $('#devRows').innerHTML = rows.join('');
    for (const cb of $('#devRows').querySelectorAll('[data-trust]')) cb.onchange = () => prefs.setTrust(cb.dataset.trust, cb.checked);
    for (const b of $('#devRows').querySelectorAll('[data-remove]')) {
      b.onclick = async () => {
        const d = box.devices.find((x) => x.id === b.dataset.remove);
        if (!confirm(`Remove “${d ? d.name : 'this device'}” from your list?\n\nIt will come back if it opens Quick Transfer again. To lock a device out for good, start over with a new key.`)) return;
        try {
          await Inbox.api(`/device/${encodeURIComponent(b.dataset.remove)}/remove`, { method: 'POST', body: {} });
          box.devices = box.devices.filter((x) => x.id !== b.dataset.remove);
          renderDevices(); if (mode === 'inbox') renderPeers();
        } catch (e) { toast(e.message); }
      };
    }
  }

  // ---------- QR helper ----------
  function qrSvg(text) {
    try {
      const qr = qrcode(0, 'M');
      qr.addData(text);
      qr.make();
      return qr.createSvgTag({ cellSize: 6, margin: 0, scalable: true });
    } catch { return ''; }
  }
  const appBase = () => location.origin + location.pathname.replace(/index\.html$/, '');

  // ---------- add device ----------
  $('#addDeviceBtn').addEventListener('click', () => {
    if (mode === 'inbox') return Inbox.ready() ? openJoinSheet() : openSetup();
    let url = location.origin;
    if (/^(localhost|127\.|\[::1\])/.test(location.hostname)) url = lan.urls[0] || url;
    openSheet(`
      <h3>Add a nearby device</h3>
      <p class="sub">Scan with your phone’s camera — it must be on the same Wi‑Fi.</p>
      <div class="qr">${qrSvg(url)}</div>
      <div class="url">${esc(url)}</div>
      ${lan.urls.length > 1 ? `<p class="sub" style="margin:8px 0 0">Not working? Try ${lan.urls.slice(1).map(esc).join(' or ')}</p>` : ''}
      <button class="btn ghost" id="copyUrl" type="button"><span>Copy link</span></button>`);
    $('#copyUrl').onclick = (e) => copyText(url, e.currentTarget);
  });

  function openJoinSheet() {
    const link = Inbox.shareLink(appBase());
    openSheet(`
      <h3>Link another device</h3>
      <p class="sub">Scan with your phone’s camera. This code holds your inbox key — only show it to your own devices.</p>
      <div class="qr">${qrSvg(link)}</div>
      <button class="btn ghost" id="copyJoin" type="button"><span>Copy link instead</span></button>`);
    $('#copyJoin').onclick = (e) => copyText(link, e.currentTarget);
  }

  // ======================================================================
  // Inbox setup (full page, step by step)
  // ======================================================================
  const page = $('#setupPage');
  const pageBody = $('#setupBody');
  $('#setupBack').onclick = () => closeSetup();
  $('#gearBtn').onclick = () => openSetup();
  $('#setupCta').onclick = () => openSetup();
  $('#usage').onclick = () => openSetup();

  const isStandalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  const isIOS = /iPhone|iPad|iPod/.test(ua) || isIPad;

  function openSetup() {
    $('#installCard').hidden = !(isIOS && !isStandalone());
    $('#nameIn').value = myName;
    $('#autosaveIn').checked = prefs.autosave();
    $('#notifyIn').checked = prefs.notify();
    renderDevices();
    renderSetup();
    page.scrollTop = 0;
    page.classList.add('on');
    document.body.classList.add('locked');
  }
  function closeSetup() {
    page.classList.remove('on');
    document.body.classList.remove('locked');
  }

  function copyRow(label, value, id) {
    return `<div class="copyrow"><span class="cr-label">${label}</span><code id="${id}">${esc(value)}</code><button class="mini" type="button" data-copy="${id}"><span>Copy</span></button></div>`;
  }
  function wireCopies(root) {
    for (const b of root.querySelectorAll('[data-copy]')) b.onclick = () => copyText($(`#${b.dataset.copy}`).textContent, b);
  }

  async function renderSetup() {
    if (!Inbox.supported()) {
      pageBody.innerHTML = `<div class="step"><h4>Open the secure link</h4><p>The Inbox encrypts files, and browsers only allow that on secure (https) pages. Open your GitHub Pages link for Quick Transfer (like <code>https://yourname.github.io/Quick-Transfer/</code>) and set it up there.</p></div>`;
      return;
    }
    if (Inbox.ready()) return renderConnected();

    const { auth } = await Inbox.pendingSetup();
    const onPhone = myType !== 'desktop';
    const siteUrl = appBase().replace(/public\/$/, '');
    pageBody.innerHTML = `
      ${onPhone ? `
      <div class="step laptop-first">
        <h4>💻 Set this up on your laptop</h4>
        <p>Setup means copying and pasting code into Cloudflare, which is really fiddly on a phone. Do it on a laptop or computer instead — then this phone joins with one scan:</p>
        <ol class="sub-steps">
          <li>On your laptop, open <b>${esc(siteUrl.replace(/^https?:\/\//, ''))}</b> and tap <b>Set up Inbox</b>.</li>
          <li>Follow the steps there. When it says <b>You’re connected!</b> it shows a QR code.</li>
          <li>Point this phone’s <b>Camera</b> at that QR code and tap the link. Done — no typing.</li>
        </ol>
        <button class="mini strong" id="copySite" type="button"><span>Copy the link to send to your laptop</span></button>
      </div>` : `
      <p class="lead">The Inbox lets you send to a device that’s asleep or off. Files wait — encrypted — in <b>your own free Cloudflare account</b> until you accept them. Setting it up takes about 10 minutes, once, here on your computer. At the end you’ll get a QR code to link your phone in one scan.</p>`}

      <div class="step join">
        <h4>${onPhone ? 'Already set up on your laptop?' : 'Already set up on another device?'}</h4>
        ${isStandalone()
          ? '<p>In the installed app, scanning a QR code opens Safari instead of the app — so paste the link: on a linked device open <b>⚙️ Settings → Link another device → Copy link</b>, then paste it here.</p>'
          : '<p>On that device open <b>⚙️ Settings</b> and scan its <b>Link another device</b> QR code with this device’s camera. Or paste the link here:</p>'}
        <div class="row"><input type="text" id="joinIn" placeholder="Paste link…" autocomplete="off" /><button class="mini strong" id="joinBtn" type="button"><span>Join</span></button></div>
      </div>

      ${onPhone ? '<details class="phone-anyway"><summary>Set it up on this phone anyway</summary>' : '<div class="divider"><span>or set it up for the first time</span></div>'}

      <ol class="steps-list">
        <li class="step">
          <h4>Make a free Cloudflare account</h4>
          <p>Sign up and confirm your email. You don’t need a website or a domain.</p>
          <a class="mini strong" href="https://dash.cloudflare.com/sign-up" target="_blank" rel="noopener"><span>Open Cloudflare sign‑up ↗</span></a>
        </li>
        <li class="step">
          <h4>Create a storage bucket</h4>
          <ol class="sub-steps">
            <li>In the Cloudflare dashboard, click <b>R2 Object Storage</b> in the left menu (it may be inside <b>Storage &amp; databases</b>).</li>
            <li>The first time, Cloudflare asks you to turn R2 on. Pick the free plan. It may ask for a card — you aren’t charged unless you go past the free 10 GB.</li>
            <li>Click <b>Create bucket</b>, name it <code>quick-transfer-inbox</code>, leave everything else alone, and click <b>Create bucket</b>.</li>
          </ol>
        </li>
        <li class="step">
          <h4>Create the Worker</h4>
          <ol class="sub-steps">
            <li>In the left menu open <b>Workers &amp; Pages</b> (it may be inside <b>Compute</b>) and click <b>Create</b>.</li>
            <li>Choose <b>Start with Hello World</b>, name it <code>quick-transfer</code>, and click <b>Deploy</b>.</li>
            <li>Click <b>Edit code</b>. Click inside the code, press <b>Ctrl+A</b>, then <b>Delete</b>.</li>
            <li>Press the button below, paste into the editor with <b>Ctrl+V</b>, then click <b>Deploy</b>.</li>
          </ol>
          <button class="mini strong" id="copyWorker" type="button"><span>Copy Worker code</span></button>
        </li>
        <li class="step">
          <h4>Connect the bucket to the Worker</h4>
          <ol class="sub-steps">
            <li>Go back to your Worker’s page (click <b>quick-transfer</b> near the top).</li>
            <li>Open <b>Bindings</b> (a tab, or inside <b>Settings</b>) and click <b>Add binding</b>.</li>
            <li>In the list on the left, click <b>R2 bucket</b>. You’ll see some example code — <b>ignore it</b>, you don’t paste anything here. Click the blue <b>Add Binding</b> button at the bottom right.</li>
            <li>On the next screen: <b>Variable name</b> → type <code>BUCKET</code> (all capitals, replacing anything already there). <b>R2 bucket</b> → pick the bucket you made. Click <b>Add Binding</b>.</li>
          </ol>
        </li>
        <li class="step">
          <h4>Add your secret key</h4>
          <ol class="sub-steps">
            <li>On the Worker’s page open <b>Settings → Variables and Secrets</b> and click <b>Add</b>. An <b>Add environment variable</b> box opens.</li>
            <li>Leave <b>Production</b> ticked.</li>
            <li><b>Key:</b> type <code>AUTH_TOKEN</code>.</li>
            <li><b>Value:</b> paste the value below, then tick the <b>Secret</b> box on the right side of that field.</li>
            <li>Click <b>Add 1 variable and deploy</b>.</li>
          </ol>
          ${copyRow('Value', auth, 'authVal')}
          <p class="note">This was made just for you, on this device. It works like a password — don’t post it anywhere.</p>
        </li>
        <li class="step">
          <h4>Connect this device</h4>
          <p>On the Worker’s page, copy its address — it ends in <code>.workers.dev</code> (look for <b>Visit</b> or <b>Domains &amp; Routes</b>). Paste it here:</p>
          <div class="row"><input type="text" id="workerUrl" placeholder="https://quick-transfer.yourname.workers.dev" autocomplete="off" inputmode="url" /></div>
          <button class="btn" id="connectBtn" type="button"><span>Connect</span></button>
          <p class="result" id="connectResult"></p>
        </li>
      </ol>
      ${onPhone ? '</details>' : ''}
      <p class="fine"><button class="link" id="newKey" type="button">Start over with a new key</button></p>`;
    if ($('#copySite')) $('#copySite').onclick = (e) => copyText(siteUrl, e.currentTarget);

    wireCopies(pageBody);
    $('#copyWorker').onclick = async (e) => {
      const b = e.currentTarget;
      try {
        const code = await (await fetch('worker.js', { cache: 'no-store' })).text();
        await copyText(code, b);
      } catch { flashBtn(b, 'Couldn’t load code'); }
    };
    $('#newKey').onclick = () => { Inbox.unlink(); renderSetup(); };
    $('#joinBtn').onclick = () => {
      const v = $('#joinIn').value;
      const j = Inbox.readJoin(v.includes('#') ? v.slice(v.indexOf('#')) : v);
      if (!j) return toast('That link doesn’t look right');
      doLink(j.url, j.key, $('#joinBtn'));
    };
    $('#connectBtn').onclick = () => doLink($('#workerUrl').value, Inbox.config().key, $('#connectBtn'));
  }

  async function doLink(url, key, btn) {
    const res = $('#connectResult');
    if (!url) { if (res) { res.textContent = 'Paste your Worker address first.'; res.className = 'result err'; } return; }
    btn.disabled = true;
    const old = btn.innerHTML;
    btn.innerHTML = '<span>Connecting…</span>';
    try {
      await Inbox.link(url, key);
      toast('Inbox connected');
      setMode('inbox');
      startBoxLoop();
      await renderConnected(true);
    } catch (e) {
      if (res) { res.textContent = e.message; res.className = 'result err'; } else toast(e.message);
      btn.disabled = false;
      btn.innerHTML = old;
    }
  }

  async function renderConnected(justLinked) {
    const c = Inbox.config();
    const auth = await Inbox.authToken();
    await boxSync();
    const u = box.usage;
    const total = u ? u.used + u.reserved : 0;
    const pct = u && u.cap ? Math.min(100, (total / u.cap) * 100) : 0;
    const link = Inbox.shareLink(appBase());
    pageBody.innerHTML = `
      ${justLinked ? `<div class="success">${I.check}<div><b>You’re connected!</b><br>Now scan the QR code below with your phone’s camera to link it.</div></div>` : ''}
      ${box.outdated ? `<div class="step warnbox">
        <h4>Update your Worker</h4>
        <p>Quick Transfer has a newer Worker with a stricter storage limit. In Cloudflare open <b>Workers &amp; Pages → quick-transfer → Edit code</b>, press <b>Ctrl+A</b> then <b>Delete</b>, paste the new code, and click <b>Deploy</b>. Your files, devices and secret stay as they are.</p>
        <button class="mini strong" id="copyWorker2" type="button"><span>Copy new Worker code</span></button>
      </div>` : ''}
      <div class="step">
        <h4>Your inbox</h4>
        <p class="mono">${esc(c.url)}</p>
        ${u ? `<div class="usage big ${pct >= 92 ? 'full' : pct >= 75 ? 'warn' : ''}"><div class="bar"><i style="width:${pct}%"></i></div>
          <span><b>${fmtBytes(total)}</b> of ${fmtBytes(u.cap)} used${u.reserved ? ` (${fmtBytes(u.reserved)} still uploading)` : ''} · ${fmtBytes(Math.max(0, u.cap - total))} free</span></div>
          <p class="note">Hard limit: the inbox never holds more than ${fmtBytes(u.cap)} — under Cloudflare’s free 10 GB. Space is reserved before each upload starts, so even several uploads at once can’t go over. Files are deleted as soon as they’re accepted or declined, and after ${u.ttl} days if nobody does either.</p>` : ''}
      </div>

      <div class="step link-qr">
        <h4>📱 Link your phone</h4>
        <p>Open your iPhone’s <b>Camera</b>, point it at this code, and tap the link that pops up. Quick Transfer opens already connected — nothing to type or paste. Only show this to your own devices.</p>
        <div class="qr">${qrSvg(link)}</div>
        <button class="mini" id="copyJoin2" type="button"><span>Copy link</span></button>
      </div>

      <details class="step">
        <summary>Optional: send from the iPhone Share button</summary>
        <p><b>Set this up on the iPhone itself</b> (the link below is made for this device). An Apple Shortcut can upload photos and files right from the Share menu, in the background, without opening this page. Files sent this way skip the on‑phone encryption (Shortcuts can’t do it) and are limited to about 100 MB each.</p>
        <ol class="sub-steps">
          <li>Open the <b>Shortcuts</b> app, tap <b>+</b>, and name it <b>Send to Inbox</b>.</li>
          <li>Tap <b>ⓘ</b> (or the name at the top) and turn on <b>Show in Share Sheet</b>. Let it receive <b>Images, Media, Files, PDFs</b> and <b>Text</b>.</li>
          <li>Add the action <b>Repeat with Each</b> and pick <b>Shortcut Input</b>.</li>
          <li>Inside the repeat, add <b>Get Name</b> (of <b>Repeat Item</b>), then <b>URL Encode</b> (of <b>Name</b>).</li>
          <li>Still inside, add <b>Get Contents of URL</b>. Paste the URL below, then tap the very end of it and insert the <b>URL Encoded Text</b> variable.</li>
          <li>Tap the arrow to show more: Method <b>PUT</b>. Add a header — Key <code>Authorization</code>, Value: the Header below. Request Body: <b>File</b> → <b>Repeat Item</b>.</li>
          <li>Done! In Photos or Files, tap <b>Share → Send to Inbox</b>. It shows up on your other linked devices.</li>
        </ol>
        ${copyRow('URL', `${c.url}/shortcut?from=${encodeURIComponent(myName)}&skip=${encodeURIComponent(inboxId)}&name=`, 'scUrl')}
        ${copyRow('Header', `Bearer ${auth}`, 'scAuth')}
      </details>

      <div class="step danger">
        <h4>Disconnect this device</h4>
        <p>Removes the inbox key from this device only. Your other devices keep working.</p>
        <button class="mini" id="unlinkBtn" type="button"><span>Disconnect</span></button>
      </div>`;
    wireCopies(pageBody);
    if ($('#copyWorker2')) $('#copyWorker2').onclick = async (e) => {
      const b = e.currentTarget;
      try { await copyText(await (await fetch('worker.js', { cache: 'no-store' })).text(), b); } catch { flashBtn(b, 'Couldn’t load code'); }
    };
    $('#copyJoin2').onclick = (e) => copyText(link, e.currentTarget);
    $('#unlinkBtn').onclick = () => {
      if (!confirm('Disconnect this device from the Inbox?')) return;
      Inbox.unlink();
      clearInterval(box.timer);
      box.devices = [];
      setMode(mode);
      renderSetup();
    };
  }

  // ======================================================================
  // Drag & drop, paste
  // ======================================================================
  let dropTargetId = null, dragDepth = 0;
  const drop = $('#drop');
  function updateDropLabel() {
    const list = peersNow();
    const p = list.find((x) => x.id === dropTargetId) || (list.length === 1 ? list[0] : null);
    $('#dropTarget').textContent = p ? `to ${p.name}` : list.length ? 'onto a device' : 'No devices found yet';
  }
  window.addEventListener('dragenter', (e) => {
    if (![...(e.dataTransfer?.types || [])].includes('Files')) return;
    dragDepth++;
    drop.classList.add('on');
    updateDropLabel();
  });
  window.addEventListener('dragleave', () => {
    dragDepth = Math.max(0, dragDepth - 1);
    if (!dragDepth) { drop.classList.remove('on'); dropTargetId = null; }
  });
  window.addEventListener('dragover', (e) => {
    e.preventDefault();
    if (!e.target.closest?.('.peer') && dropTargetId) {
      peerEls.get(dropTargetId)?.classList.remove('drop-over'); dropTargetId = null; updateDropLabel();
    }
  });
  window.addEventListener('drop', (e) => {
    e.preventDefault();
    dragDepth = 0;
    drop.classList.remove('on');
    for (const el of peerEls.values()) el.classList.remove('drop-over');
    const files = [...(e.dataTransfer?.files || [])];
    const list = peersNow();
    const target = dropTargetId || (list.length === 1 ? list[0].id : null);
    dropTargetId = null;
    if (!files.length) return;
    if (!target) return toast(list.length ? 'Drop the files onto a device' : 'No devices found yet');
    sendTo(target, files);
  });
  window.addEventListener('paste', (e) => {
    const list = peersNow();
    if (sheetOpen || page.classList.contains('on') || list.length !== 1) return;
    const files = [...(e.clipboardData?.files || [])];
    if (files.length) return sendTo(list[0].id, files);
    const text = e.clipboardData?.getData('text');
    if (text) sendTo(list[0].id, [new File([text], 'Message.txt', { type: 'text/plain' })], 'text');
  });

  // ---------- lifecycle ----------
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    if (lan.available && (!lan.es || lan.es.readyState === 2)) lanConnect();
    if (Inbox.ready()) boxSync();
  });
  window.addEventListener('beforeunload', (e) => {
    for (const it of activity.values()) {
      if (it.state === 'active' || it.state === 'waiting') { e.preventDefault(); e.returnValue = ''; return; }
    }
  });

  for (const b of document.querySelectorAll('.seg button')) b.onclick = () => setMode(b.dataset.mode);

  // ---------- boot ----------
  (async () => {
    // Opened from a “Link another device” QR (#join=...) — config lives only in the URL fragment
    const join = Inbox.supported() ? Inbox.readJoin(location.hash) : null;
    if (location.hash.includes('join=')) history.replaceState(null, '', location.pathname + location.search);

    lan.available = await detectLan();
    document.body.classList.toggle('no-lan', !lan.available);
    if (lan.available) lanConnect();

    restoreSent();
    setMode(lan.available ? (store.get('qt-mode') || 'nearby') : 'inbox', { silent: true });
    startBoxLoop();

    if (join) {
      try {
        await Inbox.link(join.url, join.key);
        setMode('inbox');
        startBoxLoop();
        toast('This device is now linked to your Inbox');
      } catch (e) {
        toast(`Couldn’t link: ${e.message}`);
      }
    }
  })();
})();
