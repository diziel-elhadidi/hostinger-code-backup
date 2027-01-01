'use strict';
// ============================================================================
// test/TRUCK-TYPE-SERVER-ACCEPTS-53.test.js — TRUCK-TYPE-FIELD-DEAD-END-53 (١ يناير ٢٠٢٧)
//   الشاشة بعد الإصلاح بتبعت نوع الشاحنة الحقيقي (زي «تريلا») — الفحص ده بيثبت على مسار الإنشاء
//   الحقيقي في السيرفر إن اللي الشاشة بتبعته **بيتقبل** (٢٠٠ + كود طلب)، وإن اللي كانت الشاشة
//   القديمة بتبعته («محلي» = النطاق) **بيترفض** ٤٠٠ — وإن «رأس» (اللي كان «جرار» بيتحوّل له)
//   ممنوع على العميل. من غير أي نداء خارجي.
//   التشغيل: DZ_ENVGUARD_CI=1 node test/TRUCK-TYPE-SERVER-ACCEPTS-53.test.js
// ============================================================================
const fs = require('node:fs'); const path = require('node:path'); const { Readable } = require('node:stream');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' :: ' + JSON.stringify(x) : '')); } };

const DIR = require('./_drill').mk('tt53-');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.COOKIE_SECURE = '0'; process.env.ADMIN_PASSWORD = 'Gr!pass1234';
const Module = require('node:module'); const _o = Module._load;
Module._load = function (r) { if (r === '@simplewebauthn/server') return { verifyRegistrationResponse: () => ({}), verifyAuthenticationResponse: () => ({}), generateRegistrationOptions: () => ({}), generateAuthenticationOptions: () => ({}) }; return _o.apply(this, arguments); };
const D = require('../db'); const { server } = require('../server');
const CTT = require('../clienttrucktypes'); const TT = require('../trucktype');
const cols = (t) => new Set(D.db.prepare(`PRAGMA table_info("${t}")`).all().map((r) => r.name));
const ins = (t, o) => { const have = cols(t); const k = Object.keys(o).filter((x) => have.has(x)); return D.db.prepare(`INSERT INTO "${t}" (${k.map((x) => '"' + x + '"').join(',')}) VALUES (${k.map(() => '?').join(',')})`).run(...k.map((x) => o[x])); };
const call = (method, url, tok, body) => new Promise((resolve) => {
  const payload = body == null ? Buffer.alloc(0) : Buffer.from(JSON.stringify(body));
  const req = Readable.from([payload]); req.method = method; req.url = url;
  req.headers = { host: '127.0.0.1', 'x-requested-with': 'app', 'x-app-area': 'client', cookie: 'sid=' + tok, 'content-type': 'application/json', 'content-length': String(payload.length) };
  req.socket = { remoteAddress: '127.0.0.1' };
  const chunks = []; let status = 0;
  const res = { statusCode: 200, setHeader: () => { }, getHeader: () => undefined, removeHeader: () => { }, writeHead: (s) => { status = s; }, write: (c) => { if (c) chunks.push(Buffer.from(c)); return true; }, end: (c) => { if (c) chunks.push(Buffer.from(c)); resolve({ status: status || res.statusCode, body: Buffer.concat(chunks).toString('utf8') }); }, on: () => { }, once: () => { }, emit: () => { } };
  try { server.emit('request', req, res); } catch (e) { resolve({ status: 0, body: 'THROW ' + e.message }); }
});
const J = (r) => { try { return JSON.parse(r.body); } catch (e) { return null; } };
const row = (c) => D.db.prepare('SELECT * FROM offers WHERE code=?').get(c) || {};

const BASE = { from_place: 'القاهرة', to_place: 'أسيوط', cargo: 'بضاعة', tons: 3, trucks_needed: 1, deliver_by: '2027-06-30', pay_terms: 'فوري', unload_papers: 'أوراق ورقية', pickup_mode: 'فورًا', trip_type: 'نقل محلي', from_lat: 30.04, from_lng: 31.23, to_lat: 27.18, to_lng: 31.18, calc: 'بالنقلة (مبلغ مقطوع)', unit: 'عربية', ins_type: 'insured', cargo_value: 500000 };

