'use strict';
// ============================================================================
// DRIVER-PHOTO-TWO-PATHS-SILENT (٤٠٢٧)
// ----------------------------------------------------------------------------
// صورة الشحنة كانت بتتحفظ من مسارين على نفس شاشة الرحلة، وكل بوابة بتقرا مكان واحد:
//   • زرار «صورة التحميل» ⇒ driver/load-photo ⇒ attachments(kind='صور التحميل')
//   • أحداث المراحل       ⇒ driver/stage-event ⇒ driver_stage_events(slot='cargo')
// فالسواق يصوّر من المسار التاني، الرفع يرجع ٢٠٠، وبوابة «تم التحميل» والعدّاد
// في تطبيقه يقولوا «مفيش صورة» — فشل صامت.
//
// اللي التيست بيثبته:
//  ١) عدّاد صور التحميل بيعدّ المكانين (مرفق + أحداث مراحل).
//  ٢) الـendpoint الحقيقي driver/me بيرجّع load_photos = ١ لصورة جاية من أحداث المراحل.
//  ٣) بوابة «تم التحميل» (السيرفر + مسار السواق) وعدّاد الشاشة كلهم بيقروا من المصدر
//     الواحد loadphotos — مفيش استعلام خام فاضل على kind='صور التحميل' لوحده.
//
// ملاحظة: (٣) فحص على مستوى الربط (نص المصدر) مش على السلوك — البوابة الحقيقية محتاجة
// نقلة كاملة بشروطها (سعر عميل + ديبوزيت + ترتيب مراحل)، والفحص السلوكي ليها موجود في
// تيستات البوابة؛ اللي بيتغير هنا هو **مصدر العدّ**، وده اللي (١) و(٢) بيثبتوه بالسلوك.
//   node test/DRIVER-PHOTO-4027.test.js
// ============================================================================
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'dz-test-photo4027-'));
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
const today = new Date().toISOString().slice(0, 10);

