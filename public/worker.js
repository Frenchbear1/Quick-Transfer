// Quick Transfer — Inbox Worker for Cloudflare
// ------------------------------------------------------------
// Paste this whole file into a Cloudflare Worker (see SETUP.md).
// It needs two things set up in the Cloudflare dashboard:
//   1. An R2 bucket binding named   BUCKET
//   2. A secret named               AUTH_TOKEN   (Quick Transfer shows you the value)
//
// Optional plain-text variables:
//   TTL_DAYS  – delete files nobody accepted after this many days (default 7)
//   CAP_GB    – max total size in the inbox (default and maximum: 9.5)
//
// Storage hard limit: the inbox can never hold more than 9.5 GB (decimal,
// 9,500,000,000 bytes) — safely under Cloudflare's free 10 GB. Space is
// reserved *before* each upload starts, so several uploads at once can't
// add up past the limit, and no upload can grow beyond what it reserved.
//
// Files sent from the Quick Transfer app are encrypted on the sending device,
// so this Worker (and Cloudflare) only ever see scrambled bytes.

const VERSION = 3;
const SIGNAL_TTL = 90_000;                // direct-connection messages live 90s
const HARD_CAP = 9_500_000_000;          // bytes — never more than this, whatever CAP_GB says
const MAX_PART = 8 * 1024 * 1024 + 28;    // one encrypted 8 MiB chunk
const RESERVE_TTL = 24 * 3600_000;        // abandoned uploads are cleaned up after a day

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, OPTIONS',
  'Access-Control-Allow-Headers': 'Authorization, Content-Type',
  'Access-Control-Max-Age': '86400',
};

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json', ...CORS } });

