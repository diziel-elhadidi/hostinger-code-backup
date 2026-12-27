'use strict';
// UJ-DRIVER-08 — تسجيل المراحل الخمس: أزرار السواق الخمسة تيجي من السيرفر، والحالة على النقلة
// بتتغير مع ثلاث منهم بس.
// التيست سلوكي من الراوتات: GET /api/driver/home (أزرار المراحل في الرد) و POST /api/driver/status.
//   - الرد فيه الخمس أزرار بأسمائها من الشيت.
//   - «تم التحميل» و«بدأت التحرك إلى موقع التسليم» و«تم التسليم» بيغيّروا حالة النقلة.
//   - «وصلت إلى موقع التحميل» (arrive-load) بيتسجل من غير ما يغيّر الحالة.
// بوابة توثيق الموبايل بتتعدى من مسارها الحقيقي.
// التشغيل: node test/uj-driver-08-five-stage-buttons.test.js
const fs = require('node:fs'), path = require('node:path');
const DIR = path.join(require('node:os').homedir(), 'dz-test-drv08-' + Math.random().toString(36).slice(2));
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
fs.writeFileSync(path.join(DIR, '.drill'), '');
process.on('exit', () => { try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) {} });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.COOKIE_SECURE = '0'; process.env.ADMIN_PASSWORD = 'D08!pass1234';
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
const FIVE = ['وصلت إلى موقع التحميل', 'تم التحميل', 'بدأت التحرك إلى موقع التسليم', 'وصلت إلى موقع التسليم', 'تم التسليم'];

(async () => {
  const C = 'C-D08', S = 'S-D08', TR = 'TR-D08', DR = 'D-D08', OF = 'OF-D08', OP = 'OP-D08';
  ins('parties', { code: C, name: 'عميل مراحل', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', phone: '01000004001', client_class: 'فرد', is_test: 0 });
  ins('parties', { code: S, name: 'مورد مراحل', type: 'مورد', status: 'نشط', approval: 'معتمد', phone: '01000004002', is_test: 0 });
  ins('trucks', { code: TR, head_plate: 'D08-1', supplier: S, status: 'متاحة', is_test: 0 });
  ins('drivers', { code: DR, name: 'سواق مراحل', phone: '01000004003', status: 'نشط', approval: 'معتمد', is_test: 0 });
  ins('offers', { code: OF, client: C, from_place: 'القاهرة', to_place: 'أسيوط', status: 'تم الاتفاق', approval: 'معتمد', date: today(), tons: 20, qty_plan: 20, cargo: 'بضاعة', is_test: 0 });
  ins('operations', { code: OP, offer: OF, client: C, supplier: S, truck: TR, driver: DR, status: 'جاري التنفيذ', start_date: today(), c_rate: 1000, c_cur: 'جنيه', s_rate: 800, s_cur: 'جنيه', owner_ok: 'نعم', driver_ok: 'نعم', approval: 'معتمد', is_test: 0 });
  ins('attachments', { entity: 'operations', ref_code: OP, kind: 'صور التحميل', name: 'load.jpg', mime: 'image/jpeg', size: 10, stored: 'x', created_at: new Date().toISOString(), created_by: 'drv' });
  // تحصيل معتمد على النقلة يفتح بوابة الدفع قبل «تم التحميل» (paygate: مستحق ١٠٪ + ٥٠٪ من سعر العميل)
  ins('attachments', { entity: 'operations', ref_code: OP, kind: 'إثبات تسليم (POD)', name: 'pod.jpg', mime: 'image/jpeg', size: 10, stored: 'x', created_at: new Date().toISOString(), created_by: 'drv' });
  ins('ledger', { date: today(), type: 'تحصيل من عميل', operation: OP, offer: OF, net: 600, currency: 'جنيه', review: 'معتمد', void: 'لا', created_at: new Date().toISOString(), created_by: 'acc' });
  const U = Number(ins('users', { username: 'd08_drv', name: 'سواق مراحل', role: 'driver', salt: 's', hash: 'h', active: 1, must_change: 0, party: DR, phone: '01000004003' }).lastInsertRowid);
  const STAFF = Number(ins('users', { username: 'd08_ops', name: 'تشغيل توثيق', role: 'operations', salt: 's', hash: 'h', active: 1, must_change: 0 }).lastInsertRowid);
  const T = ses(U, 'd08'); const TS = ses(STAFF, 'd08ops');
  ok(!!D.db.prepare('SELECT 1 x FROM operations WHERE code=?').get(OP), 'فيكستشر: النقلة موجودة في القاعدة');

  // توثيق الموبايل من المسار الحقيقي
  await call('POST', '/api/phone-verify/request', T, {});
  const gen = await call('POST', '/api/phone-verify/generate', TS, { user_id: U });
  await call('POST', '/api/phone-verify/sent', TS, { user_id: U });
  const cf = await call('POST', '/api/phone-verify/confirm', T, { code: (J(gen) || {}).code });
  ok(cf.status === 200, 'توثيق الموبايل عدّى من مساره', { s: cf.status });

  console.log('== أزرار المراحل من السيرفر ==');
  let r = await call('GET', '/api/driver/home', T);
  let j = J(r) || {};
  ok(r.status === 200, 'شاشة السواق بترد ٢٠٠', { s: r.status, b: String(r.body).slice(0, 160) });
  const cur = j.current || {};
  const labels = (cur.driver_stages || []).map((x) => String(x.label || x.name || ''));
  ok(labels.length >= 5, 'الرد فيه أزرار المراحل', labels);
  const missing = FIVE.filter((l) => labels.indexOf(l) < 0);
  ok(missing.length === 0, 'الخمس أزرار بأسمائها من الشيت', missing);

  console.log('== ثلاث مراحل بتغيّر الحالة ==');
  const st = () => (D.db.prepare('SELECT status FROM operations WHERE code=?').get(OP) || {}).status;
  r = await call('POST', '/api/driver/arrive-load', T, { code: OP });
  ok(r.status === 200, '«وصلت إلى موقع التحميل» بيتسجل ٢٠٠', { s: r.status, b: String(r.body).slice(0, 160) });
  ok(st() === 'جاري التنفيذ', '«وصلت إلى موقع التحميل» مايغيّرش حالة النقلة', st());
  r = await call('POST', '/api/driver/status', T, { to: 'تم التحميل' });
  ok(r.status === 200 && st() === 'تم التحميل', '«تم التحميل» بيغيّر الحالة لـ«تم التحميل»', { s: r.status, st: st(), b: String(r.body).slice(0, 160) });
  r = await call('POST', '/api/driver/status', T, { to: 'في الطريق' });
  ok(r.status === 200 && st() === 'في الطريق', '«بدأت التحرك إلى موقع التسليم» بيغيّر الحالة لـ«في الطريق»', { s: r.status, st: st(), b: String(r.body).slice(0, 160) });
  r = await call('POST', '/api/driver/status', T, { to: 'تم التسليم' });
  ok(r.status === 200 && st() === 'تم التسليم', '«تم التسليم» بيغيّر الحالة لـ«تم التسليم»', { s: r.status, st: st(), b: String(r.body).slice(0, 160) });
  console.log(fails ? ('\nFAILED ' + fails) : '\nALL PASS');
  process.exit(fails ? 1 : 0);
})();
