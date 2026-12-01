/* Quick Transfer — Direct mode.
   Two browsers connect straight to each other (WebRTC). Your Cloudflare Worker only
   passes a few KB of "how to reach me" info between them; files never touch it.
   On the same Wi‑Fi this runs at Wi‑Fi speed. Data is encrypted in transit (DTLS). */
(() => {
  'use strict';

  const PIECE = 60_000;               // bytes per data-channel message (safe across browsers)
  const READ = 4 * 1024 * 1024;       // read the file 4 MB at a time
  const HIGH_WATER = 8 * 1024 * 1024; // pause sending when this much is queued
  const LOW_WATER = 2 * 1024 * 1024;
  const ICE = [{ urls: 'stun:stun.cloudflare.com:3478' }, { urls: 'stun:stun.l.google.com:19302' }];

  let me = null;      // { id, name }
  let api = null;     // (path, opts) => Promise<json>
  let onIncoming = null;
  let after = 0;
  const seen = new Set();
  const sessions = new Map(); // sid -> { on(msg) }
  let timer = null, busyUntil = 0, running = false;

  const supported = () => typeof RTCPeerConnection === 'function';
  const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2) + Date.now().toString(36));
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  function signal(to, msg) {
    return api('/signal', { method: 'POST', body: { to, msg: { ...msg, from: me.id } } });
  }

  // ---------- mailbox polling ----------
  async function poll() {
    if (!running) return;
    try {
      const d = await api(`/signal?me=${encodeURIComponent(me.id)}&after=${after}`);
      for (const m of d.msgs || []) {
        after = Math.max(after, m.at - 1);
        if (seen.has(m.mid)) continue;
        seen.add(m.mid);
        // Senders give up after ~7s without an answer, so an older offer is stale — ignore it
        if (m.type === 'offer') { if (!d.now || d.now - m.at < 6500) handleOffer(m); }
        else sessions.get(m.sid)?.on(m);
      }
      if (seen.size > 500) seen.clear();
    } catch {}
    schedule();
  }

  function schedule() {
    clearTimeout(timer);
    if (!running) return;
    const busy = Date.now() < busyUntil || sessions.size > 0;
    const ms = busy ? 700 : document.visibilityState === 'visible' ? 2500 : 15000;
    timer = setTimeout(poll, ms);
  }
  const hurry = (ms = 20000) => { busyUntil = Math.max(busyUntil, Date.now() + ms); schedule(); };

  function start(opts) {
    me = opts.me; api = opts.api; onIncoming = opts.onIncoming;
    after = Date.now() - 30_000;
    if (running) return;
    running = true;
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { clearTimeout(timer); poll(); } });
    poll();
  }
  function stop() { running = false; clearTimeout(timer); }

  function iceDone(pc, ms = 2500) {
    if (pc.iceGatheringState === 'complete') return Promise.resolve();
    return new Promise((res) => {
      const t = setTimeout(res, ms);
      pc.addEventListener('icegatheringstatechange', () => { if (pc.iceGatheringState === 'complete') { clearTimeout(t); res(); } });
    });
  }

  function waitFor(sess, types, ms) {
    return new Promise((res, rej) => {
      const t = setTimeout(() => { sess.waiter = null; rej(Object.assign(new Error('timeout'), { code: 'timeout' })); }, ms);
      sess.waiter = (m) => { if (types.includes(m.type)) { clearTimeout(t); sess.waiter = null; res(m); return true; } return false; };
      // a message may already be queued
      const i = sess.queue.findIndex((m) => types.includes(m.type));
      if (i >= 0) { clearTimeout(t); sess.waiter = null; res(sess.queue.splice(i, 1)[0]); }
    });
  }
  function newSession(sid) {
    const sess = { queue: [], waiter: null, on(m) { if (!(sess.waiter && sess.waiter(m))) sess.queue.push(m); } };
    sessions.set(sid, sess);
    return sess;
  }

  // Which route did the connection take? 'local' = same network, 'internet' = out and back
  async function route(pc) {
    try {
      const stats = await pc.getStats();
      let pair = null;
      stats.forEach((r) => { if (r.type === 'transport' && r.selectedCandidatePairId) pair = stats.get(r.selectedCandidatePairId); });
      if (!pair) stats.forEach((r) => { if (r.type === 'candidate-pair' && r.nominated && r.state === 'succeeded') pair = r; });
      if (!pair) return '';
      const l = stats.get(pair.localCandidateId), rm = stats.get(pair.remoteCandidateId);
      const t = [l?.candidateType, rm?.candidateType];
      if (t.includes('relay')) return 'relay';
      return t.every((x) => x === 'host') ? 'local' : 'internet';
    } catch { return ''; }
  }

  function openChannel(dc, ms) {
    if (dc.readyState === 'open') return Promise.resolve();
    return new Promise((res, rej) => {
      const t = setTimeout(() => rej(Object.assign(new Error('Could not connect directly'), { code: 'noconnect' })), ms);
      dc.addEventListener('open', () => { clearTimeout(t); res(); });
      dc.addEventListener('close', () => { clearTimeout(t); rej(Object.assign(new Error('Could not connect directly'), { code: 'noconnect' })); });
    });
  }

  /**
   * Send files straight to a device.
   * cb: { ringing(), started(i), progress(i, bytes), fileDone(i), signal }
   * Rejects with err.code: 'fallback' (couldn't reach — use the inbox), 'declined', 'cancelled', 'lost'
   */
  async function send(peer, files, cb = {}) {
    const sid = uid();
    const sess = newSession(sid);
    hurry(30_000);
    const pc = new RTCPeerConnection({ iceServers: ICE });
    const dc = pc.createDataChannel('qt', { ordered: true });
    dc.binaryType = 'arraybuffer';
    dc.bufferedAmountLowThreshold = LOW_WATER;
    let anyBytes = false;
    const cleanup = () => { sessions.delete(sid); try { dc.close(); } catch {} try { pc.close(); } catch {} };
    const fallback = (msg) => Object.assign(new Error(msg || 'Not reachable directly'), { code: 'fallback' });
    const abort = () => { signal(peer.id, { type: 'cancel', sid }).catch(() => {}); cleanup(); };
    if (cb.signal) cb.signal.addEventListener('abort', abort, { once: true });

    try {
      await pc.setLocalDescription(await pc.createOffer());
      await iceDone(pc);
      await signal(peer.id, {
        type: 'offer', sid, fromName: me.name, sdp: pc.localDescription.sdp,
        files: files.map((f) => ({ name: f.name, size: f.size, type: f.type || 'application/octet-stream', kind: f.kind || 'file' })),
      });

      // The other device says "ringing" as soon as it sees the offer. No ring = it's not open right now.
      let m = await waitFor(sess, ['ring', 'answer', 'decline'], 7000).catch(() => { throw fallback(); });
      if (m.type === 'ring') {
        cb.ringing && cb.ringing();
        hurry(130_000);
        m = await waitFor(sess, ['answer', 'decline'], 120_000).catch(() => { throw fallback('No answer'); });
      }
      if (m.type === 'decline') throw Object.assign(new Error('Declined'), { code: 'declined' });

      await pc.setRemoteDescription({ type: 'answer', sdp: m.sdp });
      await openChannel(dc, 12_000).catch(() => { throw fallback(); });
      route(pc).then((r) => cb.route && cb.route(r));

      // Acks from the receiver arrive on the channel
      const acks = new Map();
      dc.onmessage = (e) => { if (typeof e.data === 'string') { const j = JSON.parse(e.data); if (j.t === 'ack') acks.get(j.i)?.(); } };
      const drained = () => new Promise((r) => { if (dc.bufferedAmount <= LOW_WATER) r(); else dc.addEventListener('bufferedamountlow', r, { once: true }); });

      for (let i = 0; i < files.length; i++) {
        const f = files[i];
        const acked = new Promise((r) => acks.set(i, r));
        dc.send(JSON.stringify({ t: 'start', i }));
        cb.started && cb.started(i);
        let sent = 0;
        for (let off = 0; off < f.size; off += READ) {
          const buf = await f.slice(off, Math.min(f.size, off + READ)).arrayBuffer();
          for (let p = 0; p < buf.byteLength; p += PIECE) {
            if (dc.readyState !== 'open') throw Object.assign(new Error(anyBytes ? 'Connection lost' : 'Could not connect directly'), { code: anyBytes ? 'lost' : 'fallback' });
            if (dc.bufferedAmount > HIGH_WATER) await drained();
            dc.send(buf.slice(p, Math.min(buf.byteLength, p + PIECE)));
            anyBytes = true;
            sent += Math.min(PIECE, buf.byteLength - p);
            // what has actually left this device = sent - still queued
            cb.progress && cb.progress(i, Math.max(0, sent - dc.bufferedAmount));
          }
        }
        dc.send(JSON.stringify({ t: 'end', i }));
        // keep the progress bar honest while the queue drains
        while (dc.bufferedAmount > 0 && dc.readyState === 'open') { cb.progress && cb.progress(i, f.size - dc.bufferedAmount); await sleep(80); }
        await Promise.race([acked, sleep(60_000).then(() => { throw Object.assign(new Error('Connection lost'), { code: 'lost' }); })]);
        cb.fileDone && cb.fileDone(i);
      }
      dc.send(JSON.stringify({ t: 'bye' }));
      await sleep(300);
    } catch (e) {
      if (cb.signal && cb.signal.aborted) throw Object.assign(new Error('Cancelled'), { code: 'cancelled' });
      if (e.code === 'declined') throw e;
      if (anyBytes && e.code !== 'fallback') throw Object.assign(e, { code: 'lost' });
      if (!e.code) e.code = anyBytes ? 'lost' : 'fallback';
      // tell the other side to forget this attempt (we're switching to the inbox)
      if (e.code === 'fallback') signal(peer.id, { type: 'cancel', sid }).catch(() => {});
      throw e;
    } finally {
      if (cb.signal) cb.signal.removeEventListener('abort', abort);
      cleanup();
    }
  }

  // ---------- receiving ----------
  function handleOffer(m) {
    const sess = newSession(m.sid);
    signal(m.from, { type: 'ring', sid: m.sid }).catch(() => {});
    let settled = false;
    let pc = null;

    const offer = {
      sid: m.sid, from: m.from, fromName: m.fromName || 'Device', files: m.files || [],
      decline() {
        if (settled) return; settled = true;
        sessions.delete(m.sid);
        signal(m.from, { type: 'decline', sid: m.sid }).catch(() => {});
      },
      /** cb: { started(i), progress(i, bytes), fileDone(i, chunks), done(), failed(err) } */
      async accept(cb = {}) {
        if (settled) return; settled = true;
        hurry(30_000);
        pc = new RTCPeerConnection({ iceServers: ICE });
        let finished = false;
        const files = offer.files;
        const fail = (msg) => { if (finished) return; finished = true; cb.failed && cb.failed(new Error(msg)); cleanup(); };
        const cleanup = () => { sessions.delete(m.sid); try { pc.close(); } catch {} };
        sess.on = (x) => { if (x.type === 'cancel') fail('Cancelled by sender'); };
        pc.ondatachannel = (e) => {
          const dc = e.channel;
          dc.binaryType = 'arraybuffer';
          let cur = -1, chunks = [], got = 0;
          dc.onmessage = (ev) => {
            if (typeof ev.data !== 'string') {
              chunks.push(new Uint8Array(ev.data)); got += ev.data.byteLength;
              cb.progress && cb.progress(cur, got);
              return;
            }
            const j = JSON.parse(ev.data);
            if (j.t === 'start') { cur = j.i; chunks = []; got = 0; cb.started && cb.started(cur); }
            else if (j.t === 'end') {
              if (got < (files[cur]?.size || 0)) return fail('Connection lost');
              cb.fileDone && cb.fileDone(cur, chunks);
              dc.send(JSON.stringify({ t: 'ack', i: cur }));
              chunks = [];
            } else if (j.t === 'bye') { finished = true; cb.done && cb.done(); setTimeout(cleanup, 500); }
          };
          dc.onclose = () => { if (!finished) fail('Connection lost'); };
          dc.onopen = () => route(pc).then((r) => cb.route && cb.route(r));
          if (dc.readyState === 'open') route(pc).then((r) => cb.route && cb.route(r));
        };
        try {
          await pc.setRemoteDescription({ type: 'offer', sdp: m.sdp });
          await pc.setLocalDescription(await pc.createAnswer());
          await iceDone(pc);
          await signal(m.from, { type: 'answer', sid: m.sid, sdp: pc.localDescription.sdp });
          setTimeout(() => { if (!finished && pc.connectionState !== 'connected') fail('Could not connect directly'); }, 20_000);
        } catch (e) { fail(e.message || 'Could not connect directly'); }
      },
    };
    sess.on = (x) => { if (x.type === 'cancel' && !settled) { settled = true; sessions.delete(m.sid); onIncoming && onIncoming.cancelled && onIncoming.cancelled(m.sid); } };
    onIncoming && onIncoming.offer(offer);
  }

  window.Direct = { supported, start, stop, send };
})();
