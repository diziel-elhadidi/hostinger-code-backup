'use strict';
// test/uj-maint-01-truck-maint-route.test.js — UJ-MAINT-01 (٢٥ ديسمبر ٢٠٢٦)
// البند: «كل نداء /api/truck-maint بيرمي 500 — res is not defined في truckmaint.js:101».
// التيست بيسأل الراوت الحقيقي على السيرفر الحقيقي: قراءة القايمة، قراءة عربية واحدة،
// وتسجيل صيانة — والصح والغلط الاتنين لازم يردوا 200/400 مفهومين، مش 500.
const fs = require('node:fs');
const path = require('node:path');
const DIR = require('./_drill').mk('maint01-');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
fs.writeFileSync(path.join(DIR, '.drill'), '');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.COOKIE_SECURE = '0'; process.env.ADMIN_PASSWORD = 'Gr!pass1234';
const D = require('../db'); const { server } = require('../server'); const { Readable } = require('node:stream');
let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else console.log('✓ ' + l); };
const cols = (t) => new Set(D.db.prepare(`PRAGMA table_info("${t}")`).all().map((r) => r.name));
const ins = (t, o) => { const have = cols(t); const k = Object.keys(o).filter((x) => have.has(x)); return D.db.prepare(`INSERT INTO "${t}" (${k.map((x) => '"' + x + '"').join(',')}) VALUES (${k.map(() => '?').join(',')})`).run(...k.map((x) => o[x])); };
const ses = (uid, who) => { const tok = 'tok-' + who + '-' + Math.random().toString(36).slice(2); ins('sessions', { token: tok, user_id: uid, expires: new Date(Date.now() + 3600e3).toISOString(), expires_at: new Date(Date.now() + 3600e3).toISOString(), created_at: new Date().toISOString() }); return tok; };
const call = (method, url, tok, body) => new Promise((resolve) => {
  const payload = body == null ? Buffer.alloc(0) : Buffer.from(typeof body === 'string' ? body : JSON.stringify(body));
  const req = Readable.from([payload]); req.method = method; req.url = url;
  req.headers = { host: '127.0.0.1', 'x-requested-with': 'app', cookie: 'sid=' + tok, 'content-type': 'application/json', 'content-length': String(payload.length) };
  req.socket = { remoteAddress: '127.0.0.1' };
  const chunks = []; let status = 0;
  const res = { statusCode: 200, setHeader: () => {}, getHeader: () => undefined, removeHeader: () => {}, writeHead: (s) => { status = s; }, write: (c) => { if (c) chunks.push(Buffer.from(c)); return true; }, end: (c) => { if (c) chunks.push(Buffer.from(c)); resolve({ status: status || res.statusCode, body: Buffer.concat(chunks).toString('utf8') }); }, on: () => {}, once: () => {}, emit: () => {} };
  try { server.emit('request', req, res); } catch (e) { resolve({ status: 0, body: 'THROW ' + e.message }); }
});
const J = (r) => { try { return JSON.parse(r.body); } catch (e) { return null; } };

(async () => {
  const U = Number(ins('users', { username: 'maint01_ops', name: 'تشغيل صيانة', role: 'operations', salt: 's', hash: 'h', active: 1, must_change: 0 }).lastInsertRowid);
  const T = ses(U, 'maint01');
  ins('trucks', { code: 'TR-M01', head_plate: 'TRK-M01', status: 'متاحة', is_test: 0 });
  ins('offers', { code: 'OF-M01', client: 'C-M01', status: 'تم الاتفاق', cargo: 'بضاعة', is_test: 0 });
  ins('operations', { code: 'OP-M01', offer: 'OF-M01', truck: 'TR-M01', status: 'تم التسليم', start_date: '2026-12-01', delivery_date: '2026-12-05', odo_start: 100000, odo_end: 121000, is_test: 0 });
  D.bump();

  console.log('== قراءة حالة الصيانة ==');
  let r = await call('GET', '/api/truck-maint', T);
  let j = J(r);
  ok(r.status === 200, 'GET /api/truck-maint بيرد ٢٠٠ (مش ٥٠٠)', { s: r.status, b: String(r.body).slice(0, 160) });
  ok(j && j.intervals && Object.keys(j.intervals).length > 0, 'القايمة فيها أنواع الصيانة ودورياتها', j && j.intervals);
  ok(!/res is not defined/.test(String(r.body)), 'مفيش «res is not defined» في الرد', String(r.body).slice(0, 120));

  r = await call('GET', '/api/truck-maint/TR-M01', T);
  j = J(r);
  ok(r.status === 200 && j && j.truck === 'TR-M01', 'GET /api/truck-maint/<كود> بيرد ٢٠٠ لصالح العربية', { s: r.status, b: String(r.body).slice(0, 160) });
  ok(j && j.odo_km === 121000, 'العداد جاي من آخر نقلة (١٢١٬٠٠٠ كم)', j && j.odo_km);

  console.log('== تسجيل صيانة ==');
  r = await call('POST', '/api/truck-maint', T, { truck: 'TR-M01', kind: 'زيت وفلاتر', at_km: 121000, note: 'تغيير زيت' });
  j = J(r);
  ok(r.status === 200 && j && j.ok === true && j.row && j.row.next_km === 131000, 'تسجيل صيانة بيرد ٢٠٠ وبيمسك الدورية', { s: r.status, j });
  const rows = Number(D.db.prepare("SELECT COUNT(*) c FROM truck_maint WHERE truck='TR-M01'").get().c);
  ok(rows === 1, 'الصيانة اتسجلت في الجدول', rows);
  const aud = Number(D.db.prepare("SELECT COUNT(*) c FROM audit WHERE action='truck_maint_log' AND code='TR-M01'").get().c);
  ok(aud >= 1, 'الصيانة لها سطر في التدقيق', aud);

  console.log('== الأخطاء ردها ٤٠٠ مفهوم مش ٥٠٠ ==');
  r = await call('POST', '/api/truck-maint', T, {});
  ok(r.status === 400, 'من غير كود عربية = ٤٠٠', { s: r.status, b: String(r.body).slice(0, 120) });
  r = await call('POST', '/api/truck-maint', T, { truck: 'TR-M01', kind: 'نوع غلط', at_km: 122000 });
  j = J(r);
  ok(r.status === 400 && /نوع صيانة غير معروف/.test(String((j && j.error) || '')), 'نوع صيانة غير معروف = ٤٠٠ برسالة واضحة', { s: r.status, e: j && j.error });
  r = await call('POST', '/api/truck-maint', T, { truck: 'TR-M01', kind: 'زيت وفلاتر', at_km: 100000 });
  ok(r.status === 400, 'عداد أقل من آخر صيانة = ٤٠٠', { s: r.status, b: String(r.body).slice(0, 120) });

  console.log(fails ? ('\nFAILED=' + fails) : '\nALL PASS');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.log('CRASH ' + (e && e.stack || e)); process.exit(1); });