(async () => {
  const P = 'C-TT53';
  ins('parties', { code: P, name: 'عميل نوع الشاحنة', type: 'عميل مباشر', client_class: 'فرد', national_id: '29001011234599', status: 'نشط', approval: 'معتمد', phone: '01000000153', email: 'tt53@x.co', is_test: 0 });
  ins('attachments', { entity: 'parties', ref_code: P, kind: 'بطاقة الرقم القومي', name: 'id.pdf', mime: 'application/pdf', size: 1, stored: 'test/id.pdf', review: 'معتمد', created_at: '2026-12-20', created_by: 'ops' });
  ins('places', { code: 'PL-53A', name: 'القاهرة', kind: 'تحميل', active: 1, lat: 30.04, lng: 31.23 });
  ins('places', { code: 'PL-53B', name: 'أسيوط', kind: 'تنزيل', active: 1, lat: 27.18, lng: 31.18 });
  const U = Number(ins('users', { username: 'tt53_u', name: 'عميل نوع الشاحنة', role: 'portal', salt: 's', hash: 'h', active: 1, must_change: 0, party: P, email: 'tt53@x.co', perms: JSON.stringify({ accounts: true, request: true }) }).lastInsertRowid);
  const tok = 'tok-tt53-' + Math.random().toString(36).slice(2);
  ins('sessions', { token: tok, user_id: U, expires: new Date(Date.now() + 3600e3).toISOString(), expires_at: new Date(Date.now() + 3600e3).toISOString(), created_at: new Date().toISOString() });
  D.bump();

  // ١) النوع اللي الشاشة المُصلحة بتبعته («تريلا») — لازم يعدّي ويتسجل
  const r1 = await call('POST', '/api/portal/requests', tok, Object.assign({}, BASE, { truck_type: 'تريلا' })); const j1 = J(r1);
  const C1 = j1 && (j1.code || (j1.row && j1.row.code));
  ok(r1.status === 200 && !!C1, '١) طلب بنوع «تريلا» (اللي الشاشة بتبعته) اتعمل ٢٠٠ + كود ' + (C1 || ''), { s: r1.status, e: j1 && j1.error, body: r1.body.slice(0, 160) });
  const o1 = C1 ? row(C1) : {};
  ok(String(o1.truck_type || '') === 'تريلا', '٢) النوع اتسجل على الطلب زي ما هو', { truck_type: o1.truck_type });

  // ٢) «محلي» (النطاق) — ده اللي كانت الشاشة القديمة بتقدر تبعته — لازم يترفض ٤٠٠
  const r2 = await call('POST', '/api/portal/requests', tok, Object.assign({}, BASE, { truck_type: 'محلي' })); const j2 = J(r2);
  ok(r2.status !== 200, '٣) طلب بنوع «محلي» (نطاق مش نوع) بيترفض — الشاشة القديمة كانت بتوصل لطريق مسدود', { s: r2.status, e: j2 && j2.error });

  // ٣) «رأس» — اللي «جرار» كان بيتحوّل له في truckTypeBare — ممنوع على العميل
  const r3 = await call('POST', '/api/portal/requests', tok, Object.assign({}, BASE, { truck_type: 'رأس' })); const j3 = J(r3);
  ok(r3.status !== 200, '٤) «رأس» ممنوع على العميل (كان جرار بيتحوّل له ⇒ ٤٠٠)', { s: r3.status, e: j3 && j3.error });

  // ٤) «جرار» — القيمة اللي كانت الشاشة بتعرضها (lists.truck_types) — السيرفر بيرفضها
  // TRUCK-TYPES-JARAR (قرار محمد ١ يناير: «جرار يفضل»): بقى كود jarar وبيعدّي زي أي نوع معروف
  const r4 = await call('POST', '/api/portal/requests', tok, Object.assign({}, BASE, { truck_type: 'جرار', tons: 7, cargo: 'بضاعة تانية' })); const j4 = J(r4);
  const C4 = j4 && (j4.code || (j4.row && j4.row.code));
  ok(r4.status === 200 && !!C4, '٥) «جرار» بيعدّي (بقى كود jarar)', { s: r4.status, e: j4 && j4.error });

  // ٥) القايمة اللي السيرفر بيبعتها للعميل = اللي بيتقبل فعلًا
  const home = await call('GET', '/api/portal/home', tok); const hj = J(home);
  const allowed = (hj && hj.lists && hj.lists.truck_type_allowed) || [];
  const want = CTT.clientTruckTypes(TT.allowedLabels());
  ok(JSON.stringify(allowed) === JSON.stringify(want), '٦) /api/portal/home بيبعت قايمة الأنواع المقبولة للعميل', { got: allowed, want });

  // ٦) كل نوع في القايمة دي بيتقبل على مسار الإنشاء الحقيقي
  const results = [];
  for (const t of allowed) {
    const r = await call('POST', '/api/portal/requests', tok, Object.assign({}, BASE, { truck_type: t, tons: 3, cargo: 'بضاعة ' + t }));
    const j = J(r); results.push([t, r.status, (j && j.error) || (j && (j.code || (j.row && j.row.code)))]);
  }
  const bad = results.filter((x) => x[1] !== 200);
  ok(bad.length === 0, '٧) كل نوع في القايمة (' + allowed.length + ') اتعمل بيه طلب ٢٠٠', bad);

  console.log('\nTRUCK-TYPE-SERVER-ACCEPTS-53: ' + pass + ' ✓ / ' + fail + ' ✗');
  try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) { }
  process.exit(fail ? 1 : 0);
})();
