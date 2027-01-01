'use strict';
const _DELIVER_BY = new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10); // آخر ميعاد تسليم محسوب من تاريخ النهارده — مفيش تاريخ مكتوب بإيد
// test/uj-portal-fields-01-client-money.test.js — 2026-12-22 · UJ-PORTAL-FIELDS-01
// قرار محمد: قايمة حقول البوابة = قايمة سماح العميل. ممنوع يكتب سعر عطلة (det_rate)،
// مسافة (distance_km)، نسبة سماح كمية (weigh_tol)، ولا أيام سماح عطلة (det_free_load/unload).
const fs = require('node:fs'); const path = require('node:path');
let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else console.log('✓ ' + l); };
const DIR = require('./_drill').mk('pf01-');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
fs.writeFileSync(path.join(DIR, '.drill'), '');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.COOKIE_SECURE = '0'; process.env.ADMIN_PASSWORD = 'Gr!pass1234';
const Module = require('node:module'); const _o = Module._load;
Module._load = function (r) { if (r === '@simplewebauthn/server') return { verifyRegistrationResponse: () => ({}), verifyAuthenticationResponse: () => ({}), generateRegistrationOptions: () => ({}), generateAuthenticationOptions: () => ({}) }; return _o.apply(this, arguments); };
const D = require('../db'); const { server } = require('../server'); const { Readable } = require('node:stream');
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
const row = (c) => D.db.prepare('SELECT * FROM offers WHERE code=?').get(c) || {};
const BASE = { price_accepted: true, from_place: 'القاهرة', to_place: 'أسيوط', cargo: 'بضاعة', tons: 3, trucks_needed: 1, deliver_by: _DELIVER_BY, pay_terms: 'فوري', unload_papers: 'أوراق ورقية', pickup_mode: 'فورًا', trip_type: 'نقل محلي', truck_type: 'جامبو', from_lat: 30.04, from_lng: 31.23, to_lat: 27.18, to_lng: 31.18, calc: 'بالنقلة (مبلغ مقطوع)', unit: 'عربية', ins_type: 'insured', cargo_value: 500000 };
const MONEY = { det_rate: 1, distance_km: 1, weigh_tol: 0.005, det_free_load: 2, det_free_unload: 2 };
(async () => {
  const P = 'C-PF1';
  ins('parties', { client_class: 'فرد', national_id: '29001011234548', code: P, name: 'عميل حقول', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', phone: '01000000116', email: 'pf1@x.co', is_test: 0 });
  D.db.prepare("UPDATE parties SET client_class='فرد' WHERE code=?").run(P);
  ins('attachments', { entity: 'parties', ref_code: P, kind: 'بطاقة الرقم القومي', name: 'id.pdf', mime: 'application/pdf', size: 1, stored: 'test/id.pdf', review: 'معتمد', created_at: '2026-12-20', created_by: 'ops' });
  const U = Number(ins('users', { username: 'pf1_u', name: 'عميل حقول', role: 'portal', salt: 's', hash: 'h', active: 1, must_change: 0, party: P, email: 'pf1@x.co', perms: JSON.stringify({ accounts: true, request: true }) }).lastInsertRowid);
  const T = ses(U, 'pf1'); D.bump();

  // ١) الإنشاء: الحقول دي مالهاش لازمة تتحفظ
  let r = await call('POST', '/api/portal/requests', T, Object.assign({}, BASE, MONEY)); let j = J(r);
  const C = j && j.code;
  ok(r.status === 200 && !!C, 'الطلب اتقبل (الحقول الغريبة متسبش الطلب يقع)', { s: r.status, e: j && j.error });
  const rr = row(C);
  for (const k of Object.keys(MONEY)) ok(String(rr[k] ?? '') !== String(MONEY[k]), 'إنشاء: العميل مش قادر يكتب ' + k, rr[k] ?? null);

  // ٢) التعديل: نفس الحقول مش بتتكتب
  for (const k of Object.keys(MONEY)) {
    const before = String(row(C)[k] ?? '');
    r = await call('PUT', '/api/portal/requests/' + C, T, { [k]: MONEY[k] }); j = J(r);
    ok(String(row(C)[k] ?? '') === before && String(row(C)[k] ?? '') !== String(MONEY[k]), 'تعديل: ' + k + ' مرفوض', { s: r.status, v: row(C)[k] ?? null, e: j && j.error });
  }

  // ٢-ب) قايمة السماح مش أسماء بعينها: أي حقل مسموح للسيلز ومش في القايمة بيتشال
  r = await call('POST', '/api/portal/requests', T, Object.assign({}, BASE, { status: 'تم الاتفاق', cargo: 'بضاعة تانية' })); j = J(r);
  const C2 = j && j.code;
  ok(r.status === 200 && !!C2 && String((C2 ? row(C2).status : '') || '') !== 'تم الاتفاق', 'العميل مش قادر يحط حالة داخلية (status)', { s: r.status, v: C2 ? row(C2).status : null, e: j && j.error });
  if (C2) { r = await call('PUT', '/api/portal/requests/' + C2, T, { status: 'تم الاتفاق' }); j = J(r); }
  ok(!!C2 && String(row(C2).status || '') !== 'تم الاتفاق', 'ولا في التعديل', { s: r.status, v: C2 ? row(C2).status : null, e: j && j.error });

  // ٣) حقول العميل الحقيقية لسه شغالة
  r = await call('PUT', '/api/portal/requests/' + C, T, { notes: 'ملاحظة العميل', tons: 5 }); j = J(r);
  ok(r.status === 200 && String(row(C).notes) === 'ملاحظة العميل' && Number(row(C).tons) === 5, 'العميل لسه بيعدّل ملاحظاته وحمولته', { s: r.status, notes: row(C).notes, tons: row(C).tons, e: j && j.error });

  console.log(fails ? ('\nFAILED=' + fails) : '\nALL PASS');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.log('CRASH ' + (e && e.stack || e)); process.exit(1); });
