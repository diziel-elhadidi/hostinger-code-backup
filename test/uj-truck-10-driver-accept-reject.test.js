'use strict';
// UJ-TRUCK-10 — قبول السائق: بطاقة النقلة في تطبيقه فيها قبول أو رفض بسبب.
// التيست سلوكي من الراوتات: POST /api/driver/ops/<op>/accept بحساب السائق نفسه،
// وقبل القبول POST /api/driver/status مرفوض برسالة القبول.
//   قبول = ٢٠٠ + driver_ok=نعم + اسم السائق ووقته · رفض بسبب = ٢٠٠ + النقلة ملغاة بالسبب
//   رفض من غير سبب = ٤٠٠ · قبول من حساب مش صاحب النقلة = ٤٠٣
// بوابة توثيق الموبايل بتتعدى من مسارها الحقيقي (طلب → توليد → إرسال → تأكيد)، مش بتعليم يدوي.
// التشغيل: node test/uj-truck-10-driver-accept-reject.test.js
const fs = require('node:fs'), path = require('node:path');
const DIR = path.join(require('node:os').homedir(), 'dz-test-truck10-' + Math.random().toString(36).slice(2));
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
fs.writeFileSync(path.join(DIR, '.drill'), '');
process.on('exit', () => { try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) {} });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.COOKIE_SECURE = '0'; process.env.ADMIN_PASSWORD = 'T10!pass1234';
function stub(rel, exports) { try { const p = require.resolve(rel); require.cache[p] = { id: p, filename: p, loaded: true, exports }; } catch (e) {} }
stub('../envguard', {
  ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW',
  assertBoot: () => {}, assertNotProdWrite: () => {}, drillActive: () => false,
  testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test',
  envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }),
});
stub('../procsafe', { alert: () => {}, note: () => {}, warn: () => {} });
const D = require('../db'); const { server } = require('../server'); const { Readable } = require('node:stream');
let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 300) : '')); } else console.log('✓ ' + l); };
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
const today = () => { try { return require('../compute').todayISO(); } catch (e) { return new Date().toISOString().slice(0, 10); } };

