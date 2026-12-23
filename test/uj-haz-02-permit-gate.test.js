'use strict';
// test/uj-haz-02-permit-gate.test.js — 2026-12-22 · UJ-HAZ-02
// قرار محمد: «الإعلان مسموح · التنفيذ مقفول». الاستقبال بيقبل hazardous دايمًا،
// لكن عرض hazardous=نعم مايعدّيش من «جديد» لمرحلة التسعير قبل permit_cargo_auth — والعميل مايقدرش يحطه.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else console.log('✓ ' + l); };

const DIR = require('./_drill').mk('hazperm-');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
fs.writeFileSync(path.join(DIR, '.drill'), '');
process.env.DATA_DIR = DIR;
process.env.NODE_ENV = 'test';
process.env.COOKIE_SECURE = '0';
process.env.ADMIN_PASSWORD = 'Gr!pass1234';

const Module = require('node:module');
const _origLoad = Module._load;
Module._load = function (request) {
  if (request === '@simplewebauthn/server') return { verifyRegistrationResponse: () => ({}), verifyAuthenticationResponse: () => ({}), generateRegistrationOptions: () => ({}), generateAuthenticationOptions: () => ({}) };
  return _origLoad.apply(this, arguments);
};

const D = require('../db');
const { server } = require('../server');
const { Readable } = require('node:stream');
try { require('../claimstore').ensure(); } catch (e) {}
const cols = (t) => new Set(D.db.prepare(`PRAGMA table_info("${t}")`).all().map((r) => r.name));
const ins = (t, o) => { const have = cols(t); const k = Object.keys(o).filter((x) => have.has(x)); return D.db.prepare(`INSERT INTO "${t}" (${k.map((x) => '"' + x + '"').join(',')}) VALUES (${k.map(() => '?').join(',')})`).run(...k.map((x) => o[x])); };
const ses = (uid, who) => { const tok = 'tok-' + who + '-' + Math.random().toString(36).slice(2); ins('sessions', { token: tok, user_id: uid, expires: new Date(Date.now() + 3600e3).toISOString(), expires_at: new Date(Date.now() + 3600e3).toISOString(), created_at: new Date().toISOString() }); return tok; };

