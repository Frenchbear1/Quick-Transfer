// Quick Transfer — Inbox Worker for Cloudflare
// ------------------------------------------------------------
// Paste this whole file into a Cloudflare Worker (see SETUP.md).
// It needs two things set up in the Cloudflare dashboard:
//   1. An R2 bucket binding named   BUCKET
//   2. A secret named               AUTH_TOKEN   (Quick Transfer shows you the value)
//
// Optional plain-text variables:
//   TTL_DAYS  – delete files nobody accepted after this many days (default 7)
//   CAP_GB    – max total size waiting in the inbox (default 9.5)
//
// Files sent from the Quick Transfer app are encrypted on the sending device,
// so this Worker (and Cloudflare) only ever see scrambled bytes.

const VERSION = 1;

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

async function usedBytes(env) {
  const items = await listAll(env.BUCKET, 'items/');
  return items.reduce((n, o) => n + o.size, 0);
}

function limits(env) {
  const ttlDays = Number(env.TTL_DAYS) > 0 ? Number(env.TTL_DAYS) : 7;
  const capBytes = Math.floor((Number(env.CAP_GB) > 0 ? Number(env.CAP_GB) : 9.5) * 1024 ** 3);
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

        const [items, receipts, devices] = await Promise.all([
          listAll(B, 'items/'), listAll(B, 'receipts/'), listAll(B, 'devices/'),
        ]);

        // Clean up anything past its time (deletes are free in R2)
        const ttl = ttlDays * 86400_000;
        const stale = [];
        for (const o of items) if (now - Number(o.customMetadata?.created || 0) > ttl) stale.push(o.key);
        for (const o of receipts) if (now - Number(o.customMetadata?.at || 0) > ttl) stale.push(o.key);
        for (const o of devices) if (now - Number(o.customMetadata?.seen || 0) > 60 * 86400_000) stale.push(o.key);
        for (let i = 0; i < stale.length; i += 1000) await B.delete(stale.slice(i, i + 1000));
        const gone = new Set(stale);

        const live = items.filter((o) => !gone.has(o.key));
        return json({
          now,
          ttlDays,
          capBytes,
          usedBytes: live.reduce((n, o) => n + o.size, 0),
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
        const size = Number(b.stored) || 0;
        if ((await usedBytes(env)) + size > capBytes) return json({ error: 'Inbox is full — accept or decline some files first.' }, 507);
        const id = newId();
        const up = await B.createMultipartUpload(`items/${id}`, {
          customMetadata: {
            to: clip(b.to, 60), from: clip(b.from, 60), enc: b.enc ? '1' : '0',
            meta: clip(b.meta, 1500), size: String(Number(b.size) || 0), created: String(Date.now()),
          },
        });
        return json({ id, uploadId: up.uploadId });
      }

      if (path === '/upload/part' && request.method === 'PUT') {
        const id = clip(url.searchParams.get('id'), 80);
        const n = Number(url.searchParams.get('n'));
        const up = B.resumeMultipartUpload(`items/${id}`, url.searchParams.get('uploadId'));
        const part = await up.uploadPart(n, await request.arrayBuffer());
        return json(part);
      }

      if (path === '/upload/complete' && request.method === 'POST') {
        const b = await request.json();
        const up = B.resumeMultipartUpload(`items/${clip(b.id, 80)}`, b.uploadId);
        await up.complete(b.parts);
        return json({ ok: true });
      }

      if (path === '/upload/abort' && request.method === 'POST') {
        const b = await request.json();
        try { await B.resumeMultipartUpload(`items/${clip(b.id, 80)}`, b.uploadId).abort(); } catch {}
        return json({ ok: true });
      }

      // ---- simple one-shot upload (used by the iPhone Shortcut; not encrypted) ----
      if (path === '/shortcut' && (request.method === 'PUT' || request.method === 'POST')) {
        const body = await request.arrayBuffer();
        if ((await usedBytes(env)) + body.byteLength > capBytes) return json({ error: 'Inbox is full' }, 507);
        const id = newId();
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