(async () => {
  const DSE = require('../driver-stage-events'); DSE.ensureSchema(D.db);
  ins('parties', { code: 'P-PH', name: 'عميل الصورة', type: 'عميل مباشر', client_class: '', status: 'نشط', approval: 'معتمد', is_test: 0 });
  ins('drivers', { code: 'DR-PH', name: 'سواق الصورة', status: 'نشط', approval: 'معتمد', is_test: 0 });
  ins('trucks', { code: 'TK-PH', head_plate: 'TK-PH', status: 'متاحة', tons: 40, type: 'قلاب', approval: 'معتمد', is_test: 0 });
  ins('operations', { code: 'OP-PH', client: 'P-PH', driver: 'DR-PH', truck: 'TK-PH', status: 'جاري التنفيذ', approval: 'معتمد', client_ok: 'نعم', owner_ok: 'نعم', driver_ok: 'نعم', start_date: today, created_at: new Date().toISOString(), is_test: 0 });
  const U = Number(ins('users', { username: 'dr_ph', name: 'سواق الصورة', role: 'driver', party: 'DR-PH', salt: 's', hash: 'h', active: 1, must_change: 0, email: 'drph@x.co', phone_verified: 1 }).lastInsertRowid);
  const tok = 'tok-ph-' + Math.random().toString(36).slice(2);
  ins('sessions', { token: tok, user_id: U, expires: new Date(Date.now() + 3600e3).toISOString(), expires_at: new Date(Date.now() + 3600e3).toISOString(), created_at: new Date().toISOString() });

  const LP = require('../loadphotos');
  // ١) صورة بضاعة من مسار أحداث المراحل بس (مفيش أي مرفق 'صور التحميل')
  ok(LP.count('OP-PH') === 0, '٠) قبل أي صورة: العدد صفر', LP.count('OP-PH'));
  ins('driver_stage_events', { client_event_id: 'ce-ph-1', trip_code: 'OP-PH', stage: 'load_end', kind: 'photo', action: 'ok', captured_at: new Date().toISOString(), received_at: new Date().toISOString(), actor: 'dr_ph', payload_json: JSON.stringify({ slot: 'cargo', name: 'cargo.jpg', mime: 'image/jpeg', size: 1000, stored_as: 'x.jpg' }) });
  ok(LP.attachmentCount('OP-PH') === 0, '١-أ) مفيش مرفق بنوع «صور التحميل» (الصورة جت من المسار التاني)', LP.attachmentCount('OP-PH'));
  ok(LP.stageEventCargoCount('OP-PH') === 1, '١-ب) صورة البضاعة موجودة في أحداث المراحل', LP.stageEventCargoCount('OP-PH'));
  ok(LP.count('OP-PH') === 1, '١-ج) عدّاد صور التحميل بقى ١ — البوابة شايفة الصورة', LP.count('OP-PH'));

  // ٢) الـendpoint الحقيقي اللي التطبيق بيقرا منه
  const me = await call('GET', '/api/driver/home', tok);
  const meJ = J(me);
  ok(me.status === 200, '٢) GET /api/driver/home ⇒ ٢٠٠', me.status);
  ok(meJ && meJ.current && meJ.current.load_photos === 1, '٢-ب) الشاشة بتقرا load_photos = ١ (كانت ٠ قبل الإصلاح)', meJ && meJ.current && meJ.current.load_photos);

  // ٢-ج) ومرفق «صور التحميل» القديم لسه بيتحسب
  ins('attachments', { entity: 'operations', ref_code: 'OP-PH', kind: 'صور التحميل', name: 'load.jpg', mime: 'image/jpeg', size: 900, stored: 'l.jpg', created_at: new Date().toISOString(), created_by: 'dr_ph', is_test: 0 });
  const me2 = J(await call('GET', '/api/driver/home', tok));
  ok(me2 && me2.current && me2.current.load_photos === 2, '٢-ج) المسار القديم لسه محسوب (١+١ = ٢)', me2 && me2.current && me2.current.load_photos);

  // ٣) مصدر واحد: مفيش استعلام خام على «صور التحميل» فاضل في البوابات والعدّاد
  const S = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
  const DR = fs.readFileSync(path.join(__dirname, '..', 'driver.js'), 'utf8');
  const CO = fs.readFileSync(path.join(__dirname, '..', 'compute.js'), 'utf8');
  // الفحص على سطر البوابة نفسه — عدّاد سقف الرفع في load-photo بيفضل على المرفقات بقصد (ده سقف نوع، مش بوابة)
  ok(/if \(existing && to === 'تم التحميل'\) \{ const _lp = require\('\.\/loadphotos'\)\.count\(existing\.code\)/.test(S), '٣-أ) بوابة «تم التحميل» في server.js بتقرا من loadphotos');
  ok(/if \(to === 'تم التحميل'\) \{ const _lp = require\('\.\/loadphotos'\)\.count\(cur\.code\)/.test(DR), '٣-ب) بوابة «تم التحميل» في مسار السواق بتقرا من loadphotos');
  ok(/load_photos: \(\(\) => \{ try \{ return require\('\.\/loadphotos'\)\.count\(o\.code\);/.test(DR), '٣-ب-٢) عدّاد الشاشة في driver.js بيقرا من loadphotos');
  ok(/require\('\.\/loadphotos'\)\.mapAll\(\)/.test(CO), '٣-ج) العدّاد المجمّع في compute.js بيقرا المكانين');
  ok(/require\('\.\/loadphotos'\)\.count\(/.test(S) && /require\('\.\/loadphotos'\)\.count\(/.test(DR), '٣-د) البوابتين بينادوا نفس الدالة');

  console.log('\nالنتيجة: نجح ' + pass + ' · فشل ' + fail);
  if (fail) process.exitCode = 1;
  setTimeout(() => process.exit(fail ? 1 : 0), 50);
})().catch((e) => { console.log('✗ انفجار: ' + (e && e.stack || e)); process.exit(1); });
