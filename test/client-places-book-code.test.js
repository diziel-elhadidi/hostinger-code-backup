'use strict';
// ============================================================================
// client-places-book-code.test.js — PLACES-BOOK-CODE (٢ يناير ٢٠٢٧)
//
// البند: العميل يحفظ مكان (تحميل/تنزيل) ونوع بضاعة ويختارهم بضغطة.
// القاعدة الملزمة: المكان في النظام بيتخزن **كود** (PL-002) مش نص حر، وحقل المكان بيرفض الكتابة الحرة
// (عيب PLACE-FIELD-CODE-ONLY عند وكيل الشاشات — مش بنصلحه هنا). المطلوب في الدفتر: الحفظ يخزّن
// **الكود الصح اللي جاي من البحث**، مش نص المستخدم.
//
// التيست بيقيس ده على المسارات الحقيقية (نفس سيرفر التشغيل، قاعدة بمخطط schema.sql):
//   ١) مكان محفوظ بكود من أماكن النظام ⇒ العمود place_code فيه الكود، والاسم الإنجليزي من الكتالوج
//   ٢) كود مش مسجّل ⇒ ٤٠٠ ومفيش صف بيتحفظ (مفيش كود مخترع)
//   ٣) القايمة بترجّع الكود (الشاشة بتحتاجه للاختيار بضغطة، والكود نفسه مش بيتعرض)
//   ٤) البحث في أماكن ديزل بيرجّع الكود مع الاسم، ولحساب غير العميل/المالك ٤٠٣
//   ٥) طلب نقل بكود مكان ⇒ الكود بيتكتب على الطلب، والدفتر بيتحفظ بكوده من غير تكرار
//   ٦) طلب نقل بكود مش مسجّل ⇒ ٤٠٠ ومفيش طلب جديد
//   ٧) طلب من غير كود ⇒ زي الأول بالظبط (مفيش كسر للسلوك القديم)
//
//   node test/client-places-book-code.test.js
// ============================================================================
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'dz-test-plbook-'));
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
const offerRow = (code) => D.db.prepare('SELECT * FROM offers WHERE code=?').get(code);
const bookRows = (party) => D.db.prepare('SELECT * FROM client_places WHERE party_code=? ORDER BY id').all(party);

const BASE = { from_place: 'مخزن العاشر', to_place: 'مستودع أسيوط', cargo: 'بضاعة', trucks_needed: 1, deliver_by: '2027-06-30', pay_terms: 'فوري', unload_papers: 'أوراق ورقية', pickup_mode: 'فورًا', trip_type: 'نقل محلي', truck_type: 'جامبو', from_lat: 30.3, from_lng: 31.7, to_lat: 27.18, to_lng: 31.18, calc: 'بالنقلة (مبلغ مقطوع)', unit: 'طن', ins_type: 'insured', cargo_value: 500000, price_accepted: true, tons: 3 };

