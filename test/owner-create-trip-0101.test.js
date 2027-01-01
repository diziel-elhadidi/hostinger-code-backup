'use strict';
// test/owner-create-trip-0101.test.js — ١ يناير ٢٠٢٧ · OWNER-CREATE-TRIP-UNKNOWN-COLUMNS
// POST /api/portal/ops كان بيرجع ٥٠٠ (DINSERT-UNKNOWN-COLUMN) لأن الراوت بيكتب from_place/to_place
// والجدول فيه from_place_id/to_place_id. التيست بيسأل السيرفر نفسه:
//   المالك ينشئ نقلة بالأسماء (٢٠٠ والصف محفوظ بالكودين) · بالكودات (٢٠٠) · مكان مش مسجل (٤٠٠ مش ٥٠٠)
//   مكان ناقص (٤٠٠) · عميل على المسار (٤٠٣) · عربية حد تاني (٤٠٣) · النقلة بتظهر في بوابته
const fs = require('node:fs');
const path = require('node:path');

let fails = 0, passes = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { passes++; console.log('✓ ' + l); } };

const DIR = require('./_drill').mk('ownertrip-');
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

const cols = (t) => new Set(D.db.prepare(`PRAGMA table_info("${t}")`).all().map((r) => r.name));
const ins = (t, o) => { const have = cols(t); const k = Object.keys(o).filter((x) => have.has(x)); return D.db.prepare(`INSERT INTO "${t}" (${k.map((x) => '"' + x + '"').join(',')}) VALUES (${k.map(() => '?').join(',')})`).run(...k.map((x) => o[x])); };
const ses = (uid, who) => { const tok = 'tok-' + who + '-' + Math.random().toString(36).slice(2); ins('sessions', { token: tok, user_id: uid, expires: new Date(Date.now() + 3600e3).toISOString(), expires_at: new Date(Date.now() + 3600e3).toISOString(), created_at: new Date().toISOString() }); return tok; };
const call = (method, url, tok, body) => new Promise((resolve) => {
  const payload = body == null ? Buffer.alloc(0) : Buffer.from(JSON.stringify(body));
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

// ---- الزرع: مالك + عربيته + مكانين + عميل ----
const OW = 'OW-TRIP1', CL = 'CD-TRIP1';
ins('parties', { code: OW, name: 'مالك نقلات', type: 'مالك فرد', status: 'نشط', approval: 'معتمد', phone: '01000000041', national_id: '29001011239999' });
ins('parties', { code: CL, name: 'عميل نقلات', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', phone: '01000000042' });
ins('places', { code: 'PL-TA', name: 'الإسكندرية — الدخيلة', name_en: 'Alexandria Dekheila', active: 1, lat: 31.1, lng: 29.8 });
ins('places', { code: 'PL-TB', name: 'القاهرة — العبور', name_en: 'Cairo Obour', active: 1, lat: 30.2, lng: 31.4 });
ins('trucks', { code: 'TR-TRIP1', head_plate: 'TRP 9001', type: 'تريلا ستارة', status: 'متاحة', owner1: OW, supplier: OW, approval: 'معتمد' });
ins('trucks', { code: 'TR-TRIP2', head_plate: 'TRP 9002', type: 'تريلا ستارة', status: 'متاحة', owner1: 'OW-OTHER', supplier: 'OW-OTHER', approval: 'معتمد' });
const U_OWNER = Number(ins('users', { username: 'ow_trip', name: 'مالك', role: 'portal', salt: 's', hash: 'h', active: 1, must_change: 0, party: OW, perms: JSON.stringify({}) }).lastInsertRowid);
const U_CLIENT = Number(ins('users', { username: 'cl_trip', name: 'عميل', role: 'portal', salt: 's', hash: 'h', active: 1, must_change: 0, party: CL, perms: JSON.stringify({}) }).lastInsertRowid);
const T_OWNER = ses(U_OWNER, 'ow'), T_CLIENT = ses(U_CLIENT, 'cl');

(async () => {
  // الكاش بيتبني أول قراءة — بنجبره يقرا الزرع بدل ما يفضل على حالته الفاضية
  try { D.bump(); require('../compute').computeAll(); } catch (e) { console.log('warm', e && e.message); }

  // ١) إنشاء نقلة بأسماء الأماكن (اللي الراوت كان بيقراها)
  let r = await call('POST', '/api/portal/ops', T_OWNER, { truck: 'TR-TRIP1', from_place: 'الإسكندرية — الدخيلة', to_place: 'القاهرة — العبور', cargo: 'أسمنت', tons: 28, start_date: '2027-01-03' });
  let j = J(r);
  ok(r.status === 200, 'المالك ينشئ نقلة بأسماء الأماكن = ٢٠٠ (مش ٥٠٠)', r.status + ' ' + String(r.body).slice(0, 200));
  const code = (j && j.code) || '';
  const row = code ? D.db.prepare('SELECT * FROM operations WHERE code=?').get(code) : null;
  ok(!!row, 'النقلة اتحفظت في الجدول', code);
  ok(row && String(row.truck || '') === 'TR-TRIP1', 'العربية صح على النقلة', row && row.truck);
  ok(row && String(row.from_place_id || '') === 'PL-TA', 'مكان التحميل اتكتب في from_place_id', row && row.from_place_id);
  ok(row && String(row.to_place_id || '') === 'PL-TB', 'مكان التنزيل اتكتب في to_place_id', row && row.to_place_id);
  ok(row && String(row.status || '') === 'طلب', 'حالة النقلة «طلب»', row && row.status);
  ok(row && Number(row.tons) === 28, 'الحمولة اتكتبت', row && row.tons);

  // ٢) إنشاء بكودات الأماكن
  r = await call('POST', '/api/portal/ops', T_OWNER, { truck: 'TR-TRIP1', from_place_id: 'PL-TB', to_place_id: 'PL-TA', cargo: 'حديد' });
  j = J(r);
  ok(r.status === 200, 'إنشاء بكودات الأماكن = ٢٠٠', r.status + ' ' + String(r.body).slice(0, 160));
  const row2 = j && j.code ? D.db.prepare('SELECT * FROM operations WHERE code=?').get(j.code) : null;
  ok(row2 && String(row2.from_place_id) === 'PL-TB' && String(row2.to_place_id) === 'PL-TA', 'الكودات اتحفظت زي ما هي', row2 && [row2.from_place_id, row2.to_place_id]);

  // ٣) مكان مش مسجل ⇒ ٤٠٠ برسالة، مش ٥٠٠
  r = await call('POST', '/api/portal/ops', T_OWNER, { truck: 'TR-TRIP1', from_place: 'مكان وهمي مش موجود', to_place: 'القاهرة — العبور' });
  ok(r.status === 400 && /الأماكن/.test(String(r.body || '')), 'مكان مش مسجل ⇒ ٤٠٠ مش ٥٠٠', r.status + ' ' + String(r.body).slice(0, 160));
  ok(!/UNKNOWN-COLUMN/.test(String(r.body || '')), 'مفيش أثر لعيب الأعمدة');

  // ٤) مكان ناقص ⇒ ٤٠٠
  r = await call('POST', '/api/portal/ops', T_OWNER, { truck: 'TR-TRIP1', to_place: 'القاهرة — العبور' });
  ok(r.status === 400, 'مكان التحميل ناقص ⇒ ٤٠٠', r.status + ' ' + String(r.body).slice(0, 160));

  // ٥) عميل على المسار ⇒ ٤٠٣
  r = await call('POST', '/api/portal/ops', T_CLIENT, { truck: 'TR-TRIP1', from_place: 'الإسكندرية — الدخيلة', to_place: 'القاهرة — العبور' });
  ok(r.status === 403, 'عميل على مسار إنشاء النقلة = ٤٠٣', r.status + ' ' + String(r.body).slice(0, 120));

  // ٦) عربية حد تاني ⇒ ٤٠٣
  r = await call('POST', '/api/portal/ops', T_OWNER, { truck: 'TR-TRIP2', from_place: 'الإسكندرية — الدخيلة', to_place: 'القاهرة — العبور' });
  ok(r.status === 403, 'عربية مالك تاني = ٤٠٣', r.status + ' ' + String(r.body).slice(0, 120));

  // ٧) الاعتماد هو اللي بيخليها تظهر في بوابته: النقلة الجديدة بتستنى اعتماد المكتب
  //    (نفس قاعدة أي نقلة معلّقة: اللي بيظهر في البوابة هو المعتمد).
  const dbRow = D.db.prepare('SELECT approval FROM operations WHERE code=?').get(code) || {};
  ok(String(dbRow.approval || '') !== 'معتمد', 'النقلة الجديدة بانتظار اعتماد المكتب', dbRow.approval);
  r = await call('GET', '/api/portal/home', T_OWNER); j = J(r);
  ok(!((j && j.shipments) || []).some((o) => o.code === code), 'وقبل الاعتماد مش ظاهرة في بوابته', ((j && j.shipments) || []).map((o) => o.code));
  D.db.prepare("UPDATE operations SET approval='معتمد' WHERE code=?").run(code); D.bump();
  r = await call('GET', '/api/portal/home', T_OWNER); j = J(r);
  const ops = (j && j.shipments) || [];
  ok(ops.some((o) => o.code === code), 'وبعد اعتماد المكتب بتظهر في بوابته على عربيته', ops.map((o) => o.code));

  console.log('\n' + (fails ? '✗ FAILED' : '✓ PASSED') + ' — ' + passes + ' passed, ' + fails + ' failed');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error('THROW', e && e.stack || e); process.exit(1); });
