'use strict';
// test/uj-truck-type-select.test.js — 2026-12-22 · UJ-TRUCK-TYPE-SELECT
// نوع الشاحنة على الطلب بقى قائمة منسدلة (قاعدة محمد: كل حاجة جوه الطلب قائمة)،
// ومعاه تسامح: عرض قديم نوعه «تريلا» (مش في قايمة الـ١٦) بيتقرا ويتعدّل من غير ما نوعه يتمسح أو يترفض.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else console.log('✓ ' + l); };

const H = require('./_ujops');
const { D } = H.boot('tts');
const { server } = require('../server');
const { Readable } = require('node:stream');

const plus = (d) => new Date(Date.now() + d * 864e5).toISOString().slice(0, 10);
const ins = (t, o) => {
  const have = new Set(D.db.prepare('PRAGMA table_info("' + t + '")').all().map((r) => r.name));
  const k = Object.keys(o).filter((x) => have.has(x));
  return D.db.prepare('INSERT INTO "' + t + '" (' + k.map((x) => '"' + x + '"').join(',') + ') VALUES (' + k.map(() => '?').join(',') + ')').run(...k.map((x) => o[x]));
};
ins('parties', { code: 'CD-T', name: 'عميل نوع', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد' });
ins('offers', { code: 'OF-T1', client: 'CD-T', date: plus(1), from_place: 'القاهرة', to_place: 'أسيوط', cargo: 'حديد', tons: 20, trucks_needed: 1, truck_type: 'تريلا', status: 'قيد التسعير', approval: 'معتمد' });
const uid = Number(ins('users', { username: 'ttsadmin', name: 'أدمن نوع', role: 'admin', salt: 's', hash: 'h', active: 1, must_change: 0 }).lastInsertRowid);
const tok = 'tok-tts';
ins('sessions', { token: tok, user_id: uid, expires: new Date(Date.now() + 3600e3).toISOString() });
D.bump();

const call = (method, url, body) => new Promise((resolve) => {
  const payload = body == null ? Buffer.alloc(0) : Buffer.from(JSON.stringify(body));
  const req = Readable.from([payload]);
  req.method = method; req.url = url;
  req.headers = { host: '127.0.0.1', 'x-requested-with': 'app', cookie: 'sid=' + tok, 'content-type': 'application/json', 'content-length': String(payload.length) };
  req.socket = { remoteAddress: '127.0.0.1' };
  const chunks = []; let status = 0;
  const res = {
    statusCode: 200, setHeader: () => {}, getHeader: () => undefined, removeHeader: () => {},
    writeHead: (s) => { status = s; }, write: (c) => { if (c) chunks.push(Buffer.from(c)); return true; },
    end: (c) => { if (c) chunks.push(Buffer.from(c)); resolve({ status: status || res.statusCode, body: Buffer.concat(chunks).toString('utf8') }); },
    on: () => {}, once: () => {}, emit: () => {},
  };
  try { server.emit('request', req, res); } catch (e) { resolve({ status: 0, body: 'THROW ' + e.message }); }
});
const J = (r) => { try { return JSON.parse(r.body); } catch (e) { return {}; } };
const typeNow = () => (D.db.prepare('SELECT truck_type FROM offers WHERE code=?').get('OF-T1') || {}).truck_type;

(async () => {
  const m = J(await call('GET', '/api/meta'));
  const want = (m.lists && m.lists.truck_types) || [];
  let fld = null;
  try { const e = (m.entities && m.entities.offers) || {}; fld = [].concat(...Object.values(e.fields || {})).find((f) => f && f.k === 'truck_type'); } catch (e) { fld = null; }
  ok(!!fld && fld.t === 'select', 'نوع الشاحنة على الطلب قائمة منسدلة', fld && fld.t);
  ok(!!fld && Array.isArray(fld.opts) && fld.opts.length === want.length && want.every((x) => fld.opts.includes(x)), 'وقايمتها نفس أنواع الأسطول (' + want.length + ' نوع)', fld && fld.opts && fld.opts.length);

  const g = J(await call('GET', '/api/offers/OF-T1'));
  ok(String(g.truck_type || '') === 'تريلا', 'عرض قديم نوعه «تريلا» بيتقرا زي ما هو', g.truck_type);

  let r = await call('PUT', '/api/offers/OF-T1', { truck_type: 'تريلا', notes: 'تعديل بسيط' });
  ok(r.status === 200, 'تعديل العرض بقيمته القديمة = ٢٠٠ (مش ٤٠٠)', r.status + ' ' + r.body.slice(0, 140));
  ok(String(typeNow() || '') === 'تريلا', 'والنوع ما اتمسحش ولا اتغيّر', typeNow());

  r = await call('PUT', '/api/offers/OF-T1', { truck_type: 'تريلا ستارة' });
  ok(r.status === 200 && String(typeNow()) === 'تريلا ستارة', 'تغييره لقيمة من القايمة = ٢٠٠ واتحفظ', { s: r.status, v: typeNow() });

  r = await call('PUT', '/api/offers/OF-T1', { truck_type: 'بلا معنى' });
  ok(r.status === 400 && /ليست من القائمة/.test(r.body), 'قيمة جديدة بره القايمة = ٤٠٠', r.status + ' ' + r.body.slice(0, 140));
  ok(String(typeNow()) === 'تريلا ستارة', 'والقيمة المحفوظة ما اتلمستش بعد الرفض', typeNow());

  console.log(fails ? ('\nFAILED=' + fails) : '\nALL PASS');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.log('CRASH ' + (e && e.stack || e)); process.exit(1); });
