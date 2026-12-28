'use strict';
const _DELIVER_BY = new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10); // آخر ميعاد تسليم محسوب من تاريخ النهارده — مفيش تاريخ مكتوب بإيد
// test/uj-client-06-create-request-full.test.js — 2026-12-22 · UJ-CLIENT-06
// «إنشاء طلب نقل» من البوابة: من وإلى · البضاعة · الوزن · عدد الشاحنات · التاريخ · وحدة الحساب ·
// التأمين · شروط الدفع · صور · ملاحظات · أماكن محفوظة.
const fs = require('node:fs'); const path = require('node:path');
let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else console.log('✓ ' + l); };
const DIR = require('./_drill').mk('c06full-');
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
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
(async () => {
  const P = 'C-C06';
  ins('parties', { client_class: 'فرد', code: P, name: 'عميل طلب كامل', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', phone: '01000000140', email: 'c06@x.co', is_test: 0 });
  D.db.prepare("UPDATE parties SET client_class='فرد' WHERE code=?").run(P);
  ins('attachments', { entity: 'parties', ref_code: P, kind: 'بطاقة الرقم القومي', name: 'id.pdf', mime: 'application/pdf', size: 1, stored: 'test/id.pdf', review: 'معتمد', created_at: '2026-12-20', created_by: 'ops' });
  const U = Number(ins('users', { username: 'c06_u', name: 'عميل طلب كامل', role: 'portal', salt: 's', hash: 'h', active: 1, must_change: 0, party: P, email: 'c06@x.co', perms: JSON.stringify({ accounts: true, request: true }) }).lastInsertRowid);
  const T = ses(U, 'c06'); D.bump();


  let r = await call('POST', '/api/portal/book', T, { name: 'مخزن العاشر', addr: 'المنطقة الصناعية', city: 'العاشر', lat: 30.29, lng: 31.75 });
  let j = J(r);
  ok(r.status === 200, 'مكان محفوظ اتضاف من البوابة', { s: r.status, e: j && j.error });
  r = await call('GET', '/api/portal/book', T); j = J(r);
  ok(r.status === 200 && (j.items || []).length >= 1, 'الأماكن المحفوظة بترجع في القايمة', { n: (j && j.items || []).length });

  const B = {
    from_place: 'القاهرة', to_place: 'أسيوط', cargo: 'حديد', tons: 6, trucks_needed: 2, deliver_by: _DELIVER_BY,
    calc: 'بالنقلة (مبلغ مقطوع)', unit: 'طن', ins_type: 'insured', cargo_value: 900000,
    pay_terms: 'فوري', pay_method: 'تحويل بنكي', notes: 'ملاحظة العميل على الطلب', customs_bearer: 'العميل',
    from_lat: 30.04, from_lng: 31.23, to_lat: 27.18, to_lng: 31.18,
    unload_papers: 'أوراق ورقية', pickup_mode: 'فورًا', trip_type: 'نقل محلي', truck_type: 'جامبو',
    cargo_l: 6, cargo_w: 2.4, cargo_h: 2.6,
    photos: [{ name: 'cargo1.png', data: 'data:image/png;base64,' + PNG }, { name: 'cargo2.png', data: 'data:image/png;base64,' + PNG }],
    // PAY-TERMS-ACCEPT-AT-ORDER (قرار محمد ٢٨ ديسمبر ٢٠٢٦، 282561682): العميل بيوافق على شروط الدفع لحظة الطلب.
    // التطبيق بيبعت الحقل ده بعد ما يعرض نص GET /api/portal/pay-terms.
    pay_terms_accept: true
  };
  r = await call('POST', '/api/portal/requests', T, B); j = J(r);
  const code = j && j.code;
  ok(r.status === 200 && !!code, 'الطلب اترسل بالكامل = ٢٠٠ وكود', { s: r.status, e: j && j.error });
  // أ٦ (مراجعة كلود): إشعار شروط السداد لازم يبان في **الرد نفسه** — مش في نص الكود.
  ok(/شروط السداد بتتحدد من ديزل/.test(String(j.terms_notice || '')), 'أ٦: الرد فيه terms_notice بالنص', j.terms_notice);
  ok(String(j.pay_terms || '') === 'advance' && String(j.pay_terms || '') !== 'immediate', 'أ٦: الرد بيرجّع pay_terms المحفوظ (advance) مش شرط العميل (immediate)', j.pay_terms);
  ok(String(j.advance_pct || '') !== '' && j.pay_method != null && j.credit_days != null, 'أ٦: الرد فيه advance_pct وpay_method وcredit_days', JSON.stringify({ advance_pct: j.advance_pct, pay_method: j.pay_method, credit_days: j.credit_days }));
  const row = D.db.prepare('SELECT * FROM offers WHERE code=?').get(code) || {};
  const eq = (k, v, label) => ok(String(row[k] ?? '') === String(v), label, row[k]);
  eq('from_place', 'القاهرة', 'من');
  eq('to_place', 'أسيوط', 'إلى');
  // قرار محمد ٢٥ ديسمبر ٢٠٢٦ ١١:٠٣م: القيمة المخزنة هي الكود (STEEL) مش نص العميل (حديد)، والتطبيع بيتسجل في offer_cargo_normalized.
  eq('cargo', 'STEEL', 'البضاعة (بتتخزن كود)');
  eq('tons', 6, 'الوزن');
  eq('trucks_needed', 2, 'عدد الشاحنات');
  eq('deliver_by', _DELIVER_BY, 'التاريخ');
  eq('calc', 'بالنقلة (مبلغ مقطوع)', 'وحدة الحساب');
  eq('ins_type', 'insured', 'التأمين');
  eq('cargo_value', 900000, 'قيمة البضاعة (للتأمين)');
  // قرار محمد ٢٥ ديسمبر ٢٠٢٦ ١١:٠٣م (msg 256973555): توقيت السداد بيتحدد من النظام مش من العميل —
  // العميل بعت «فوري» والقيمة المحفوظة هي اللي النظام حسبها (الافتراضي عربون ١٠٪ = advance).
  // قرار محمد ٢٥ ديسمبر ٢٠٢٦ ١١:٠٤م: pay_terms للقراءة بس — القيمة من إعدادات الشركة ← شروط المشروع ← الافتراضي (عربون ١٠٪ = advance)، مش من العميل.
  eq('pay_terms', 'advance', 'شروط الدفع (من إعدادات الشركة — مش من العميل)');
  eq('notes', 'ملاحظة العميل على الطلب', 'الملاحظات');
  eq('customs_bearer', 'العميل', 'مين يتحمل التخليص (كان مقفول بالـallow-list)');
  const atts = D.db.prepare("SELECT COUNT(*) c FROM attachments WHERE entity='offers' AND ref_code=?").get(code).c;
  ok(Number(atts) >= 2, 'صور الطلب اتحفظت كمرفقات', atts);

  // أ٤ (مراجعة كلود ٢٥ ديسمبر): رفض شرط الدفع اللي العميل بعته لازم يتسجل — مش يتشال في صمت.
  const rej = D.db.prepare("SELECT * FROM audit WHERE action='client_payfields_rejected' AND detail LIKE '%request_create%' ORDER BY id DESC LIMIT 1").get() || {};
  const rejD = String(rej.detail || rej.meta || '');
  ok(/pay_terms/.test(rejD), 'رفض pay_terms اللي العميل بعته متسجل في التدقيق', rejD.slice(0, 180));
  ok(/portal\.request_create/.test(rejD), 'السجل بيقول المسار (portal.request_create)', rejD.slice(0, 180));

  console.log(fails ? ('\nFAILED=' + fails) : '\nALL PASS');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.log('CRASH ' + (e && e.stack || e)); process.exit(1); });
