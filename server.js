// Quick Transfer — local network file sharing.
// Run on your computer:  node server.js
// Then open the printed address on any device on the same Wi-Fi.
// No dependencies needed.

const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');

const PORT = Number(process.env.PORT) || 4747;
const PUBLIC_DIR = path.join(__dirname, 'public');
const ACCEPT_TIMEOUT_MS = 60_000;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.ico': 'image/x-icon',
};

/** id -> { id, name, type, res } */
const clients = new Map();
/** id -> transfer */
const transfers = new Map();

// ---------- helpers ----------

function lanAddresses() {
  const out = [];
  for (const [name, list] of Object.entries(os.networkInterfaces())) {
    for (const a of list || []) {
      if (a.family !== 'IPv4' || a.internal) continue;
      // Skip common virtual adapters (WSL, Hyper-V, VirtualBox, Docker)
      if (/vEthernet|VirtualBox|VMware|docker|br-|veth|WSL/i.test(name)) continue;
      out.push(a.address);
    }
  }
  // Prefer typical home-network ranges first
  const rank = (ip) => (ip.startsWith('192.168.') ? 0 : ip.startsWith('10.') ? 1 : 2);
  return out.sort((a, b) => rank(a) - rank(b));
}

function clean(str, max = 60) {
  return String(str || '').replace(/[\u0000-\u001f]/g, '').slice(0, max);
}

function send(res, status, body, headers = {}) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', ...headers });
  res.end(typeof body === 'string' ? body : JSON.stringify(body));
}

function sse(client, event, data) {
  if (!client || client.res.writableEnded) return;
  client.res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}

function peerList() {
  return [...clients.values()].map(({ id, name, type, os }) => ({ id, name, type, os }));
}

function broadcastPeers() {
  const peers = peerList();
  for (const c of clients.values()) sse(c, 'peers', peers);
}

function endTransfer(t, reason) {
  if (t.done) return;
  t.done = true;
  clearTimeout(t.timer);
  transfers.delete(t.id);
  if (reason) {
    // Let both sides know it didn't finish
    sse(clients.get(t.to), 'cancelled', { id: t.id, reason });
    sse(clients.get(t.from), 'cancelled', { id: t.id, reason });
    if (t.recvRes && !t.recvRes.writableEnded) t.recvRes.destroy();
    if (!t.senderRes.writableEnded) {
      send(t.senderRes, 410, { ok: false, reason }, { Connection: 'close' });
    }
    t.senderReq.unpipe?.();
    t.senderReq.resume();
  }
}

// ---------- routes ----------

function handleEvents(req, res, url) {
  const id = clean(url.searchParams.get('id'), 40);
  if (!id) return send(res, 400, { error: 'missing id' });

  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  res.write('retry: 2000\n\n');

  const client = {
    id,
    name: clean(url.searchParams.get('name')) || 'Device',
    type: clean(url.searchParams.get('type'), 20) || 'desktop',
    os: clean(url.searchParams.get('os'), 20),
    res,
  };
  const old = clients.get(id);
  if (old && old.res !== res) old.res.end();
  clients.set(id, client);
  sse(client, 'hello', { id, urls: lanAddresses().map((ip) => `http://${ip}:${PORT}`) });
  broadcastPeers();

  const ping = setInterval(() => res.write(': ping\n\n'), 15_000);
  req.on('close', () => {
    clearInterval(ping);
    if (clients.get(id) === client) {
      clients.delete(id);
      broadcastPeers();
      // Cancel anything that was heading to or from this device
      for (const t of transfers.values()) {
        if (t.to === id || t.from === id) endTransfer(t, 'Device disconnected');
      }
    }
  });
}

function handleRename(req, res, url) {
  const c = clients.get(clean(url.searchParams.get('id'), 40));
  if (!c) return send(res, 404, { error: 'unknown device' });
  c.name = clean(url.searchParams.get('name')) || c.name;
  broadcastPeers();
  send(res, 200, { ok: true });
}

