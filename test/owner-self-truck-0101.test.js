'use strict';
// test/owner-self-truck-0101.test.js — ١ يناير ٢٠٢٧ · OWNER-SELF-TRUCK
// المالك يسجّل عربيته بنفسه من بوابته: بيانات + صور زوايا + تدخل مراجعة.
// التيست بيسأل السيرفر نفسه (نفس نمط test/uj-claim-truck-portal.test.js):
//   صاحب الحساب يسجّل (200) · العضو من غير منحة الأسطول (403) · التسجيل بيدخل «بانتظار الموافقة»
//   رفع صورة على العربية (200) · الزاوية بتتسجل بالمفتاح (front) · الناقص بينقص فعلًا
//   عميل على عربية غيره (403/404) · لوحة مكررة (400)
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

let fails = 0, passes = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { passes++; console.log('✓ ' + l); } };

const DIR = require('./_drill').mk('ownerselftruck-');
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
const M = require('../meta');
const { server } = require('../server');
const { Readable } = require('node:stream');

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

// ---- الزرع: مالك فرد + عضو في فريقه + عميل ----
const OW = 'OW-OT1', CL = 'CD-OT1';
ins('parties', { code: OW, name: 'مالك فرد للفحص', type: 'مالك فرد', status: 'نشط', approval: 'معتمد', phone: '01000000031', national_id: '29001011234567', is_test: 1 });
ins('parties', { code: CL, name: 'عميل للفحص', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', phone: '01000000032', is_test: 1 });
const U_OWNER = Number(ins('users', { username: 'ow_self', name: 'مالك', role: 'portal', salt: 's', hash: 'h', active: 1, must_change: 0, party: OW, perms: JSON.stringify({}) }).lastInsertRowid);
const U_MEMBER = Number(ins('users', { username: 'ow_member', name: 'عضو', role: 'portal', salt: 's', hash: 'h', active: 1, must_change: 0, party: OW, perms: JSON.stringify({ member: true }) }).lastInsertRowid);
const U_CLIENT = Number(ins('users', { username: 'cl_self', name: 'عميل', role: 'portal', salt: 's', hash: 'h', active: 1, must_change: 0, party: CL, perms: JSON.stringify({}) }).lastInsertRowid);
const T_OWNER = ses(U_OWNER, 'ow'), T_MEMBER = ses(U_MEMBER, 'mb'), T_CLIENT = ses(U_CLIENT, 'cl');

const TYPE = ((M.DEFAULT_LISTS && M.DEFAULT_LISTS.truck_types) || ['تريلا ستارة'])[0];
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==';
const truckBody = (plate) => ({ head_plate: plate, type: TYPE, tons: 30, brand: 'مرسيدس', chassis: 'CHS-' + plate.replace(/\s/g, ''), license_owner_name: 'مالك فرد للفحص', head_exp: '2027-12-31', insurance_exp: '2027-12-31', license_start: '2026-01-01', work_areas: ['القاهرة', 'الجيزة'] });

(async () => {
  // ١) صاحب الحساب يسجّل عربيته بنفسه — من غير منحة الأسطول
  let r = await call('POST', '/api/portal/trucks', T_OWNER, truckBody('OT 1001'));
  let j = J(r);
  ok(r.status === 200, 'المالك يسجّل عربيته بنفسه = 200', r.status + ' ' + String(r.body).slice(0, 200));
  const code = (j && j.code) || '';
  ok(!!code, 'الرد فيه كود العربية', j);

  const row = code ? D.db.prepare('SELECT * FROM trucks WHERE code=?').get(code) : null;
  ok(!!row, 'العربية اتكتبت في الجدول', code);
  ok(row && String(row.owner1 || '') === OW, 'المالك اتكتب على العربية (owner1)', row && row.owner1);
  ok(row && String(row.supplier || '') === OW, 'supplier متزامن مع المالك', row && row.supplier);
  ok(row && String(row.approval || '') === 'بانتظار الموافقة', 'دخلت مراجعة الإدارة (بانتظار الموافقة)', row && row.approval);
  // البيانات اللي الفورم بيجمعها لازم تتكتب فعلًا (كانت بتتسقط بصمت في بوابة الحقول)
  ok(row && String(row.license_owner_name || '') === 'مالك فرد للفحص', 'اسم المالك في الرخصة اتكتب', row && row.license_owner_name);
  ok(row && String(row.poa_state || '') === 'مطابق', 'حالة التوكيل المحسوبة اتكتبت', row && row.poa_state);
  ok(row && !!String(row.work_areas || '').trim(), 'مناطق التشغيل اتكتبت', row && row.work_areas);

  // ٢) العضو (member) من غير منحة الأسطول — لسه ممنوع
  r = await call('POST', '/api/portal/trucks', T_MEMBER, truckBody('OT 1002'));
  ok(r.status === 403, 'عضو الفريق من غير منحة الأسطول = 403', r.status + ' ' + String(r.body).slice(0, 120));

  // ٣) العميل ما يسجّلش عربية من مسار المالك
  r = await call('POST', '/api/portal/trucks', T_CLIENT, truckBody('OT 1003'));
  ok(r.status >= 400, 'حساب عميل على مسار تسجيل عربية = مرفوض', r.status + ' ' + String(r.body).slice(0, 120));

  // ٤) لوحة مكررة = 400
  r = await call('POST', '/api/portal/trucks', T_OWNER, truckBody('OT 1001'));
  ok(r.status === 400, 'نفس اللوحة تاني = 400', r.status + ' ' + String(r.body).slice(0, 120));

  // ٥) الرئيسية بتوري العربية وحالة صورها
  r = await call('GET', '/api/portal/home', T_OWNER); j = J(r);
  const tv = ((j && j.trucks) || []).find((t) => t.code === code);
  ok(r.status === 200 && !!tv, 'العربية ظاهرة في بوابة المالك', j && (j.trucks || []).map((t) => t.code));
  ok(tv && tv.photos && tv.photos.complete === false && tv.photos.have === 0, 'صور الزوايا معلَّمة ناقصة (٠/٥)', tv && tv.photos);

  // ٦) رفع صورة على العربية من حساب المالك
  r = await call('POST', '/api/attachments', T_OWNER, { entity: 'trucks', code, kind: 'صورة', name: 'front.png', data: PNG });
  j = J(r);
  ok(r.status === 200, 'المالك يرفع صورة على عربيته = 200', r.status + ' ' + String(r.body).slice(0, 200));
  const attId = (j && (j.id || (j.attachment && j.attachment.id))) || 0;
  ok(!!attId, 'المرفق رجع بمعرّف', j);

  // ٧) تسجيل الزاوية بالمفتاح
  r = await call('POST', '/api/truck-photos', T_OWNER, { truck: code, angle: 'front', attachment_id: attId });
  ok(r.status === 200, 'تسجيل زاوية «أمامية» بالمفتاح = 200', r.status + ' ' + String(r.body).slice(0, 200));

  // ٨) الناقص بينقص فعلًا
  r = await call('GET', '/api/truck-photos/gaps/' + encodeURIComponent(code), T_OWNER); j = J(r);
  ok(r.status === 200, 'المالك يقرا الناقص = 200', r.status + ' ' + String(r.body).slice(0, 160));
  ok(j && Array.isArray(j.missing_keys) && !j.missing_keys.includes('front'), '«أمامية» خرجت من الناقص', j && j.missing_keys);
  ok(j && Array.isArray(j.missing_keys) && j.missing_keys.length === 4, 'فاضل ٤ زوايا من ٥', j && j.missing_keys);

  // ٩) زاوية بالمفتاح الغلط (الاسم العربي) = 400
  r = await call('POST', '/api/truck-photos', T_OWNER, { truck: code, angle: 'أمامية', attachment_id: attId });
  ok(r.status === 400, 'الزاوية بالاسم العربي مرفوضة (المفتاح هو الصح)', r.status + ' ' + String(r.body).slice(0, 120));

  // ١٠) عميل على عربية غيره
  r = await call('GET', '/api/truck-photos/gaps/' + encodeURIComponent(code), T_CLIENT);
  ok(r.status === 403, 'عميل يقرا صور عربية غيره = 403', r.status + ' ' + String(r.body).slice(0, 120));
  r = await call('POST', '/api/attachments', T_CLIENT, { entity: 'trucks', code, kind: 'صورة', name: 'x.png', data: PNG });
  ok(r.status === 404 || r.status === 403, 'عميل يرفع صورة على عربية غيره = مرفوض', r.status + ' ' + String(r.body).slice(0, 120));

  // ١١) المستندات والمصروفات لسه محتاجة منحة الأسطول (القرار القديم ما اتفتحش)
  r = await call('POST', '/api/portal/trucks/' + encodeURIComponent(code) + '/docs', T_OWNER, { kind: 'رخصة العربية', name: 'lic.png', data: PNG });
  ok(r.status === 403, 'رفع مستند العربية لسه محتاج منحة الأسطول = 403', r.status + ' ' + String(r.body).slice(0, 120));

  // ١٢) قرار محمد (١ يناير ٤:٣٦ م): الفلاج owner_gate_enforce بيمنع التسجيل من أصله —
  //     مسار «مستني توكيل» (تسجيل بعربية واسم رخصة مختلف ثم رفع التوكيل بعدين) مبقاش يعدّي.
  D.setSetting('owner_gate_enforce', true);
  r = await call('POST', '/api/portal/trucks', T_OWNER, Object.assign(truckBody('OT 1004'), { license_owner_name: 'اسم تاني خالص' }));
  ok(r.status === 400, 'الفلاج مفتوح + اسم الرخصة مختلف ⇒ ٤٠٠ (مفيش «مستني توكيل»)', r.status + ' ' + String(r.body).slice(0, 160));
  ok(!D.db.prepare('SELECT 1 AS x FROM trucks WHERE head_plate=?').get('OT 1004'), 'ومفيش صف عربية اتكتب للطلب المرفوض');
  r = await call('POST', '/api/portal/trucks', T_OWNER, truckBody('OT 1005'));
  ok(r.status === 200, 'الفلاج مفتوح + بيانات مكتملة ومطابقة ⇒ ٢٠٠', r.status + ' ' + String(r.body).slice(0, 160));
  const row5 = D.db.prepare('SELECT * FROM trucks WHERE head_plate=?').get('OT 1005') || {};
  ok(String(row5.poa_state || '') === 'مطابق', 'والحالة «مطابق» مش «مستني توكيل»', row5.poa_state);
  D.setSetting('owner_gate_enforce', false);

  console.log('\n' + (fails ? '✗ FAILED' : '✓ PASSED') + ' — ' + passes + ' passed, ' + fails + ' failed');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error('THROW', e && e.stack || e); process.exit(1); });
