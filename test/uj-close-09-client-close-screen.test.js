'use strict';
// test/uj-close-09-client-close-screen.test.js — 2026-12-22 · UJ-CLOSE-09
// «الإقفال مع العميل في تطبيقه — شاشة الرحلة: الحالة والمستندات والموافقة».
// تثبيت — الكود كان مبني قبل البند: التيست بيثبت إن استجابة العميل نفسها فيها s.close
// (الحالة + البنود + المستندات) وإن الموافقة والرفض بينقلوا الحالة فعلًا.
let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else console.log('✓ ' + l); };

const H = require('./_ujops');
const { D } = H.boot('close09');
const { server } = require('../server');
const K = require('../compute');
const { Readable } = require('node:stream');

const ins = (t, o) => { const have = new Set(D.db.prepare('PRAGMA table_info("' + t + '")').all().map((r) => r.name)); const k = Object.keys(o).filter((x) => have.has(x));
  return D.db.prepare('INSERT INTO "' + t + '" (' + k.map((x) => '"' + x + '"').join(',') + ') VALUES (' + k.map(() => '?').join(',') + ')').run(...k.map((x) => o[x])); };
const s0 = H.seed(D);
const uid = Number(ins('users', { username: 'c9client', name: 'عميل إقفال', role: 'portal', salt: 's', hash: 'h', active: 1, must_change: 0, party: s0.client, perms: JSON.stringify({ accounts: true, request: true }) }).lastInsertRowid);
const tok = 'tok-c9'; ins('sessions', { token: tok, user_id: uid, expires: new Date(Date.now() + 3600e3).toISOString() });
D.db.prepare("UPDATE operations SET status='تم التسليم' WHERE code=?").run(s0.op);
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

(async () => {
  let s = J(await call('GET', '/api/portal/shipment/' + s0.op));
  ok(!!s.close, 'استجابة العميل فيها قسم close', Object.keys(s).slice(0, 8));
  ok(s.close && s.close.need === true, 'الطلب مستني موافقة العميل (need=true)', s.close && s.close.need);
  ok(s.close && Array.isArray(s.close.items), 'بنود الإقفال موجودة كقايمة', s.close && Array.isArray(s.close.items));
  ok(s.close && s.close.docs && typeof s.close.docs === 'object', 'المستندات (المطلوب/الناقص) موجودة', s.close && s.close.docs);
  ok(s.close && String(s.close.state || '').indexOf('مستنية موافقة العميل') >= 0, 'الحالة المكتوبة للعميل: «مستنية موافقة العميل»', s.close && s.close.state);

  let r = await call('POST', '/api/portal/shipments/' + s0.op + '/settle-ok', { ok: false });
  ok(r.status === 400 && /سبب/.test(r.body), 'رفض من غير سبب = ٤٠٠', r.status + ' ' + r.body.slice(0, 120));
  r = await call('POST', '/api/portal/shipments/' + s0.op + '/settle-ok', { ok: false, note: 'الكمية الناقصة مش متفق عليها' });
  ok(r.status === 200, 'رفض بسبب = ٢٠٠', r.status + ' ' + r.body.slice(0, 140));
  s = J(await call('GET', '/api/portal/shipment/' + s0.op));
  ok(s.close && String(s.close.decided || '') === 'مرفوض', 'القرار اتسجل: مرفوض', s.close && s.close.decided);
  ok(s.close && String(s.close.state || '').indexOf('مرفوضة من العميل') >= 0, 'والحالة اتغيّرت لـ«مرفوضة من العميل»', s.close && s.close.state);
  ok(s.close && String(s.close.note || '').length > 0, 'وسبب الرفض ظاهر للعميل', s.close && s.close.note);

  D.db.prepare('UPDATE operations SET settle_client_ok=NULL, settle_client_at=NULL, settle_client_note=NULL WHERE code=?').run(s0.op);
  ins('attachments', { entity: 'operations', ref_code: s0.op, kind: K.POD_KIND, name: 'pod.pdf', mime: 'application/pdf', size: 10, stored: 'x', created_at: D.now(), created_by: 'ops' });
  require('../ownerlock').ensure();
  ins('owner_payables', { operation: s0.op, version: 1, supplier: s0.supplier, currency: 'جنيه', supplier_price: 5000, amount: 5000, status: 'مقفول', locked_at: D.now(), locked_by: 'ops' });
  D.bump();
  r = await call('POST', '/api/portal/shipments/' + s0.op + '/settle-ok', { ok: true });
  ok(r.status === 200, 'موافقة العميل = ٢٠٠', r.status + ' ' + r.body.slice(0, 140));
  s = J(await call('GET', '/api/portal/shipment/' + s0.op));
  ok(s.close && String(s.close.decided || '') === 'موافق', 'القرار: موافق', s.close && s.close.decided);
  ok(s.close && String(s.close.state || '').indexOf('مقفولة بموافقة العميل') >= 0, 'والحالة: «مقفولة بموافقة العميل»', s.close && s.close.state);
  ok(s.close && s.close.need === false, 'ومش مستنية موافقة تانية (need=false)', s.close && s.close.need);

  console.log(fails ? ('\nFAILED=' + fails) : '\nALL PASS');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.log('CRASH ' + (e && e.stack || e)); process.exit(1); });
