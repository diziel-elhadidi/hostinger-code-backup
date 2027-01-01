'use strict';
const _DELIVER_BY = new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10); // آخر ميعاد تسليم محسوب من تاريخ النهارده — مفيش تاريخ مكتوب بإيد
// test/uj-client-05-pending-party-request.test.js — 2026-12-22 · UJ-CLIENT-05
// «يمكنه إرسال طلب نقل وهو تحت المراجعة»: الطرف اللي approval=بانتظار الموافقة (status=نشط) يدخل ويبعت طلب،
// والموقوف (status=غير نشط) يفضل ٤٠١ — الاتنين مختلفين ومينفعش يخلطوا.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else console.log('✓ ' + l); };

const DIR = require('./_drill').mk('claimtruck-');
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
const BODY = { price_accepted: true, from_place: 'القاهرة', to_place: 'أسيوط', cargo: 'حديد', tons: 3, trucks_needed: 1, deliver_by: _DELIVER_BY, pay_terms: 'فوري', unload_papers: 'أوراق ورقية', pickup_mode: 'فورًا', trip_type: 'نقل محلي', truck_type: 'جامبو', from_lat: 30.04, from_lng: 31.23, to_lat: 27.18, to_lng: 31.18, calc: 'بالنقلة (مبلغ مقطوع)', unit: 'عربية', ins_type: 'insured', cargo_value: 500000 };
function party(code, name, status, approval) {
  ins('parties', { code, name, type: 'عميل مباشر', status, approval, phone: '010000000' + code.slice(-2), email: code.toLowerCase() + '@x.co', is_test: 0 });
  D.db.prepare("UPDATE parties SET client_class='فرد' WHERE code=?").run(code);
  ins('attachments', { entity: 'parties', ref_code: code, kind: 'بطاقة الرقم القومي', name: 'id.pdf', mime: 'application/pdf', size: 1, stored: 'test/id.pdf', review: 'معتمد', created_at: '2026-12-20', created_by: 'ops' });
  const u = Number(ins('users', { username: 'u_' + code, name, role: 'portal', salt: 's', hash: 'h', active: 1, must_change: 0, party: code, email: code.toLowerCase() + '@x.co', perms: JSON.stringify({ accounts: true, offers: true, request: true }) }).lastInsertRowid);
  D.bump();   // computeAll كاش: الطرف الجديد ما يظهرش في maps.par قبل bump
  return { code, tok: ses(u, 'u' + code) };
}

(async () => {
  // ١) طرف تحت المراجعة (نشط + بانتظار الموافقة) — يدخل ويبعت طلب
  const A = party('C-PEND', 'عميل تحت المراجعة', 'نشط', 'بانتظار الموافقة');
  let r = await call('POST', '/api/portal/requests', A.tok, BODY);
  let j = J(r);
  ok(r.status === 200 && !!(j && j.code), 'طرف «بانتظار الموافقة» يبعت طلب = 200', r.status + ' ' + String(r.body).slice(0, 140));
  const off = j && j.code ? D.db.prepare('SELECT * FROM offers WHERE code=?').get(j.code) : null;
  ok(!!off && String(off.client) === 'C-PEND', 'الطلب اتسجل على الطرف الصح', off && off.client);
  ok(!!off && String(off.deliver_by || '') === _DELIVER_BY, 'deliver_by وصل مع الطلب', off && off.deliver_by);

  // ٢) طرف موقوف (غير نشط) — الدخول مرفوض زي ما هو
  const B = party('C-STOP', 'عميل موقوف', 'غير نشط', 'معتمد');
  r = await call('POST', '/api/portal/requests', B.tok, BODY);
  const jb = J(r);
  ok(r.status === 401, 'طرف «غير نشط» = 401 (الإيقاف ما اتكسرش)', r.status + ' ' + String(r.body).slice(0, 100));
  ok(!!(jb && jb.reason === 'account_stopped'), 'السبب account_stopped', jb && jb.reason);

  // ٣) طرف معتمد — شغال زي الأول
  const C = party('C-OKAY', 'عميل معتمد', 'نشط', 'معتمد');
  r = await call('POST', '/api/portal/requests', C.tok, BODY);
  ok(r.status === 200, 'طرف معتمد يبعت طلب = 200 (ما اتكسرش)', r.status + ' ' + String(r.body).slice(0, 100));

  // ٤) الـ٤٠٠ اللي بيتقال إنه «بوابة أوراق التفريغ»: تحقق بيانات عادي على أي عميل — مش حاجز اعتماد
  // ٢٢ ديسمبر ٢٠٢٦ (تحقيق الدمج): الحقل unload_papers بقى «طريقة تسليم البوليصة»، ورسالة الـ400 اتغيّرت.
  //   السلوك زي ما هو (٤٠٠ على حقل إلزامي على أي عميل، معتمد أو تحت المراجعة)، فالفحص بيقيس الحالة
  //   والسبب مش صياغة الرسالة القديمة.
  const noPapers = Object.assign({}, BODY); delete noPapers.unload_papers;
  r = await call('POST', '/api/portal/requests', A.tok, noPapers);
  ok(r.status === 400 && /البوليصة|التفريغ/.test(String(r.body)), 'نفس الطلب تحت المراجعة من غير unload_papers = 400 حقل إلزامي (البوليصة/التفريغ)', r.status + ' ' + String(r.body).slice(0, 90));
  r = await call('POST', '/api/portal/requests', C.tok, noPapers);
  ok(r.status === 400 && /البوليصة|التفريغ/.test(String(r.body)), 'ونفس الـ400 على عميل معتمد كمان — يعني مش حاجز اعتماد', r.status);
  console.log(fails ? ('\nFAILED=' + fails) : '\nALL PASS');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.log('CRASH ' + (e && e.stack || e)); process.exit(1); });