// Sender streams the file body here. We hold it until the receiver connects,
// then pipe the bytes straight through (nothing is stored on disk).
function handleSend(req, res, url) {
  const p = url.searchParams;
  const from = clean(p.get('from'), 40);
  const to = clean(p.get('to'), 40);
  const target = clients.get(to);
  if (!target) {
    req.resume();
    return send(res, 404, { ok: false, reason: 'Device is no longer available' }, { Connection: 'close' });
  }

  const t = {
    id: clean(p.get('tid'), 40) || crypto.randomUUID(),
    from,
    to,
    name: clean(p.get('name'), 200) || 'file',
    size: Number(req.headers['content-length']) || Number(p.get('size')) || 0,
    mime: clean(p.get('type'), 100) || 'application/octet-stream',
    senderReq: req,
    senderRes: res,
    recvRes: null,
    done: false,
  };
  transfers.set(t.id, t);
  req.pause();

  const sender = clients.get(from);
  sse(target, 'incoming', {
    id: t.id,
    from,
    fromName: sender ? sender.name : 'Someone',
    fromType: sender ? sender.type : 'desktop',
    kind: clean(p.get('kind'), 10) || 'file',
    name: t.name,
    size: t.size,
    type: t.mime,
  });

  t.timer = setTimeout(() => endTransfer(t, 'Receiver did not respond'), ACCEPT_TIMEOUT_MS);

  req.on('aborted', () => endTransfer(t, 'Sender cancelled'));
  res.on('close', () => {
    if (!t.done && !res.writableEnded) endTransfer(t, 'Sender cancelled');
  });
}

function handleReceive(req, res, id) {
  const t = transfers.get(id);
  if (!t || t.recvRes) return send(res, 404, { error: 'transfer not found' });
  clearTimeout(t.timer);
  t.recvRes = res;

  const headers = {
    'Content-Type': t.mime,
    'Cache-Control': 'no-store',
    'X-File-Name': encodeURIComponent(t.name),
  };
  if (t.size) headers['Content-Length'] = t.size;
  res.writeHead(200, headers);

  sse(clients.get(t.from), 'accepted', { id: t.id });

  t.senderReq.pipe(res);
  t.senderReq.on('end', () => {
    if (t.done) return;
    t.done = true;
    transfers.delete(t.id);
    send(t.senderRes, 200, { ok: true });
  });
  res.on('close', () => {
    if (!t.done) endTransfer(t, 'Receiver cancelled');
  });
}

function handleDecline(req, res, id) {
  const t = transfers.get(id);
  if (t) endTransfer(t, 'Declined');
  send(res, 200, { ok: true });
}

function serveStatic(req, res, url) {
  let rel = decodeURIComponent(url.pathname);
  if (rel === '/') rel = '/index.html';
  const file = path.normalize(path.join(PUBLIC_DIR, rel));
  if (!file.startsWith(PUBLIC_DIR)) return send(res, 403, { error: 'forbidden' });
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) return send(res, 404, { error: 'not found' });
    res.writeHead(200, {
      'Content-Type': MIME[path.extname(file)] || 'application/octet-stream',
      'Content-Length': st.size,
      'Cache-Control': 'no-cache',
    });
    fs.createReadStream(file).pipe(res);
  });
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  const p = url.pathname;
  try {
    if (p === '/api/events' && req.method === 'GET') return handleEvents(req, res, url);
    if (p === '/api/rename' && req.method === 'POST') return handleRename(req, res, url);
    if (p === '/api/send' && req.method === 'POST') return handleSend(req, res, url);
    if (p.startsWith('/api/recv/') && req.method === 'GET') return handleReceive(req, res, p.slice(10));
    if (p.startsWith('/api/decline/') && req.method === 'POST') return handleDecline(req, res, p.slice(13));
    if (p === '/api/info') {
      return send(res, 200, { port: PORT, urls: lanAddresses().map((ip) => `http://${ip}:${PORT}`) });
    }
    if (req.method === 'GET') return serveStatic(req, res, url);
    send(res, 405, { error: 'method not allowed' });
  } catch (e) {
    console.error(e);
    if (!res.headersSent) send(res, 500, { error: 'server error' });
  }
});

// Big files can take a while — don't let Node time the upload out.
server.requestTimeout = 0;
server.timeout = 0;
server.keepAliveTimeout = 65_000;

server.listen(PORT, '0.0.0.0', () => {
  const urls = lanAddresses();
  console.log('\n  ⚡ Quick Transfer is running\n');
  console.log(`  This computer:   http://localhost:${PORT}`);
  for (const ip of urls) console.log(`  On your phone:   http://${ip}:${PORT}`);
  console.log('\n  Keep this window open while you share. Press Ctrl+C to stop.\n');
});