const call = (method, url, tok, body) => new Promise((resolve) => {
  const payload = body == null ? Buffer.alloc(0) : Buffer.from(typeof body === 'string' ? body : JSON.stringify(body));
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
const J = (r) => { try { return JSON.parse(r.body); } catch (e) { return null; } };
const row = (code) => D.db.prepare('SELECT * FROM offers WHERE code=?').get(code) || {};
const BASE = { from_place: 'القاهرة', to_place: 'أسيوط', cargo: 'حديد', tons: 3, trucks_needed: 1, deliver_by: '2026-12-26', pay_terms: 'فوري', unload_papers: 'أوراق ورقية', pickup_mode: 'فورًا', trip_type: 'نقل محلي', truck_type: 'جامبو', from_lat: 30.04, from_lng: 31.23, to_lat: 27.18, to_lng: 31.18, calc: 'بالنقلة (مبلغ مقطوع)', unit: 'طن', ins_type: 'insured', cargo_value: 500000 };

(async () => {
  const P = 'C-HZP';
  ins('parties', { code: P, name: 'عميل خطرة ٢', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', phone: '01000000112', email: 'hzp@x.co', is_test: 0 });
  D.db.prepare("UPDATE parties SET client_class='فرد' WHERE code=?").run(P);
  ins('attachments', { entity: 'parties', ref_code: P, kind: 'بطاقة الرقم القومي', name: 'id.pdf', mime: 'application/pdf', size: 1, stored: 'test/id.pdf', review: 'معتمد', created_at: '2026-12-20', created_by: 'ops' });
  const U = Number(ins('users', { username: 'hzp_u', name: 'عميل خطرة ٢', role: 'portal', salt: 's', hash: 'h', active: 1, must_change: 0, party: P, email: 'hzp@x.co', perms: JSON.stringify({ accounts: true, request: true }) }).lastInsertRowid);
  const S = Number(ins('users', { username: 'hzp_sales', name: 'سيلز خطرة', role: 'admin', salt: 's', hash: 'h', active: 1, must_change: 0, email: 'hzp.sales@x.co' }).lastInsertRowid);
  const T = ses(U, 'hzp'); const TS = ses(S, 'hzps'); D.bump();

  // ١) الإعلان مسموح: hazardous:true بيتقبل من البوابة
  let r = await call('POST', '/api/portal/requests', T, Object.assign({}, BASE, { hazardous: true }));
  let j = J(r); const A = j && j.code;
  ok(r.status === 200 && !!A, 'الإعلان مقبول من البوابة (hazardous:true = 200)', r.status + ' ' + String(r.body).slice(0, 120));
  ok(String(row(A).hazardous || '') === 'نعم', 'الإقرار متسجل على الطلب', row(A).hazardous);

  // ٢) التنفيذ مقفول: مفيش انتقال من «جديد» للتسعير قبل تفويض الحمولة
  r = await call('PUT', '/api/offers/' + A, TS, { status: 'قيد التسعير' });
  j = J(r);
  ok(r.status === 400 && /التصريح الكتابي/.test(String((j && j.error) || r.body)), 'بضاعة خطرة بلا تصريح = ٤٠٠ برسالة واضحة', { s: r.status, e: j && j.error });
  ok(String(row(A).status || '') !== 'قيد التسعير', 'الطلب ماتحركش لمرحلة التسعير', row(A).status);
  let aud = 0; try { aud = Number(D.db.prepare("SELECT COUNT(*) c FROM audit WHERE action='hazard_permit_block'").get().c); } catch (e) { aud = -1; }
  ok(aud >= 1, 'المحاولة اتسجلت في التدقيق', aud);

  // ٣) الموظف يحط التصريح (مش العميل) — وبعدها التسعير يعدي
  r = await call('PUT', '/api/offers/' + A, TS, { permit_cargo_auth: 'نعم' }); j = J(r);
  ok(r.status === 200, 'الموظف سجّل تفويض الحمولة', { s: r.status, e: j && j.error });
  r = await call('PUT', '/api/offers/' + A, TS, { status: 'قيد التسعير' }); j = J(r);
  ok(r.status === 200 && String(row(A).status) === 'قيد التسعير', 'بعد التصريح: التسعير عدى', { s: r.status, st: row(A).status, e: j && j.error });

  // ٤) العميل مايقدرش يحط تفويض الحمولة بنفسه
  r = await call('POST', '/api/portal/requests', T, Object.assign({}, BASE, { hazardous: true, permit_cargo_auth: 'نعم' }));
  j = J(r); const B = j && j.code;
  ok(r.status === 200 && !!B, 'طلب تاني اتقبل', r.status);
  ok(String(row(B).permit_cargo_auth || '') !== 'نعم', 'تفويض الحمولة من العميل اترمي (مش بيتحفظ)', row(B).permit_cargo_auth);
  r = await call('PUT', '/api/portal/requests/' + B, T, { permit_cargo_auth: 'نعم' });
  ok(String(row(B).permit_cargo_auth || '') !== 'نعم', 'حتى في التعديل: العميل مايقدرش يكتب التفويض', { s: r.status, v: row(B).permit_cargo_auth });
  r = await call('PUT', '/api/offers/' + B, TS, { status: 'قيد التسعير' }); j = J(r);
  ok(r.status === 400, 'وبرضه مقفول على العميل', { s: r.status, e: j && j.error });

  // ٥) طلب عادي (مش خطرة) بيمشي عادي من غير تصريح
  r = await call('POST', '/api/portal/requests', T, BASE); j = J(r); const C = j && j.code;
  r = await call('PUT', '/api/offers/' + C, TS, { status: 'قيد التسعير' }); j = J(r);
  ok(r.status === 200 && String(row(C).status) === 'قيد التسعير', 'الطلب العادي مفتوح عادي', { s: r.status, st: row(C).status, e: j && j.error });

  console.log(fails ? ('\nFAILED=' + fails) : '\nALL PASS');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.log('CRASH ' + (e && e.stack || e)); process.exit(1); });
