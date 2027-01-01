'use strict';
// ============================================================================
// DETENTION-NO-STORED-EXPLICITLY — «قال مفيش عطلة» ≠ «مختارش»
//
// العيب (١ يناير ٢٠٢٧): portal.js:2961 كان بيحوّل «لا» في det_on لـ`delete b.det_on` ⇒ NULL.
// وNULL كانت بتتحفظ كمان لما العميل ميدخلش حاجة خالص. يعني أي تقرير بيسأل «كام نقلة فيها
// عطلة؟» مش بيفرّق بين «العميل قال مفيش» و«محدش سأل».
//
// الحل: عمود det_declared يحفظ **القرار** (نعم/لا)، وdet_on تفضل زي ما هي بالحرف —
// عشان مفيش كود فلوس (compute.js:37 detHas · bol.js:484) يقرا حاجة جديدة.
// ============================================================================
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'dz-test-detdecl-'));
fs.writeFileSync(path.join(DIR, '.drill'), '');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.COOKIE_SECURE = '0'; process.env.ADMIN_PASSWORD = 'Gr!pass1234';
const Module = require('node:module');
const _origLoad = Module._load;
Module._load = function (request) {
  if (request === '@simplewebauthn/server') return { verifyRegistrationResponse: () => ({}), verifyAuthenticationResponse: () => ({}), generateRegistrationOptions: () => ({}), generateAuthenticationOptions: () => ({}) };
  return _origLoad.apply(this, arguments);
};
const D = require('../db');
const { server } = require('../server');
const { Readable } = require('node:stream');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
const cols = (t) => new Set(D.db.prepare(`PRAGMA table_info("${t}")`).all().map((r) => r.name));
const ins = (t, o) => { const have = cols(t); const k = Object.keys(o).filter((x) => have.has(x)); return D.db.prepare(`INSERT INTO "${t}" (${k.map((x) => '"' + x + '"').join(',')}) VALUES (${k.map(() => '?').join(',')})`).run(...k.map((x) => o[x])); };
const call = (method, url, tok, body) => new Promise((resolve) => {
  const payload = body == null ? Buffer.alloc(0) : Buffer.from(JSON.stringify(body));
  const req = Readable.from([payload]);
  req.socket = { remoteAddress: '127.0.0.1' }; req.connection = req.socket;
  req.method = method; req.url = url; req.headers = { host: '127.0.0.1', 'x-requested-with': 'app', cookie: 'sid=' + tok, 'content-type': 'application/json', 'content-length': String(payload.length) };
  let status = 200; const chunks = [];
  const res = { statusCode: 200, setHeader: () => {}, getHeader: () => undefined, removeHeader: () => {}, writeHead: (s) => { status = s; }, write: (c) => { if (c) chunks.push(Buffer.from(c)); return true; }, end: (c) => { if (c) chunks.push(Buffer.from(c)); resolve({ status: status || res.statusCode, body: Buffer.concat(chunks).toString('utf8') }); }, on: () => {}, once: () => {}, emit: () => {} };
  try { server.emit('request', req, res); } catch (e) { resolve({ status: 0, body: 'THROW ' + e.message }); }
});
const J = (r) => { try { return JSON.parse(r.body); } catch (e) { return null; } };
const row = (code) => D.db.prepare('SELECT * FROM offers WHERE code=?').get(code);
const K = require('../compute');

const BASE = { from_place: 'القاهرة', to_place: 'أسيوط', cargo: 'بضاعة', trucks_needed: 1, deliver_by: '2027-06-30', pay_terms: 'فوري', unload_papers: 'أوراق ورقية', pickup_mode: 'فورًا', trip_type: 'نقل محلي', truck_type: 'جامبو', from_lat: 30.04, from_lng: 31.23, to_lat: 27.18, to_lng: 31.18, calc: 'بالنقلة (مبلغ مقطوع)', unit: 'طن', ins_type: 'insured', cargo_value: 500000, price_accepted: true, tons: 3 };

