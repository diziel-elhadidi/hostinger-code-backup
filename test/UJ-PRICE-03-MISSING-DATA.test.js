'use strict';
// UJ-PRICE-03 — استكمال وتصحيح بيانات النقل: الناقص بيتعلّم ويتحفظ، والتصحيح بيرجّع الطلب سليم
// الكود: portal.js:2956-2967 (حساب الناقص + حالة «ناقص بيانات») · portal.js:1566 (مهمة تكميل) · portal.js:4385 (أعمدة التصحيح)
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'dz-test-price03-'));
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
  const req = Readable.from([payload]); req.method = method; req.url = url;
  req.headers = { host: '127.0.0.1', 'x-requested-with': 'app', cookie: 'sid=' + tok, 'content-type': 'application/json', 'content-length': String(payload.length) };
  req.socket = { remoteAddress: '127.0.0.1' };
  const chunks = []; let status = 0;
  const res = { statusCode: 200, setHeader: () => {}, getHeader: () => undefined, removeHeader: () => {}, writeHead: (s) => { status = s; }, write: (c) => { if (c) chunks.push(Buffer.from(c)); return true; }, end: (c) => { if (c) chunks.push(Buffer.from(c)); resolve({ status: status || res.statusCode, body: Buffer.concat(chunks).toString('utf8') }); }, on: () => {}, once: () => {}, emit: () => {} };
  try { server.emit('request', req, res); } catch (e) { resolve({ status: 0, body: 'THROW ' + e.message }); }
});
const J = (r) => { try { return JSON.parse(r.body); } catch (e) { return null; } };
const row = (c) => D.db.prepare('SELECT * FROM offers WHERE code=?').get(c) || {};
const BASE = { from_place: 'القاهرة', to_place: 'أسيوط', cargo: 'بضاعة', trucks_needed: 1, deliver_by: '2027-06-30', pay_terms: 'فوري', unload_papers: 'أوراق ورقية', pickup_mode: 'فورًا', trip_type: 'نقل محلي', truck_type: 'جامبو', from_lat: 30.04, from_lng: 31.23, to_lat: 27.18, to_lng: 31.18, calc: 'بالنقلة (مبلغ مقطوع)', unit: 'طن', ins_type: 'insured', cargo_value: 500000,
  // 2027-01-01 (أمر main): PRICE-NOT-MANDATORY-61 بقى حارس على السيرفر (portal.js:2340):
  //   مفيش طلب من غير قبول السعر. التيست كان بيبعت الطلب من غير العلم وبياخد ٤٠٠،
  //   فكل فحوصه كانت بتقع على حاجة مالهاش علاقة بالبيانات الناقصة. العلم اتضاف للـBASE.
  price_accepted: true };

(async () => {
  const P = 'C-P03';
  ins('parties', { code: P, name: 'عميل بيانات', type: 'عميل مباشر', client_class: 'فرد', national_id: '29001011234548', status: 'نشط', approval: 'معتمد', phone: '01000000121', email: 'p03@x.co', is_test: 0 });
  ins('attachments', { entity: 'parties', ref_code: P, kind: 'بطاقة الرقم القومي', name: 'id.pdf', mime: 'application/pdf', size: 1, stored: 'test/id.pdf', review: 'معتمد', created_at: '2026-12-20', created_by: 'ops' });
  ins('places', { code: 'PL-31', name: 'القاهرة', kind: 'تحميل', active: 1, lat: 30.04, lng: 31.23 });
  ins('places', { code: 'PL-32', name: 'أسيوط', kind: 'تنزيل', active: 1, lat: 27.18, lng: 31.18 });
  const U = Number(ins('users', { username: 'p03_u', name: 'عميل بيانات', role: 'portal', salt: 's', hash: 'h', active: 1, must_change: 0, party: P, email: 'p03@x.co', perms: JSON.stringify({ accounts: true, request: true }) }).lastInsertRowid);
  const tok = 'tok-p03-' + Math.random().toString(36).slice(2);
  ins('sessions', { token: tok, user_id: U, expires: new Date(Date.now() + 3600e3).toISOString(), expires_at: new Date(Date.now() + 3600e3).toISOString(), created_at: new Date().toISOString() });
  D.bump();

  // ١) طلب ناقص الوزن (الحساب بالوزن) ⇒ حالة «ناقص بيانات» + السبب مكتوب
  const r1 = await call('POST', '/api/portal/requests', tok, Object.assign({}, BASE, { tons: 3, cargo: 'حديد' }));
  const j1 = J(r1); const C1 = j1 && (j1.code || (j1.row && j1.row.code));
  ok(r1.status === 200 && !!C1, '١) الطلب الناقص اتعمل ومترفضش', { s: r1.status, e: j1 && j1.error });
  const o1 = C1 ? row(C1) : {};
  ok(o1.status === 'ناقص بيانات', '٢) حالته «ناقص بيانات»', o1.status);
  ok(/أبعاد البضاعة/.test(String(o1.missing_data || '')), '٣) السبب مكتوب على الطلب (أبعاد البضاعة)', o1.missing_data);

  // ٢) نفس الطلب بالوزن ⇒ مفيش نقص
  const r2 = await call('POST', '/api/portal/requests', tok, Object.assign({}, BASE, { tons: 3, cargo: 'حديد', cargo_l: 6, cargo_w: 2.4, cargo_h: 2.6 }));
  const j2 = J(r2); const C2 = j2 && (j2.code || (j2.row && j2.row.code));
  const o2 = C2 ? row(C2) : {};
  ok(r2.status === 200 && o2.status !== 'ناقص بيانات', '٤) طلب كامل: مش «ناقص بيانات»', { s: r2.status, st: o2.status });
  ok(!o2.missing_data, '٥) طلب كامل: مفيش سبب نقص', o2.missing_data);

  // ٣) التصحيح: العميل بيكمّل الوزن على نفس الطلب ⇒ البيانات بتتحفظ والنقص بيترفع
  const r3 = await call('PUT', '/api/portal/requests/' + C1, tok, { cargo_l: 6, cargo_w: 2.4, cargo_h: 2.6 });
  ok(r3.status === 200, '٦) تصحيح الطلب اتنفذ', { s: r3.status, b: String(r3.body).slice(0, 160) });
  const o3 = row(C1);
  ok(+o3.cargo_l === 6 && +o3.cargo_w === 2.4 && +o3.cargo_h === 2.6, '٧) الأبعاد المصحّحة اتحفظت على الطلب', { l: o3.cargo_l, w: o3.cargo_w, h: o3.cargo_h });
  ok(!o3.missing_data, '٨) النقص اترفع بعد التصحيح', o3.missing_data);
  ok(o3.status !== 'ناقص بيانات', '٩) الحالة رجعت طبيعية بعد التصحيح', o3.status);

  console.log('RESULT UJ-PRICE-03-MISSING-DATA pass=' + pass + ' fail=' + fail);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('THROW ' + (e && e.stack || e)); process.exit(1); });