(async () => {
  const P = 'C-PLBOOK', SUP = 'S-PLBOOK';
  ins('parties', { code: P, name: 'عميل دفتر', type: 'عميل مباشر', client_class: 'فرد', national_id: '29001011234552', status: 'نشط', approval: 'معتمد', phone: '01000000134' });
  ins('attachments', { entity: 'parties', ref_code: P, kind: 'بطاقة الرقم القومي', name: 'id.pdf', mime: 'application/pdf', size: 1, stored: 'test/id2.pdf', review: 'معتمد', created_at: new Date().toISOString() });
  ins('parties', { code: SUP, name: 'مالك دفتر', type: 'مالك عربية', status: 'نشط', approval: 'معتمد', phone: '01000000135' });
  // أماكن النظام المسجّلة (PL-…) — دي مصدر الكود
  ins('places', { code: 'PL-BC1', name: 'مخزن العاشر', name_en: '10th of Ramadan Store', kind: 'تحميل', active: 1, lat: 30.3, lng: 31.7, region: 'الشرقية' });
  ins('places', { code: 'PL-BC2', name: 'مستودع أسيوط', name_en: 'Assiut Warehouse', kind: 'تنزيل', active: 1, lat: 27.18, lng: 31.18, region: 'أسيوط' });
  ins('places', { code: 'PL-BC3', name: 'مكان متوقف', kind: 'تحميل', active: 0, lat: 30.1, lng: 31.1 });
  const mk = (username, role, party, perms) => {
    const U = Number(ins('users', { username, name: username, role, salt: 's', hash: 'h', active: 1, must_change: 0, party, email: username + '@x.co', perms: JSON.stringify(perms || {}) }).lastInsertRowid);
    const tok = 'tok-' + username + '-' + Math.random().toString(36).slice(2);
    ins('sessions', { token: tok, user_id: U, expires: new Date(Date.now() + 3600e3).toISOString(), expires_at: new Date(Date.now() + 3600e3).toISOString(), created_at: new Date().toISOString() });
    return tok;
  };
  const tok = mk('plbook_u', 'portal', P, { accounts: true, request: true });
  const tokSup = mk('plbook_s', 'portal', SUP, { accounts: true });
  D.bump();

  // ١) مكان محفوظ بكود من البحث
  const r1 = await call('POST', '/api/portal/places', tok, { name: 'مخزن العاشر', addr: 'المنطقة الصناعية', lat: 30.3, lng: 31.7, place_code: 'PL-BC1' });
  const row1 = D.db.prepare("SELECT * FROM client_places WHERE party_code=? AND place_code='PL-BC1'").get(P);
  ok(r1.status === 200, '١) حفظ مكان بكود ٢٠٠', { s: r1.status, e: J(r1) && J(r1).error });
  ok(!!row1 && row1.place_code === 'PL-BC1', '١) العمود place_code فيه الكود اللي جاي من البحث', row1 && row1.place_code);
  ok(!!row1 && String(row1.name_en || '') === '10th of Ramadan Store', '١) الاسم الإنجليزي اتملى من كتالوج الأماكن', row1 && row1.name_en);
  ok(!!row1 && String(row1.name || '') === 'مخزن العاشر', '١) الاسم زي ما هو (الكود مش بديل عن الاسم على الشاشة)', row1 && row1.name);

  // ٢) كود مش مسجّل ⇒ رفض، ومفيش صف
  const r2 = await call('POST', '/api/portal/places', tok, { name: 'مكان مكتوب بإيد', addr: 'شارع', lat: 30.05, lng: 31.24, place_code: 'PL-GHOST' });
  ok(r2.status === 400, '٢) كود مش مسجّل ٤٠٠', { s: r2.status, e: J(r2) && J(r2).error });
  ok(!D.db.prepare("SELECT 1 x FROM client_places WHERE party_code=? AND name='مكان مكتوب بإيد'").get(P), '٢) مفيش صف اتحفظ بكود مش مسجّل');
  ok(!D.db.prepare("SELECT 1 x FROM client_places WHERE party_code=? AND place_code='PL-GHOST'").get(P), '٢) الكود المخترع مش على أي صف');
  ok(!!(J(r2) && J(r2).error_en), '٢) رسالة الرفض ليها نسخة إنجليزية', J(r2) && J(r2).error_en);

  // ٣) القايمة بترجّع الكود (للاختيار بضغطة)
  const r3 = await call('GET', '/api/portal/places', tok, null);
  const list3 = (J(r3) && J(r3).places) || [];
  const it3 = list3.find((x) => x.place_code === 'PL-BC1');
  ok(r3.status === 200 && !!it3, '٣) القايمة فيها المكان بكوده', { s: r3.status, n: list3.length });
  const r3b = await call('GET', '/api/portal/book', tok, null);
  ok(!!((J(r3b) && J(r3b).items) || []).find((x) => x.place_code === 'PL-BC1'), '٣) دفتر الحساب (portal/book) بيرجّع الكود كمان');

  // ٤) البحث في أماكن ديزل
  const r4 = await call('GET', '/api/portal/places/search?q=' + encodeURIComponent('مخزن'), tok, null);
  const found = ((J(r4) && J(r4).places) || []);
  ok(r4.status === 200 && found.some((x) => x.code === 'PL-BC1' && x.name === 'مخزن العاشر'), '٤) البحث بيرجّع الكود مع الاسم', { s: r4.status, found });
  ok(!found.some((x) => x.code === 'PL-BC3'), '٤) المكان الموقوف مش في البحث');
  const r4s = await call('GET', '/api/portal/places/search?q=' + encodeURIComponent('مخزن'), tokSup, null);
  ok(r4s.status === 403, '٤) البحث مقفول على غير العميل/المالك (المالك مسموح، المورد لأ)', { s: r4s.status });

  // ٥) طلب نقل بكود مكان
  const before = D.db.prepare('SELECT COUNT(*) c FROM offers').get().c;
  const r5 = await call('POST', '/api/portal/requests', tok, Object.assign({}, BASE, { from_place_id: 'PL-BC1', to_place_id: 'PL-BC2' }));
  const j5 = J(r5); const C = j5 && (j5.code || (j5.row && j5.row.code));
  ok(r5.status === 200 && !!C, '٥) الطلب اتعمل', { s: r5.status, e: j5 && j5.error });
  const o5 = C ? offerRow(C) : null;
  ok(!!o5 && String(o5.from_place_id || '') === 'PL-BC1' && String(o5.to_place_id || '') === 'PL-BC2', '٥) الكودين اتكتبوا على الطلب', o5 && [o5.from_place_id, o5.to_place_id]);
  ok(!!o5 && String(o5.from_place || '') === 'مخزن العاشر', '٥) نص المكان فضل زي ما هو', o5 && o5.from_place);
  const bk = bookRows(P);
  const dup = bk.filter((x) => x.place_code === 'PL-BC1');
  ok(dup.length === 1, '٥) الدفتر ماعملش صف تاني لنفس المكان', bk.map((x) => [x.name, x.place_code]));
  ok(dup.length === 1 && String(dup[0].name || '') === 'مخزن العاشر', '٥) صف الدفتر اتحدّث بكوده من غير تكرار', dup[0] && dup[0].name);

  // ٦) كود مش مسجّل على الطلب ⇒ رفض ومفيش طلب
  const r6 = await call('POST', '/api/portal/requests', tok, Object.assign({}, BASE, { from_place: 'مكان تاني', from_place_id: 'PL-GHOST' }));
  ok(r6.status === 400, '٦) طلب بكود مش مسجّل ٤٠٠', { s: r6.status, e: J(r6) && J(r6).error });
  ok(D.db.prepare('SELECT COUNT(*) c FROM offers').get().c === before + 1, '٦) مفيش طلب جديد اتعمل من المحاولة المرفوضة');

  // ٧) طلب من غير كود = السلوك القديم
  const r7 = await call('POST', '/api/portal/requests', tok, Object.assign({}, BASE, { from_place: 'مكان حر', to_place: 'مكان حر ٢', from_lat: 30.06, from_lng: 31.25 }));
  const j7 = J(r7); const C7 = j7 && (j7.code || (j7.row && j7.row.code));
  const o7 = C7 ? offerRow(C7) : null;
  ok(r7.status === 200 && !!C7, '٧) طلب من غير كود بيمشي زي الأول', { s: r7.status, e: j7 && j7.error });
  ok(!!o7 && !o7.from_place_id && !o7.to_place_id, '٧) مفيش كود اتخترع من نص المستخدم', o7 && [o7.from_place_id, o7.to_place_id]);

  console.log('\n' + (fail ? 'FAILED ' + fail + '/' + (pass + fail) : 'OK ' + pass + '/' + pass));
  try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) { }
  process.exit(fail ? 1 : 0);
})();