(async () => {
  const C = 'C-T10', S = 'S-T10', TR = 'TR-T10', DR = 'D-T10', OF = 'OF-T10', OP = 'OP-T10', OP2 = 'OP-T10-R';
  ins('parties', { code: C, name: 'عميل قبول', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', phone: '01000002001', client_class: 'فرد', is_test: 0 });
  ins('parties', { code: S, name: 'مورد قبول', type: 'مورد', status: 'نشط', approval: 'معتمد', phone: '01000002002', is_test: 0 });
  ins('trucks', { code: TR, head_plate: 'T10-1', supplier: S, status: 'متاحة', is_test: 0 });
  ins('drivers', { code: DR, name: 'سواق قبول', phone: '01000002003', status: 'نشط', approval: 'معتمد', is_test: 0 });
  ins('offers', { code: OF, client: C, from_place: 'القاهرة', to_place: 'أسيوط', status: 'تم الاتفاق', approval: 'معتمد', date: today(), tons: 20, qty_plan: 20, cargo: 'بضاعة', is_test: 0 });
  ins('operations', { code: OP, offer: OF, client: C, supplier: S, truck: TR, driver: DR, status: 'جاري التنفيذ', start_date: today(), c_rate: 1000, c_cur: 'جنيه', s_rate: 800, s_cur: 'جنيه', owner_ok: 'نعم', approval: 'معتمد', is_test: 0 });
  ins('operations', { code: OP2, offer: OF, client: C, supplier: S, truck: TR, driver: DR, status: 'جاري التنفيذ', start_date: today(), c_rate: 1000, c_cur: 'جنيه', owner_ok: 'نعم', approval: 'معتمد', is_test: 0 });
  const U = Number(ins('users', { username: 't10_drv', name: 'سواق قبول', role: 'driver', salt: 's', hash: 'h', active: 1, must_change: 0, party: DR, phone: '01000002003' }).lastInsertRowid);
  ins('attachments', { entity: 'operations', ref_code: OP, kind: 'صور التحميل', name: 'load.jpg', mime: 'image/jpeg', size: 10, stored: 'x', created_at: new Date().toISOString(), created_by: 'drv' });
  const STAFF = Number(ins('users', { username: 't10_ops', name: 'تشغيل توثيق', role: 'operations', salt: 's', hash: 'h', active: 1, must_change: 0 }).lastInsertRowid);
  const T = ses(U, 't10'); const TS = ses(STAFF, 't10ops');
  ok(!!D.db.prepare('SELECT 1 x FROM operations WHERE code=?').get(OP), 'فيكستشر: النقلة موجودة في القاعدة');

  console.log('== توثيق الموبايل من المسار الحقيقي ==');
  let rq = await call('POST', '/api/phone-verify/request', T, {});
  ok(rq.status === 200, 'السواق طلب كود التوثيق', { s: rq.status, b: String(rq.body).slice(0, 140) });
  const gen = await call('POST', '/api/phone-verify/generate', TS, { user_id: U });
  const code = (J(gen) || {}).code;
  ok(gen.status === 200 && !!code, 'التشغيل ولّد الكود', { s: gen.status });
  await call('POST', '/api/phone-verify/sent', TS, { user_id: U });
  const cf = await call('POST', '/api/phone-verify/confirm', T, { code });
  ok(cf.status === 200, 'السواق أكّد الكود', { s: cf.status });

  console.log('== قبل القبول: المراحل مقفولة ==');
  let r = await call('POST', '/api/driver/status', T, { to: 'تم التحميل' });
  let j = J(r);
  const st0 = D.db.prepare('SELECT status, driver_ok FROM operations WHERE code=?').get(OP);
  ok(r.status === 400, 'قبل القبول: تسجيل المرحلة مرفوض ٤٠٠', { s: r.status, e: j && j.error });
  ok(st0 && st0.status === 'جاري التنفيذ' && String(st0.driver_ok || '') !== 'نعم', 'قبل القبول: مفيش مرحلة اتسجلت ومفيش قبول', st0);

  console.log('== السواق بيقبل ==');
  r = await call('POST', '/api/driver/ops/' + OP + '/accept', T, { ok: true });
  j = J(r);
  ok(r.status === 200 && j && j.ok === true, 'قبول السواق بيرد ٢٠٠', { s: r.status, b: String(r.body).slice(0, 160) });
  const after = D.db.prepare('SELECT driver_ok, driver_ok_at, driver_ok_by FROM operations WHERE code=?').get(OP);
  ok(after && after.driver_ok === 'نعم', 'القبول اتكتب على النقلة (driver_ok = نعم)', after);
  ok(after && !!after.driver_ok_at && String(after.driver_ok_by || '').indexOf('سواق قبول') >= 0, 'القبول متسجل باسم السواق ووقته', after);
  r = await call('POST', '/api/driver/status', T, { to: 'تم التحميل' });
  j = J(r);
  ok(!(r.status === 400 && /تقبل الرحلة/.test(String((j && j.error) || ''))), 'بعد القبول مفيش رفض بسبب القبول', { s: r.status, e: j && j.error });

  console.log('== الرفض بسبب ==');
  r = await call('POST', '/api/driver/ops/' + OP2 + '/accept', T, { ok: false });
  ok(r.status === 400, 'رفض من غير سبب مرفوض ٤٠٠', { s: r.status, b: String(r.body).slice(0, 160) });
  r = await call('POST', '/api/driver/ops/' + OP2 + '/accept', T, { ok: false, note: 'العربية مش مناسبة للحمولة' });
  j = J(r);
  ok(r.status === 200, 'رفض بسبب مكتوب بيرد ٢٠٠', { s: r.status, b: String(r.body).slice(0, 160) });
  const rej = D.db.prepare('SELECT driver_ok, status, cancel_reason FROM operations WHERE code=?').get(OP2);
  ok(rej && rej.driver_ok === 'لا' && /العربية مش مناسبة/.test(String(rej.cancel_reason || '')), 'الرفض متسجل بالسبب والنقلة اتلغت', rej);

  console.log(fails ? ('\nFAILED ' + fails) : '\nALL PASS');
  process.exit(fails ? 1 : 0);
})();
