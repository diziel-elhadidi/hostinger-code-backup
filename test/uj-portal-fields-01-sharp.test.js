'use strict';
// uj-portal-fields-01-sharp.test.js — UJ-PORTAL-FIELDS-01 (تكملة ٢٢ ديسمبر)
// إنشاء طلب من البوابة: weigh_tol = 0.003 (افتراضي ديزل) وقيمة العميل بتترمي.
// تعديل طلب من البوابة: الحقل بيتشال خالص — فاللي الستاف حاطه (0.01) بيفضل زي ما هو، مايرجعش 0.003.
const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('PASS ' + l); } else { fail++; console.log('FAIL ' + l + (x !== undefined ? ' :: ' + JSON.stringify(x) : '')); } };
const DIR = require('./_drill').mk('pf01s-');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
fs.writeFileSync(path.join(DIR, '.drill'), '');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.COOKIE_SECURE = '0'; process.env.ADMIN_PASSWORD = 'Gr!pass1234';
const Module = require('node:module'); const _o = Module._load;
Module._load = function (r) { if (r === '@simplewebauthn/server') return { verifyRegistrationResponse: () => ({}), verifyAuthenticationResponse: () => ({}), generateRegistrationOptions: () => ({}), generateAuthenticationOptions: () => ({}) }; return _o.apply(this, arguments); };
const D = require('../db'); const { server } = require('../server'); const { Readable } = require('node:stream');
const cols = (t) => new Set(D.db.prepare(`PRAGMA table_info("${t}")`).all().map((r) => r.name));
const ins = (t, o) => { const have = cols(t); const k = Object.keys(o).filter((x) => have.has(x)); return D.db.prepare(`INSERT INTO "${t}" (${k.map((x) => '"' + x + '"').join(',')}) VALUES (${k.map(() => '?').join(',')})`).run(...k.map((x) => o[x])); };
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
const row = (c) => D.db.prepare('SELECT * FROM offers WHERE code=?').get(c) || {};
const BASE = { price_accepted: true, from_place: 'القاهرة', to_place: 'أسيوط', cargo: 'بضاعة', tons: 3, trucks_needed: 1, deliver_by: '2027-06-30', pay_terms: 'فوري', unload_papers: 'أوراق ورقية', pickup_mode: 'فورًا', trip_type: 'نقل محلي', truck_type: 'جامبو', from_lat: 30.04, from_lng: 31.23, to_lat: 27.18, to_lng: 31.18, calc: 'بالنقلة (مبلغ مقطوع)', unit: 'عربية', ins_type: 'insured', cargo_value: 500000 };
(async () => {
  const P = 'C-PF1S';
  // ٢٥ ديسمبر ٢٠٢٦ (PARTY-CLIENT-CLASS): البوابة بترفض أي طلب نقل قبل ما نوع العميل (فرد/شركة) يتسجل على الطرف.
  ins('parties', { code: P, name: 'عميل سماح', type: 'عميل مباشر', client_class: 'فرد', national_id: '29001011234549', status: 'نشط', approval: 'معتمد', phone: '01000000117', email: 'pf1s@x.co', is_test: 0 });
  ins('attachments', { entity: 'parties', ref_code: P, kind: 'بطاقة الرقم القومي', name: 'id.pdf', mime: 'application/pdf', size: 1, stored: 'test/id.pdf', review: 'معتمد', created_at: '2026-12-20', created_by: 'ops' });
  const U = Number(ins('users', { username: 'pf1s_u', name: 'عميل سماح', role: 'portal', salt: 's', hash: 'h', active: 1, must_change: 0, party: P, email: 'pf1s@x.co', perms: JSON.stringify({ accounts: true, request: true }) }).lastInsertRowid);
  const tok = 'tok-pf1s-' + Math.random().toString(36).slice(2);
  ins('sessions', { token: tok, user_id: U, expires: new Date(Date.now() + 3600e3).toISOString(), expires_at: new Date(Date.now() + 3600e3).toISOString(), created_at: new Date().toISOString() });
  D.bump();

  // ١) الإنشاء: قيمة العميل بتترمي والافتراضي 0.003
  let r = await call('POST', '/api/portal/requests', tok, Object.assign({}, BASE, { weigh_tol: 0.02 })); let j = J(r);
  const C = j && j.code;
  ok(r.status === 200 && !!C, 'الطلب اتعمل من البوابة', { s: r.status, e: j && j.error });
  ok(!!C && Number(row(C).weigh_tol) === 0.003, 'إنشاء: weigh_tol = 0.003 (افتراضي ديزل) مش 0.02 بتاع العميل', C ? row(C).weigh_tol : null);

  // ٢) الستاف حط نسبة لعميل معيّن
  D.db.prepare('UPDATE offers SET weigh_tol=0.01 WHERE code=?').run(C);
  ok(Number(row(C).weigh_tol) === 0.01, 'الستاف حط 0.01', row(C).weigh_tol);

  // ٣) تعديل من البوابة: الحقل بيتشال، فاللي الستاف حاطه بيفضل
  r = await call('PUT', '/api/portal/requests/' + C, tok, { weigh_tol: 0.08 }); j = J(r);
  ok(r.status === 200 || /لا يوجد أي تعديل/.test(String(r.body)), 'تعديل العميل مااترفضش لسبب تاني (200 أو «لا يوجد تعديل»)', { s: r.status, e: j && j.error, body: String(r.body).slice(0, 200) });
  ok(Number(row(C).weigh_tol) === 0.01, 'تعديل: نسبة الستاف 0.01 زي ما هي (مش بترجع 0.003 ولا بتاخد 0.08)', { v: row(C).weigh_tol, s: r.status, e: j && j.error });

  // ٤) الضابط: العميل لسه بيعدّل حقوله
  r = await call('PUT', '/api/portal/requests/' + C, tok, { notes: 'ملاحظة العميل', tons: 5 }); j = J(r);
  ok(r.status === 200 && String(row(C).notes) === 'ملاحظة العميل' && Number(row(C).tons) === 5, 'العميل لسه بيعدّل ملاحظاته وحمولته', { s: r.status, e: j && j.error });
  ok(Number(row(C).weigh_tol) === 0.01, 'والتعديل التاني كمان مالمسش النسبة', row(C).weigh_tol);

  console.log('\n' + pass + ' ✓ / ' + fail + ' ✗');
  fs.rmSync(DIR, { recursive: true, force: true });
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('CRASH ' + (e && e.stack || e)); process.exit(1); });