function sameString(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

// Shortcuts and some tools send generic types — let the receiving app sniff the real one
const cleanType = (t) => (!t || /x-www-form-urlencoded|multipart\/|octet-stream/i.test(t) ? 'application/octet-stream' : t.split(';')[0].trim());
const clip = (s, n = 200) => String(s ?? '').slice(0, n);
const newId = () => Date.now().toString(36) + '-' + crypto.randomUUID().slice(0, 8);

async function listAll(bucket, prefix) {
  const out = [];
  let cursor;
  do {
    const page = await bucket.list({ prefix, cursor, include: ['customMetadata'], limit: 1000 });
    out.push(...page.objects);
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);
  return out;
}

// Everything that takes (or may soon take) space: finished files + reserved uploads
async function usage(env) {
  const [items, res] = await Promise.all([listAll(env.BUCKET, 'items/'), listAll(env.BUCKET, 'uploads/')]);
  const used = items.reduce((n, o) => n + o.size, 0);
  const reserved = res.reduce((n, o) => n + (Number(o.customMetadata?.size) || 0), 0);
  return { used, reserved, total: used + reserved };
}

const gb = (b) => (b >= 1e9 ? `${(b / 1e9).toFixed(2)} GB` : `${Math.round(b / 1e6)} MB`);

// Reserve space first, then check. If two uploads race, each sees the other's
// reservation, so the total can never pass the cap (at worst both are refused).
async function reserve(env, id, size, extra = {}) {
  const { capBytes } = limits(env);
  if (!(size >= 0) || size > capBytes) return { ok: false, error: `That file is bigger than your whole inbox (${gb(capBytes)}).` };
  await env.BUCKET.put(`uploads/${id}`, '', { customMetadata: { size: String(size), created: String(Date.now()), ...extra } });
  const u = await usage(env);
  if (u.total > capBytes) {
    await env.BUCKET.delete(`uploads/${id}`);
    const free = Math.max(0, capBytes - (u.total - size));
    return { ok: false, error: `Inbox is full — only ${gb(free)} free. Accept or decline some files first.` };
  }
  return { ok: true };
}

function limits(env) {
  const ttlDays = Number(env.TTL_DAYS) > 0 ? Number(env.TTL_DAYS) : 7;
  const capBytes = Math.min(HARD_CAP, Math.floor((Number(env.CAP_GB) > 0 ? Number(env.CAP_GB) : 9.5) * 1e9));
  return { ttlDays, capBytes };
}

export default {
  async fetch(request, env) {
    if (request.method === 'OPTIONS') return new Response(null, { headers: CORS });

    if (!env.BUCKET) return json({ error: 'Setup issue: the R2 bucket binding named BUCKET is missing.' }, 500);
    if (!env.AUTH_TOKEN) return json({ error: 'Setup issue: the AUTH_TOKEN secret is missing.' }, 500);

    const auth = request.headers.get('Authorization') || '';
    if (!sameString(auth, `Bearer ${env.AUTH_TOKEN}`)) return json({ error: 'Wrong key — this device is not linked to this inbox.' }, 401);

    const url = new URL(request.url);
    const path = url.pathname.replace(/\/+$/, '') || '/';
    const B = env.BUCKET;
    const { ttlDays, capBytes } = limits(env);

    try {
      // ---- health check ----
      if (path === '/ping') return json({ ok: true, version: VERSION, ttlDays, capBytes });
      if (path === '/usage') return json({ ...(await usage(env)), capBytes, version: VERSION });

      // ---- Direct mode: tiny mailbox per device so two browsers can find each other.
      // Only connection details pass through here (a few KB); files go device-to-device.
      if (path === '/signal' && request.method === 'POST') {
        const b = await request.json();
        const to = clip(b.to, 60);
        if (!to || !b.msg) return json({ error: 'bad signal' }, 400);
        const key = `mbox/${to}`;
        const raw = JSON.stringify(b.msg);
        if (raw.length > 20000) return json({ error: 'signal too big' }, 413);
        for (let tries = 0; tries < 5; tries++) {
          const cur = await B.get(key);
          const now = Date.now();
          let list = [];
          if (cur) { try { list = await cur.json(); } catch {} }
          list = list.filter((m) => now - m.at < SIGNAL_TTL).slice(-40);
          list.push({ ...b.msg, at: now, mid: crypto.randomUUID() });
          const put = await B.put(key, JSON.stringify(list), cur ? { onlyIf: { etagMatches: cur.etag } } : undefined);
          if (put) return json({ ok: true });
        }
        return json({ error: 'busy, try again' }, 503);
      }
      if (path === '/signal' && request.method === 'GET') {
        const obj = await B.get(`mbox/${clip(url.searchParams.get('me'), 60)}`);
        if (!obj) return json({ msgs: [] });
        const after = Number(url.searchParams.get('after')) || 0;
        const now = Date.now();
        let list = [];
        try { list = await obj.json(); } catch {}
        return json({ now, msgs: list.filter((m) => m.at > after && now - m.at < SIGNAL_TTL) });
      }

      // ---- remove a device from the list (it reappears if it opens the app again)
      const dr = path.match(/^\/device\/([\w-]+)\/remove$/);
      if (dr && request.method === 'POST') {
        await B.delete([`devices/${dr[1]}`, `mbox/${dr[1]}`]);
        return json({ ok: true });
      }

      // ---- one call the app makes every so often: devices, incoming, receipts ----
      if (path === '/sync' && request.method === 'POST') {
        const me = await request.json();
        const myId = clip(me.id, 60);
        const now = Date.now();

        if (me.beat && myId) {
          await B.put(`devices/${myId}`, '', {
            customMetadata: { name: clip(me.name, 60), type: clip(me.type, 20), os: clip(me.os, 20), seen: String(now) },
          });
        }

        const [items, receipts, devices, uploads] = await Promise.all([
          listAll(B, 'items/'), listAll(B, 'receipts/'), listAll(B, 'devices/'), listAll(B, 'uploads/'),
        ]);

        // Clean up anything past its time (deletes are free in R2)
        const ttl = ttlDays * 86400_000;
        const stale = [];
        for (const o of items) if (now - Number(o.customMetadata?.created || 0) > ttl) stale.push(o.key);
        for (const o of receipts) if (now - Number(o.customMetadata?.at || 0) > ttl) stale.push(o.key);
        for (const o of devices) if (now - Number(o.customMetadata?.seen || 0) > 60 * 86400_000) stale.push(o.key);
        // Abandoned uploads (tab closed mid-upload): throw away their parts and free the space
        for (const o of uploads) {
          if (now - Number(o.customMetadata?.created || 0) <= RESERVE_TTL) continue;
          const uid = o.customMetadata?.uploadId;
          if (uid) { try { await B.resumeMultipartUpload(`items/${o.key.slice(8)}`, uid).abort(); } catch {} }
          stale.push(o.key);
        }
        for (let i = 0; i < stale.length; i += 1000) await B.delete(stale.slice(i, i + 1000));
        const gone = new Set(stale);

        const live = items.filter((o) => !gone.has(o.key));
        return json({
          now,
          version: VERSION,
          ttlDays,
          capBytes,
          usedBytes: live.reduce((n, o) => n + o.size, 0),
          reservedBytes: uploads.filter((o) => !gone.has(o.key)).reduce((n, o) => n + (Number(o.customMetadata?.size) || 0), 0),
          devices: devices.filter((o) => !gone.has(o.key)).map((o) => ({ id: o.key.slice(8), ...o.customMetadata })),
          incoming: live
            .filter((o) => (o.customMetadata?.to === myId || o.customMetadata?.to === 'any') && o.customMetadata?.from !== myId && o.customMetadata?.skip !== myId)
            .map((o) => ({ id: o.key.slice(6), stored: o.size, ...o.customMetadata })),
          outgoing: live
            .filter((o) => o.customMetadata?.from === myId)
            .map((o) => ({ id: o.key.slice(6) })),
          receipts: receipts
            .filter((o) => !gone.has(o.key) && o.customMetadata?.from === myId)
            .map((o) => ({ id: o.key.slice(9), ...o.customMetadata })),
        });
      }

      // ---- uploads (in parts, so big files work) ----
      if (path === '/upload/start' && request.method === 'POST') {
        const b = await request.json();
        const size = Number(b.stored);
        const id = newId();
        const r = await reserve(env, id, size);
        if (!r.ok) return json({ error: r.error }, 507);
        const up = await B.createMultipartUpload(`items/${id}`, {
          customMetadata: {
            to: clip(b.to, 60), from: clip(b.from, 60), enc: b.enc ? '1' : '0',
            meta: clip(b.meta, 1500), size: String(Number(b.size) || 0), created: String(Date.now()),
          },
        });
        // Remember the upload id so an abandoned upload can be cleaned up later
        await B.put(`uploads/${id}`, '', { customMetadata: { size: String(size), created: String(Date.now()), uploadId: up.uploadId } });
        return json({ id, uploadId: up.uploadId });
      }

      if (path === '/upload/part' && request.method === 'PUT') {
        const id = clip(url.searchParams.get('id'), 80);
        const n = Number(url.searchParams.get('n'));
        const res = await B.head(`uploads/${id}`);
        if (!res) return json({ error: 'This upload expired — please send it again.' }, 410);
        const reserved = Number(res.customMetadata?.size) || 0;
        const declared = Number(request.headers.get('Content-Length'));
        if (declared > MAX_PART) return json({ error: 'Upload part too big' }, 413);
        if (!(n >= 1 && n <= Math.max(1, Math.ceil(reserved / MAX_PART)))) return json({ error: 'Upload is larger than the space it reserved' }, 413);
        const body = await request.arrayBuffer();
        if (body.byteLength > MAX_PART) return json({ error: 'Upload part too big' }, 413);
        const up = B.resumeMultipartUpload(`items/${id}`, url.searchParams.get('uploadId'));
        const part = await up.uploadPart(n, body);
        return json(part);
      }

      if (path === '/upload/complete' && request.method === 'POST') {
        const b = await request.json();
        const id = clip(b.id, 80);
        const res = await B.head(`uploads/${id}`);
        if (!res) return json({ error: 'This upload expired — please send it again.' }, 410);
        const up = B.resumeMultipartUpload(`items/${id}`, b.uploadId);
        const obj = await up.complete(b.parts);
        if (obj.size > (Number(res.customMetadata?.size) || 0)) {
          await B.delete([`items/${id}`, `uploads/${id}`]);
          return json({ error: 'Upload was larger than the space it reserved' }, 413);
        }
        await B.delete(`uploads/${id}`);
        return json({ ok: true });
      }

      if (path === '/upload/abort' && request.method === 'POST') {
        const b = await request.json();
        try { await B.resumeMultipartUpload(`items/${clip(b.id, 80)}`, b.uploadId).abort(); } catch {}
        await B.delete(`uploads/${clip(b.id, 80)}`);
        return json({ ok: true });
      }

      // ---- simple one-shot upload (used by the iPhone Shortcut; not encrypted) ----
      if (path === '/shortcut' && (request.method === 'PUT' || request.method === 'POST')) {
        const declared = Number(request.headers.get('Content-Length'));
        if (declared > 100 * 1024 * 1024) return json({ error: 'Too big for the Shortcut (100 MB max)' }, 413);
        const body = await request.arrayBuffer();
        const id = newId();
        const r = await reserve(env, id, body.byteLength);
        if (!r.ok) return json({ error: r.error }, 507);
        const meta = {
          name: clip(url.searchParams.get('name') || 'Shared file', 200),
          type: clip(url.searchParams.get('type') || cleanType(request.headers.get('Content-Type')), 100),
          fromName: clip(url.searchParams.get('from') || 'iPhone Shortcut', 60),
          kind: 'file',
        };
        await B.put(`items/${id}`, body, {
          customMetadata: {
            to: clip(url.searchParams.get('to') || 'any', 60), from: 'shortcut', skip: clip(url.searchParams.get('skip'), 60), enc: '0',
            meta: JSON.stringify(meta), size: String(body.byteLength), created: String(Date.now()),
          },
        });
        await B.delete(`uploads/${id}`);
        return json({ ok: true, id });
      }

      // ---- download / accept / decline ----
      const m = path.match(/^\/item\/([\w-]+)(?:\/(accept|decline))?$/);
      if (m) {
        const key = `items/${m[1]}`;
        if (!m[2] && request.method === 'GET') {
          const obj = await B.get(key);
          if (!obj) return json({ error: 'This file is no longer in the inbox.' }, 404);
          return new Response(obj.body, {
            headers: { 'Content-Type': 'application/octet-stream', 'Content-Length': String(obj.size), 'Cache-Control': 'no-store', ...CORS },
          });
        }
        if (m[2] && request.method === 'POST') {
          const b = await request.json().catch(() => ({}));
          const head = await B.head(key);
          await B.delete(key);
          if (head && head.customMetadata?.from && head.customMetadata.from !== 'shortcut') {
            await B.put(`receipts/${m[1]}`, '', {
              customMetadata: { from: head.customMetadata.from, status: m[2] === 'accept' ? 'accepted' : 'declined', byName: clip(b.byName, 60), at: String(Date.now()) },
            });
          }
          return json({ ok: true });
        }
      }

      // Sender can take back a file that hasn't been picked up yet
      const c = path.match(/^\/item\/([\w-]+)\/cancel$/);
      if (c && request.method === 'POST') {
        await B.delete(`items/${c[1]}`);
        return json({ ok: true });
      }

      return json({ error: 'Not found' }, 404);
    } catch (e) {
      return json({ error: e && e.message ? e.message : 'Worker error' }, 500);
    }
  },
};
