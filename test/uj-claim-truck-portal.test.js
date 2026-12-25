'use strict';
// test/uj-claim-truck-portal.test.js — 2026-12-22 · UJ-CLAIM-01 + UJ-TRUCK-01
// مسارات بوابة العميل للمطالبات وجواز الشاحنة. التيست بيسأل السيرفر نفسه:
//   مطالبة العميل ٢٠٠ · مطالبة عميل تاني ٤٠٤ · موظف على مسار العميل ٤٠٤ · رفع نوع غلط ٤٠٠ · رفع كبير ٤١٣ · شاحنة غيري ٤٠٤
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

let fails = 0, passes = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { passes++; console.log('✓ ' + l); } };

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

ok(cols('claims').size > 0, 'جدول claims موجود قبل الزرع', [...cols('claims')].length);
ok(cols('incidents').size > 0, 'جدول incidents موجود');

// عميلين + موظف
const PA = 'C-AAA', PB = 'C-BBB';
ins('parties', { code: PA, name: 'عميل أ', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', phone: '01000000001', email: 'a@x.co', is_test: 0 });
ins('parties', { code: PB, name: 'عميل ب', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', phone: '01000000002', email: 'b@x.co', is_test: 0 });
const UA = Number(ins('users', { username: 'cl_a', name: 'عميل أ', role: 'portal', salt: 's', hash: 'h', active: 1, must_change: 0, party: PA, email: 'a@x.co' }).lastInsertRowid);
const UB = Number(ins('users', { username: 'cl_b', name: 'عميل ب', role: 'portal', salt: 's', hash: 'h', active: 1, must_change: 0, party: PB, email: 'b@x.co' }).lastInsertRowid);
const US = Number(ins('users', { username: 'st_admin', name: 'موظف', role: 'admin', active: 1, email_verified: 1, email: 's@x.co', password: D.hashPw('pw') }).lastInsertRowid);
const TA = ses(UA, 'a'), TB = ses(UB, 'b'), TS = ses(US, 's');

// حوادث ومطالبات
ins('incidents', { code: 'IC-A1', date: '2026-12-20', type: 'تلف بضاعة', title: 'تلف', status: 'مفتوح' });
ins('incidents', { code: 'IC-B1', date: '2026-12-20', type: 'تأخير', title: 'تأخير', status: 'مفتوح' });
ins('claims', { code: 'CLM-A1', incident: 'IC-A1', date: '2026-12-20', party: PA, amount: 5000, status: 'مفتوحة', docs: JSON.stringify(['صورة التلف']), history: JSON.stringify([{ at: '2026-12-20T10:00:00Z', label: 'فتح المطالبة', note: 'من التشغيل' }]), created_at: '2026-12-20T10:00:00Z', created_by: 'ops' });
ins('claims', { code: 'CLM-B1', incident: 'IC-B1', date: '2026-12-20', party: PB, amount: 700, status: 'مفتوحة', docs: '[]', history: '[]', created_at: '2026-12-20T11:00:00Z', created_by: 'ops' });

// شاحنة للعميل أ
ins('trucks', { code: 'TR-A1', head_plate: 'ABC-123', plate: 'ABC-123', brand: 'مرسيدس', model: 'أكتروس', year: 2019, status: 'نشط', license_exp: '2027-01-01', insurance_exp: '2020-01-01', owner1: PA });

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

(async () => {
  // ١) قايمة مطالبات العميل أ
  let r = await call('GET', '/api/portal/claims', TA);
  let j = J(r);
  ok(r.status === 200, 'قايمة مطالبات العميل = 200', r.status + ' ' + String(r.body).slice(0, 120));
  ok(!!(j && Array.isArray(j.claims)), 'الرد فيه claims[]', j && Object.keys(j));
  const mine = (j && j.claims || []).find((c) => c.code === 'CLM-A1');
  ok(!!mine, 'مطالبة العميل ظاهرة', (j && j.claims || []).map((c) => c.code));
  ok(!(j && j.claims || []).some((c) => c.code === 'CLM-B1'), 'مطالبة عميل تاني مش ظاهرة');
  ok(mine && mine.amount === 5000, 'amount من الداتابيز', mine && mine.amount);
  ok(mine && mine.docs_count === 1, 'docs_count من الداتابيز', mine && mine.docs_count);
  ok(mine && mine.type === 'تلف بضاعة', 'type من الحادث', mine && mine.type);
  ok(mine && !!mine.last_update, 'last_update موجود', mine && mine.last_update);

  // ٢) تفاصيل مطالبة العميل
  r = await call('GET', '/api/portal/claims/CLM-A1', TA); j = J(r);
  ok(r.status === 200, 'تفاصيل مطالبة العميل = 200', r.status + ' ' + String(r.body).slice(0, 120));
  ok(!!(j && j.code === 'CLM-A1' && Array.isArray(j.timeline) && Array.isArray(j.docs) && 'amount' in j && 'payout' in j), 'عقد التفاصيل كامل', j && Object.keys(j));
  ok(j && j.timeline.length >= 1 && j.timeline[0].label, 'timeline فيه عنصر باسم', j && j.timeline);
  ok(j && j.docs.some((d) => d.name === 'صورة التلف'), 'المستند القديم ظاهر', j && j.docs);

  // ٣) عميل تاني على نفس الكود = ٤٠٤
  r = await call('GET', '/api/portal/claims/CLM-A1', TB);
  ok(r.status === 404, 'مطالبة عميل تاني = 404 (مش 403)', r.status);

  // ٤) موظف على مسار العميل
  r = await call('GET', '/api/portal/claims', TS);
  ok(r.status === 403, 'موظف على مسار العميل = 403 (بوابة الأطراف بس — حارس البوابة نفسه)', r.status + ' ' + String(r.body).slice(0, 80));

  // ٥) رفع مستند — عميل تاني = ٤٠٤
  r = await call('POST', '/api/portal/claims/CLM-A1/doc', TB, { name: 'x.png', data: 'iVBORw0KGgo=' });
  ok(r.status === 404, 'رفع على مطالبة غيري = 404', r.status);

  // ٦) نوع غلط = ٤٠٠
  r = await call('POST', '/api/portal/claims/CLM-A1/doc', TA, { name: 'virus.exe', data: Buffer.from('MZ').toString('base64') });
  ok(r.status === 400, 'رفع نوع غير مسموح = 400', r.status + ' ' + String(r.body).slice(0, 100));

  // ٧) ملف كبير = ٤١٣
  const big = Buffer.alloc(11 * 1024 * 1024, 1).toString('base64');
  r = await call('POST', '/api/portal/claims/CLM-A1/doc', TA, { name: 'big.png', data: big });
  ok(r.status === 413, 'رفع ملف ١١ ميجا = 413', r.status + ' ' + String(r.body).slice(0, 100));

  // ٨) رفع سليم (PNG صغير حقيقي) = ٢٠٠
  const png = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c6360000002000100ffff03000006000557bfabd40000000049454e44ae426082', 'hex');
  r = await call('POST', '/api/portal/claims/CLM-A1/doc', TA, { name: 'تلف.png', data: png.toString('base64') });
  j = J(r);
  ok(r.status === 200 && j && j.ok && j.doc && j.doc.id, 'رفع صورة سليمة = 200 ومعه doc.id', r.status + ' ' + String(r.body).slice(0, 120));
  const newId = j && j.doc && j.doc.id;
  r = await call('GET', '/api/portal/claims/CLM-A1', TA); j = J(r);
  ok(j && j.docs.some((d) => String(d.id) === String(newId) && d.mime), 'المستند المرفوع ظاهر بالـid والـmime', j && j.docs.length);

  // ٩) الشاحنة
  r = await call('GET', '/api/portal/truck/TR-A1', TA); j = J(r);
  ok(r.status === 200, 'جواز الشاحنة = 200', r.status + ' ' + String(r.body).slice(0, 120));
  ok(j && j.plate === 'ABC-123' && 'make_model' in j && 'docs' in j && 'assigned_driver' in j && Array.isArray(j.photos), 'عقد الشاحنة كامل', j && Object.keys(j));
  ok(j && j.docs && j.docs.license && j.docs.license.expires_at === '2027-01-01' && j.docs.license.ok === true, 'الترخيص ساري', j && j.docs);
  ok(j && j.docs && j.docs.insurance && j.docs.insurance.ok === false, 'التأمين منتهي = ok:false', j && j.docs);
  r = await call('GET', '/api/portal/truck/TR-A1', TB);
  ok(r.status === 404, 'شاحنة عميل تاني = 404', r.status);

  // ١٠) عربية مسندة لرحلة العميل ومش ملكه (عيب ستيدج 130d9059: كانت ٤٠٤)
  ins('trucks', { code: 'TR-A2', head_plate: 'XYZ-999', plate: 'XYZ-999', brand: 'مان', model: 'TGS', year: 2020, status: 'نشط', license_exp: '2027-05-01', insurance_exp: '2027-05-01', owner1: 'S-OTHER' });
  ins('offers', { code: 'OF-A2', client: PA, status: 'تم الاتفاق', is_test: 0 });
  ins('operations', { code: 'OP-A2', offer: 'OF-A2', truck: 'TR-A2', status: 'جاري التنفيذ', approval: 'معتمد', is_test: 0 });
  r = await call('GET', '/api/portal/truck/TR-A2', TA); j = J(r);
  ok(r.status === 200, 'عربية مسندة لرحلة العميل (مش ملكه) = 200', r.status + ' ' + String(r.body).slice(0, 100));
  ok(j && j.plate === 'XYZ-999', 'بياناتها صح', j && j.plate);
  r = await call('GET', '/api/portal/truck/TR-A2', TB);
  ok(r.status === 404, 'ونفس العربية لعميل تاني = 404', r.status);

  // ١١) جدول المطالبات مش موجود (مفيش مطالبة اتفتحت) → ٢٠٠ بقايمة فاضية مش ٥٠٠
  try { D.db.exec('DROP TABLE IF EXISTS claims'); } catch (e) {}
  r = await call('GET', '/api/portal/claims', TA); j = J(r);
  ok(r.status === 200 && j && Array.isArray(j.claims), 'جدول المطالبات ناقص = ٢٠٠ بقايمة فاضية', r.status + ' ' + String(r.body).slice(0, 90));

  // ١٢) ensure من الراوت نفسه — الجدول رجع بعد النداء، مش معتمد على جوب برّه
  const hasClaims = () => { try { return !!D.db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='claims'").get(); } catch (e) { return false; } };
  ok(hasClaims(), 'الراوت عمل جدول المطالبات تاني بنفسه (claimstore.ensure من الراوت)', hasClaims());

  // ١٣) الفشل مش مخفي ورا ٢٠٠ — لو ensure وقع، الراوت بيسجّل swallowed_write
  const csPath = require.resolve('../claimstore'), psPath = require.resolve('../procsafe');
  const realCS = require.cache[csPath], realPS = require.cache[psPath];
  const notes = [];
  const realPSMod = require.cache[psPath] ? require.cache[psPath].exports : require('../procsafe');
  const spyPS = Object.assign({}, realPSMod, { note: (k, e, x) => { notes.push([k, String((e && e.message) || e)]); return undefined; } });
  require.cache[psPath] = { id: psPath, filename: psPath, loaded: true, exports: spyPS };
  const realCSMod = require.cache[csPath] ? require.cache[csPath].exports : require('../claimstore');
  const spyCS = Object.assign({}, realCSMod, { ensure: () => { throw new Error('boom-ensure'); } });
  require.cache[csPath] = { id: csPath, filename: csPath, loaded: true, exports: spyCS };
  try { D.db.exec('DROP TABLE IF EXISTS claims'); } catch (e) {}
  r = await call('GET', '/api/portal/claims', TA); j = J(r);
  ok(r.status === 200 && j && Array.isArray(j.claims) && j.claims.length === 0, 'ensure وقع → ٢٠٠ بقايمة فاضية (مش ٥٠٠ للعميل)', r.status + ' ' + String(r.body).slice(0, 90));
  ok(notes.some((n) => n[0] === 'swallowed_write' && /boom-ensure/.test(n[1])), 'الفشل متسجل في procsafe — مش مخفي ورا ٢٠٠', JSON.stringify(notes));
  if (realPS) require.cache[psPath] = realPS; else delete require.cache[psPath];
  if (realCS) require.cache[csPath] = realCS; else delete require.cache[csPath];

  console.log(fails ? ('\nFAILED=' + fails) : '\nALL PASS (' + passes + ')');
  console.log('COUNTER ok=' + passes + ' bad=' + fails);
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.log('CRASH ' + (e && e.stack || e)); process.exit(1); });