(async () => {
  const P = 'C-DET';
  ins('parties', { code: P, name: 'عميل عطلة', type: 'عميل مباشر', client_class: 'فرد', national_id: '29001011234549', status: 'نشط', approval: 'معتمد', phone: '01000000131', email: 'det@x.co', is_test: 0 });
  ins('attachments', { entity: 'parties', ref_code: P, kind: 'بطاقة الرقم القومي', name: 'id.pdf', mime: 'application/pdf', size: 1, stored: 'test/id.pdf', review: 'معتمد', created_at: '2026-12-20', created_by: 'ops' });
  ins('places', { code: 'PL-41', name: 'القاهرة', kind: 'تحميل', active: 1, lat: 30.04, lng: 31.23 });
  ins('places', { code: 'PL-42', name: 'أسيوط', kind: 'تنزيل', active: 1, lat: 27.18, lng: 31.18 });
  const U = Number(ins('users', { username: 'det_u', name: 'عميل عطلة', role: 'portal', salt: 's', hash: 'h', active: 1, must_change: 0, party: P, email: 'det@x.co', perms: JSON.stringify({ accounts: true, request: true }) }).lastInsertRowid);
  const tok = 'tok-det-' + Math.random().toString(36).slice(2);
  ins('sessions', { token: tok, user_id: U, expires: new Date(Date.now() + 3600e3).toISOString(), expires_at: new Date(Date.now() + 3600e3).toISOString(), created_at: new Date().toISOString() });
  D.bump();

  // (١) «لا» ⇒ القرار متخزن صريح، وdet_on تفضل NULL زي الأول
  const r1 = await call('POST', '/api/portal/requests', tok, Object.assign({}, BASE, { det_on: 'لا', det_free_load: 0, det_free_unload: 0 }));
  const j1 = J(r1); const C1 = j1 && (j1.code || (j1.row && j1.row.code));
  ok(r1.status === 200 && !!C1, '١) طلب بـ«لا عطلة» اتعمل', { s: r1.status, e: j1 && j1.error });
  const o1 = C1 ? row(C1) : {};
  ok(o1.det_declared === 'لا', '١) «قال مفيش» متخزنة صريح', o1.det_declared);
  ok(o1.det_on == null, '١) وdet_on تفضل NULL (سلوك الفلوس ما اتغيّرش)', o1.det_on);

  // (٢) مش باعت خالص ⇒ مختارش
  const r2 = await call('POST', '/api/portal/requests', tok, Object.assign({}, BASE, { cargo: 'بضاعة ٢' }));
  const j2 = J(r2); const C2 = j2 && (j2.code || (j2.row && j2.row.code));
  const o2 = C2 ? row(C2) : {};
  ok(r2.status === 200 && !!C2, '٢) طلب من غير قرار اتعمل', { s: r2.status, e: j2 && j2.error });
  ok(o2.det_declared == null, '٢) «مختارش» = NULL (مش «لا»)', o2.det_declared);

  // (٣) «نعم» ⇒ القرار متخزن وdet_on زي الأول
  const r3 = await call('POST', '/api/portal/requests', tok, Object.assign({}, BASE, { cargo: 'بضاعة ٣', det_on: 'نعم', det_free_load: 2, det_free_unload: 1 }));
  const j3 = J(r3); const C3 = j3 && (j3.code || (j3.row && j3.row.code));
  const o3 = C3 ? row(C3) : {};
  ok(r3.status === 200 && !!C3, '٣) طلب بـ«نعم عطلة» اتعمل', { s: r3.status, e: j3 && j3.error });
  ok(o3.det_declared === 'نعم' && !!o3.det_on, '٣) «نعم» متخزنة والقيمة زي الأول', JSON.stringify(o3));


  // (٤) الشاشة الحالية (public/app.js:15093) مابتبعتش det_on خالص لما الاتنين «لا» — فالبوابة بتقبل القرار صريح
  const r4 = await call('POST', '/api/portal/requests', tok, Object.assign({}, BASE, { cargo: 'بضاعة ٤', det_declared: 'لا' }));
  const j4 = J(r4); const C4 = j4 && (j4.code || (j4.row && j4.row.code));
  const o4 = C4 ? row(C4) : {};
  ok(r4.status === 200 && o4.det_declared === 'لا', '٤) قرار صريح من غير det_on ⇒ «لا» متخزنة', { s: r4.status, e: j4 && j4.error, d: o4.det_declared });
  ok(o4.det_on == null, '٤) وdet_on فاضلة NULL (مفيش عطلة بتتحسب)', o4.det_on);

  // (٥) العميل عدّل الطلب لـ«لا» ⇒ القرار يتسجل وdet_on تتفضّى ⇒ صفر غرامة عطلة (أمر main ١ يناير ٢٠٢٧)
  D.db.prepare('UPDATE offers SET det_rate=200, det_free_load=1, det_free_unload=1 WHERE code=?').run(C3);
  const r5 = await call('PUT', '/api/portal/requests/' + C3, tok, { det_on: 'لا' });
  const o5 = row(C3);
  ok(r5.status === 200 && o5.det_declared === 'لا' && o5.det_on == null, '٥) التعديل لـ«لا»: القرار مسجّل وdet_on اتفضّت', { s: r5.status, d: o5.det_declared, on: o5.det_on, e: J(r5) && J(r5).error });
  ok(K.detHas(o5) === false, '٥) صفر غرامة عطلة بعد «لا» (حتى مع سعر يوم و٥ أيام انتظار مسجّلة)', { has: K.detHas(o5), days: K.detDays(o5, 5, 5) });

  // (٦) والضابط السالب: «نعم» ⇒ العطلة تتحسب
  const r6 = await call('PUT', '/api/portal/requests/' + C3, tok, { det_on: 'نعم' });
  const o6 = row(C3);
  ok(r6.status === 200 && o6.det_declared === 'نعم' && !!o6.det_on, '٦) التعديل لـ«نعم»: العطلة رجعت', { s: r6.status, on: o6.det_on, e: J(r6) && J(r6).error });
  ok(K.detHas(o6) === true && K.detDays(o6, 5, 5).total > 0, '٦) غرامة العطلة بتتحسب مع «نعم»', { has: K.detHas(o6), days: K.detDays(o6, 5, 5) });

  if (fail) { try { console.log('--- api-errors.log ---\n' + fs.readFileSync(path.join(DIR, 'api-errors.log'), 'utf8').trim().split('\n').slice(-4).join('\n')); } catch (e) { console.log('(مفيش لوج)'); } }
  console.log('\n' + pass + ' نجح · ' + fail + ' فشل');
  try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) { }
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('FAIL ' + ((e && e.stack) || e)); process.exit(1); });
