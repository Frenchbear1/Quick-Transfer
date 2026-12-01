/* Quick Transfer — client */
(() => {
  'use strict';

  // ---------- tiny helpers ----------
  const $ = (s, el = document) => el.querySelector(s);
  const h = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; };
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2) + Date.now().toString(36));
  const store = {
    get(k) { try { return localStorage.getItem(k); } catch { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch {} },
  };

  function fmtBytes(n) {
    if (!isFinite(n) || n < 0) return '—';
    if (n < 1024) return `${n} B`;
    const u = ['KB', 'MB', 'GB', 'TB'];
    let i = -1;
    do { n /= 1024; i++; } while (n >= 1024 && i < u.length - 1);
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

  // Rolling speed meter (last ~1.5s of samples)
  class Meter {
    constructor() { this.samples = []; this.start = 0; }
    add(bytes) {
      const now = performance.now();
      if (!this.start) this.start = now;
      this.samples.push([now, bytes]);
      while (this.samples.length > 2 && now - this.samples[0][0] > 1500) this.samples.shift();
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
  function fileIcon(type = '', name = '') {
    if (type.startsWith('image/')) return I.image;
    if (type.startsWith('video/')) return I.video;
    if (type.startsWith('audio/')) return I.audio;
    if (type === 'application/pdf' || /\.pdf$/i.test(name)) return I.pdf;
    if (type.startsWith('text/')) return I.text;
    return I.file;
  }

  // Shared SVG gradients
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
  const myId = uid(); // per tab

  $('#meAvatar').innerHTML = devIcon(myType);
  $('#meName').textContent = myName;

  // ---------- state ----------
  let peers = [];
  let lanUrls = [];
  const peerEls = new Map();   // id -> element
  const activity = new Map();  // transferId -> item
  let es = null;

  // ---------- connection ----------
  function connect() {
    if (es) es.close();
    const q = new URLSearchParams({ id: myId, name: myName, type: myType, os: myOS });
    es = new EventSource(`/api/events?${q}`);
    es.onopen = () => setOnline(true);
    es.onerror = () => setOnline(false);
    es.addEventListener('hello', (e) => { lanUrls = JSON.parse(e.data).urls || []; });
    es.addEventListener('peers', (e) => {
      peers = JSON.parse(e.data).filter((p) => p.id !== myId);
      renderPeers();
    });
    es.addEventListener('incoming', (e) => receive(JSON.parse(e.data)));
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

  function setOnline(on) {
    $('#status').classList.toggle('online', on);
    $('#statusText').textContent = on ? 'Visible to devices on this network' : 'Reconnecting…';
  }

  // ---------- peers / radar ----------
  function positions(n) {
    // Spread devices around the outer ring, starting at the top
    const r = n <= 4 ? 38 : 40;
    const out = [];
    for (let i = 0; i < n; i++) {
      const a = (-90 + (360 / n) * i + (n === 2 ? 0 : 0)) * (Math.PI / 180);
      out.push({ x: 50 + r * Math.cos(a), y: 50 + r * Math.sin(a) });
    }
    return out;
  }

  function renderPeers() {
    const wrap = $('#peers');
    const pos = positions(peers.length);
    const live = new Set(peers.map((p) => p.id));

    for (const [id, el] of peerEls) {
      if (!live.has(id)) {
        el.classList.add('leaving');
        setTimeout(() => el.remove(), 300);
        peerEls.delete(id);
        $(`#beam-${CSS.escape(id)}`)?.remove();
        $(`#glow-${CSS.escape(id)}`)?.remove();
      }
    }

    peers.forEach((p, i) => {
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
      el.dataset.id = p.id;
      el.querySelector('.peer-name').textContent = p.name;
      el.querySelector('.peer-sub').textContent = p.os || '';
      el.style.left = `${pos[i].x}%`;
      el.style.top = `${pos[i].y}%`;
      el._pos = pos[i];
      updateBeam(p.id);
    });

    $('#radar').classList.toggle('has-peers', peers.length > 0);
    $('#hint').textContent = peers.length
      ? (matchMedia('(hover: hover)').matches ? 'Click a device to send — or drag files onto it.' : 'Tap a device to send photos, files or text.')
      : 'Looking for devices… Open Quick Transfer on another device on the same Wi‑Fi.';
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
    const dir = el._dir || 'out';
    const { x, y } = el._pos;
    const d = dir === 'out' ? `M50 50 L${x} ${y}` : `M${x} ${y} L50 50`;
    beam.setAttribute('d', d);
    glow.setAttribute('d', d);
  }

  // Aggregate progress per peer -> ring around their bubble + beam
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
      const beam = $(`#beam-${CSS.escape(id)}`), glow = $(`#glow-${CSS.escape(id)}`);
      if (busy) {
        if (el._dir !== st.dir) { el._dir = st.dir; updateBeam(id); }
        const pct = st.total ? Math.min(100, (st.done / st.total) * 100) : 0;
        el.querySelector('.val').style.strokeDashoffset = String(100 - pct);
        el.querySelector('.pct').textContent = `${Math.floor(pct)}%`;
      }
      beam?.classList.toggle('on', busy);
      glow?.classList.toggle('on', busy);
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

  // ---------- activity cards ----------
  function addCard(it) {
    $('#emptyList')?.remove();
    $('#clearBtn').hidden = false;
    const thumb = it.thumbUrl && it.type.startsWith('image/')
      ? `<img src="${it.thumbUrl}" alt="">`
      : fileIcon(it.type, it.name);
    it.el = h(`<div class="card waiting">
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
    $('#list').prepend(it.el);
    paint(it);
  }

  function setState(it, state) {
    it.state = state;
    it.el.classList.toggle('waiting', state === 'waiting');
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
    if (it.state === 'waiting') {
      meta.textContent = `${who} · ${fmtBytes(it.size)}`;
      stats.innerHTML = `<span>${it.dir === 'out' ? 'Waiting for device…' : 'Connecting…'}</span>`;
    } else if (it.state === 'active') {
      const pct = it.size ? Math.min(100, (it.bytes / it.size) * 100) : 0;
      const spd = it.meter.speed();
      const left = spd > 0 ? (it.size - it.bytes) / spd : Infinity;
      meta.textContent = `${who} · ${fmtBytes(it.size)}`;
      el.querySelector('.bar i').style.width = `${pct}%`;
      stats.innerHTML = `<span><b>${Math.floor(pct)}%</b></span><span>${fmtBytes(it.bytes)} of ${fmtBytes(it.size)}</span><span><b>${fmtSpeed(spd)}</b></span><span>${fmtTime(left)} left</span>`;
    } else if (it.state === 'done') {
      const secs = it.meter.elapsed();
      const avg = secs > 0 ? it.size / secs : 0;
      meta.innerHTML = `<span class="ok">${it.dir === 'out' ? 'Sent' : 'Received'}</span> · ${esc(who)} · ${fmtBytes(it.size)}`;
      stats.innerHTML = `<span>${fmtTime(secs)}</span><span>avg <b>${fmtSpeed(avg)}</b></span>`;
    } else if (it.state === 'failed') {
      meta.innerHTML = `<span class="err">${esc(it.reason || 'Failed')}</span> · ${esc(who)}`;
      stats.innerHTML = '';
    }
  }

  function finish(it) {
    it.meter.add(it.size);
    setState(it, 'done');
    it.el.classList.add('finished', 'flash');
    celebrate(it.peerId);
    if (it.dir === 'in') addReceivedActions(it);
  }

  function fail(it, reason) {
    if (it.state === 'done' || it.state === 'failed') return;
    it.reason = reason;
    setState(it, 'failed');
    it.el.classList.add('failed');
  }

  $('#clearBtn').addEventListener('click', () => {
    for (const [id, it] of activity) {
      if (it.state === 'done' || it.state === 'failed') {
        it.el.remove();
        if (it.url) URL.revokeObjectURL(it.url);
        if (it.thumbUrl && it.thumbUrl !== it.url) URL.revokeObjectURL(it.thumbUrl);
        activity.delete(id);
      }
    }
    if (!activity.size) {
      $('#clearBtn').hidden = true;
      $('#list').appendChild(h(`<div class="empty" id="emptyList">${I.save}<p>Files you send and receive show up here.</p></div>`));
    }
  });

  // ---------- sending ----------
  const queues = new Map(); // peerId -> Promise chain (one file at a time per device)

  function sendFiles(peerId, files, kind = 'file') {
    const peer = peers.find((p) => p.id === peerId);
    if (!peer || !files.length) return;
    for (const file of files) {
      const it = {
        id: uid(), dir: 'out', kind, peerId, peerName: peer.name,
        name: file.name || 'file', size: file.size, type: file.type || 'application/octet-stream',
        bytes: 0, state: 'waiting', meter: new Meter(),
        thumbUrl: file.type.startsWith('image/') ? URL.createObjectURL(file) : null,
      };
      it.cancel = () => fail(it, 'Cancelled');
      activity.set(it.id, it);
      addCard(it);
      const prev = queues.get(peerId) || Promise.resolve();
      const next = prev.then(() => (it.state === 'failed' ? null : upload(it, file)));
      queues.set(peerId, next.catch(() => {}));
    }
    refreshPeerProgress();
  }

  function upload(it, file) {
    return new Promise((resolve) => {
      const q = new URLSearchParams({ from: myId, to: it.peerId, tid: it.id, name: it.name, size: it.size, type: it.type, kind: it.kind });
      const xhr = new XMLHttpRequest();
      xhr.open('POST', `/api/send?${q}`);
      xhr.upload.onprogress = (e) => {
        if (it.state !== 'active') return; // bytes buffered before the receiver connects don't count
        it.bytes = e.loaded;
        it.meter.add(e.loaded);
        schedulePaint();
      };
      xhr.onload = () => {
        if (xhr.status === 200) { it.bytes = it.size; finish(it); }
        else {
          let reason = 'Failed';
          try { reason = JSON.parse(xhr.responseText).reason || reason; } catch {}
          fail(it, reason);
        }
        resolve();
      };
      xhr.onerror = () => { fail(it, it.state === 'active' ? 'Connection lost' : 'Could not send'); resolve(); };
      xhr.onabort = () => { fail(it, 'Cancelled'); resolve(); };
      it.cancel = () => xhr.abort();
      xhr.send(file);
    });
  }

  // ---------- receiving ----------
  async function receive(d) {
    const it = {
      id: d.id, dir: 'in', kind: d.kind, peerId: d.from, peerName: d.fromName,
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
        chunks.push(value);
        it.bytes += value.length;
        it.meter.add(it.bytes);
        schedulePaint();
      }
      if (it.size && it.bytes < it.size) throw new Error('Connection lost');
      it.size = it.bytes;
      it.file = new File(chunks, it.name, { type: it.type });
      it.url = URL.createObjectURL(it.file);
      if (it.kind === 'text') it.text = await it.file.text();
      if (it.type.startsWith('image/')) {
        const th = it.el.querySelector('.thumb');
        if (!th.firstElementChild.classList.contains('dir')) th.firstElementChild.remove();
        th.prepend(h(`<img src="${it.url}" alt="">`));
      }
      finish(it);
    } catch (err) {
      fail(it, ctrl.signal.aborted ? 'Cancelled' : (err.message && err.message !== 'Failed to fetch' ? err.message : 'Connection lost'));
    }
  }

  // ---------- after receive: open / save / share / print / copy ----------
  const isPrintable = (it) => it.type.startsWith('image/') || it.type === 'application/pdf' || /\.pdf$/i.test(it.name) || it.type.startsWith('text/') || it.kind === 'text';
  const isOpenable = (it) => /^(image|video|audio|text)\//.test(it.type) || it.type === 'application/pdf';
  const canShare = (it) => {
    try { return !!(navigator.canShare && navigator.canShare({ files: [it.file] })); } catch { return false; }
  };

  function addReceivedActions(it) {
    const el = it.el;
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
    a.href = it.url;
    a.download = it.name;
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  async function share(it) {
    try {
      await navigator.share({ files: [it.file], title: it.name });
    } catch (e) {
      if (e.name !== 'AbortError') toast('Sharing isn’t available here — try Save instead');
    }
  }

  function flashBtn(b, label) {
    const span = b.querySelector('span');
    const old = span.textContent;
    span.textContent = label;
    setTimeout(() => (span.textContent = old), 1400);
  }

  async function copyText(text, b) {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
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
    } catch {
      flashBtn(b, 'Couldn’t copy');
    }
  }

  async function printItem(it) {
    const isPdf = it.type === 'application/pdf' || /\.pdf$/i.test(it.name);
    if (!isPdf && !it.type.startsWith('image/') && it.text == null) it.text = await it.file.text();
    const frame = document.createElement('iframe');
    frame.setAttribute('aria-hidden', 'true');
    Object.assign(frame.style, { position: 'fixed', right: '0', bottom: '0', width: '1px', height: '1px', border: '0', opacity: '0' });
    const go = () => {
      setTimeout(() => {
        try { frame.contentWindow.focus(); frame.contentWindow.print(); }
        catch { window.open(it.url, '_blank'); }
      }, isPdf ? 600 : 250);
      setTimeout(() => frame.remove(), 60_000);
    };
    frame.onload = go;
    if (isPdf) {
      frame.src = it.url;
    } else {
      let body;
      if (it.type.startsWith('image/')) body = `<img src="${it.url}">`;
      else body = `<pre>${esc(it.text ?? '')}</pre>`;
      frame.srcdoc = `<!doctype html><html><head><title>${esc(it.name)}</title><style>
        @page { margin: 12mm; }
        html, body { margin: 0; height: 100%; }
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
    toastTimer = setTimeout(() => t.classList.remove('show'), 3200);
  }

  // ---------- bottom sheet (swipe down to dismiss) ----------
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
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeSheet(); });

  // The sheet follows your finger 1:1; its content stays put while you drag.
  (() => {
    let startY = 0, lastY = 0, lastT = 0, vel = 0, dragging = false, pending = false, pid = null, moved = false;
    sheet.addEventListener('pointerdown', (e) => {
      if (!sheetOpen || e.button > 0) return;
      if (e.target.closest('textarea, input')) return;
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
      const y = dy > 0 ? dy : -Math.pow(-dy, 0.6); // resist pulling up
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
    // Swallow the click that ends a drag so buttons don't fire
    sheet.addEventListener('click', (e) => { if (moved) { e.stopPropagation(); e.preventDefault(); moved = false; } }, true);
  })();

  // Send options sheet
  let sendTarget = null;
  function openSendSheet(peerId) {
    const p = peers.find((x) => x.id === peerId);
    if (!p) return;
    sendTarget = peerId;
    openSheet(`
      <h3>Send to ${esc(p.name)}</h3>
      <p class="sub">${esc(p.os || '')}</p>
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
    const p = peers.find((x) => x.id === peerId);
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
      const blob = new File([ta.value], 'Message.txt', { type: 'text/plain' });
      closeSheet();
      sendFiles(peerId, [blob], 'text');
    };
  }

  for (const id of ['#pickMedia', '#pickFiles']) {
    $(id).addEventListener('change', (e) => {
      const files = [...e.target.files];
      e.target.value = '';
      if (sendTarget && files.length) sendFiles(sendTarget, files);
    });
  }

  // Rename
  $('#meBtn').addEventListener('click', () => {
    openSheet(`
      <h3>Name this device</h3>
      <p class="sub">This is what other devices will see.</p>
      <input type="text" id="nameIn" maxlength="40" autocomplete="off" />
      <button class="btn" id="saveName" type="button">Save</button>`);
    const inp = $('#nameIn');
    inp.value = myName;
    setTimeout(() => { inp.focus(); inp.select(); }, 350);
    const saveName = () => {
      const v = inp.value.trim().slice(0, 40);
      if (v && v !== myName) {
        myName = v;
        store.set('qt-name', v);
        $('#meName').textContent = v;
        fetch(`/api/rename?${new URLSearchParams({ id: myId, name: v })}`, { method: 'POST' })
          .catch(() => {})
          .finally(() => connect()); // reconnect so the new name sticks after any reconnects too
      }
      closeSheet();
    };
    $('#saveName').onclick = saveName;
    inp.onkeydown = (e) => { if (e.key === 'Enter') saveName(); };
  });

  // Add device (QR)
  $('#addDeviceBtn').addEventListener('click', async () => {
    let url = location.origin;
    const local = /^(localhost|127\.|\[::1\])/.test(location.hostname);
    if (local) {
      if (!lanUrls.length) {
        try { lanUrls = (await (await fetch('/api/info')).json()).urls || []; } catch {}
      }
      url = lanUrls[0] || url;
    }
    let qrSvg = '';
    try {
      const qr = qrcode(0, 'M');
      qr.addData(url);
      qr.make();
      qrSvg = qr.createSvgTag({ cellSize: 6, margin: 0, scalable: true });
    } catch {}
    openSheet(`
      <h3>Add a device</h3>
      <p class="sub">Scan with your phone’s camera — it must be on the same Wi‑Fi.</p>
      <div class="qr">${qrSvg}</div>
      <div class="url">${esc(url)}</div>
      ${lanUrls.length > 1 ? `<p class="sub" style="margin:8px 0 0">Not working? Try ${lanUrls.slice(1).map(esc).join(' or ')}</p>` : ''}
      <button class="btn ghost" id="copyUrl" type="button"><span>Copy link</span></button>`);
    $('#copyUrl').onclick = (e) => copyText(url, e.currentTarget);
  });

  // ---------- drag & drop (desktop) ----------
  let dropTargetId = null, dragDepth = 0;
  const drop = $('#drop');
  function updateDropLabel() {
    const p = peers.find((x) => x.id === dropTargetId) || (peers.length === 1 ? peers[0] : null);
    $('#dropTarget').textContent = p ? `to ${p.name}` : peers.length ? 'onto a device' : 'No devices found yet';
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
    if (!e.target.closest?.('.peer')) {
      if (dropTargetId) { peerEls.get(dropTargetId)?.classList.remove('drop-over'); dropTargetId = null; updateDropLabel(); }
    }
  });
  window.addEventListener('drop', (e) => {
    e.preventDefault();
    dragDepth = 0;
    drop.classList.remove('on');
    for (const el of peerEls.values()) el.classList.remove('drop-over');
    const files = [...(e.dataTransfer?.files || [])];
    const target = dropTargetId || (peers.length === 1 ? peers[0].id : null);
    dropTargetId = null;
    if (!files.length) return;
    if (!target) return toast(peers.length ? 'Drop the files onto a device' : 'No devices found yet');
    sendFiles(target, files);
  });

  // Paste to send (desktop, when exactly one device is around)
  window.addEventListener('paste', (e) => {
    if (sheetOpen || peers.length !== 1) return;
    const files = [...(e.clipboardData?.files || [])];
    if (files.length) return sendFiles(peers[0].id, files);
    const text = e.clipboardData?.getData('text');
    if (text) sendFiles(peers[0].id, [new File([text], 'Message.txt', { type: 'text/plain' })], 'text');
  });

  // Keep the radar alive when coming back to the tab
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && (!es || es.readyState === 2)) connect();
  });
  window.addEventListener('beforeunload', (e) => {
    for (const it of activity.values()) {
      if (it.state === 'active' || it.state === 'waiting') { e.preventDefault(); e.returnValue = ''; return; }
    }
  });

  connect();
})();
