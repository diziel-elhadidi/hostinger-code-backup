'use strict';
// UJ-PRICE-10 — النشر وطلب العروض من الوكلاء: «مهلة الرد بالساعات وملاحظة للوكلاء».
// التيست سلوكي من الراوت POST /api/agent-publish/publish بحساب تشغيل:
//   من غير مهلة = ٤٠٠ · مهلة برّه ١..٧٢٠ = ٤٠٠ · مهلة ٢٤ + ملاحظة = ٢٠٠ والمهلة والميعاد والملاحظة متسجلين
//   والنشر التاني لنفس الوكيل على نفس الطلب = ٤٠٠ (مفيش طلب مكرر)
// التشغيل: node test/uj-price-10-agent-publish-hours-note.test.js
const fs = require('node:fs'), path = require('node:path');
const DIR = path.join(require('node:os').homedir(), 'dz-test-price10-' + Math.random().toString(36).slice(2));
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
fs.writeFileSync(path.join(DIR, '.drill'), '');
process.on('exit', () => { try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) {} });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.COOKIE_SECURE = '0'; process.env.ADMIN_PASSWORD = 'P10!pass1234';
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
  const C = 'C-P10', AG = 'AG-P10', TR = 'TR-P10', OF = 'OF-P10';
  ins('parties', { code: C, name: 'عميل نشر', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', phone: '01000003001', client_class: 'فرد', is_test: 0 });
  ins('agents', { code: AG, name: 'وكيل نشر', phone: '01000003002', status: 'نشط' });
  ins('parties', { code: AG, name: 'وكيل نشر', type: 'وكيل', status: 'نشط', approval: 'معتمد', phone: '01000003002', is_test: 0 });
  ins('trucks', { code: TR, head_plate: 'P10-1', type: 'جامبو', status: 'متاحة', is_test: 0 });
  try { ins('truck_agents', { agent: AG, truck: TR, status: 'active' }); } catch (e) { console.log('ملاحظة: جدول truck_agents مش بنفس الأعمدة على الكوميت ده — الفيكستشر بيكمّل والقياس على مسار النشر'); }
  ins('offers', { code: OF, client: C, from_place: 'القاهرة', to_place: 'أسيوط', status: 'تم الاتفاق', approval: 'معتمد', date: today(), tons: 4, qty_plan: 4, cargo: 'بضاعة', truck_type: 'جامبو', is_test: 0 });
  const U = Number(ins('users', { username: 'p10_ops', name: 'تشغيل نشر', role: 'operations', salt: 's', hash: 'h', active: 1, must_change: 0 }).lastInsertRowid);
  const T = ses(U, 'p10');
  ok(!!D.db.prepare('SELECT 1 x FROM offers WHERE code=?').get(OF), 'فيكستشر: الطلب موجود في القاعدة');
  try { ok(Number(D.db.prepare('SELECT COUNT(*) c FROM truck_agents').get().c) >= 1, 'فيكستشر: فيه ربط وكيل-شاحنة في القاعدة'); } catch (e) { console.log('ملاحظة: جدول truck_agents مش موجود على الكوميت ده — مش موضوع البند'); }

  console.log('== المهلة إلزامية ==');
  let r = await call('POST', '/api/agent-publish/publish', T, { offer: OF, agents: [AG], note: 'ملاحظة' });
  let j = J(r);
  ok(r.status === 400 && /مهلة الرد/.test(String((j && j.error) || '')), 'من غير مهلة: ٤٠٠ برسالة المهلة', { s: r.status, e: j && j.error });
  r = await call('POST', '/api/agent-publish/publish', T, { offer: OF, agents: [AG], hours: 999 });
  ok(r.status === 400, 'مهلة ٩٩٩ ساعة (برّه ١..٧٢٠): ٤٠٠', { s: r.status, b: String(r.body).slice(0, 160) });

  console.log('== نشر بمهلة ٢٤ ساعة وملاحظة ==');
  const NOTE = 'التحميل من مخزن القاهرة بكرة الصبح';
  const t0 = Date.now();
  r = await call('POST', '/api/agent-publish/publish', T, { offer: OF, agents: [AG], hours: 24, note: NOTE });
  j = J(r) || {};
  ok(r.status === 200, 'النشر بيرد ٢٠٠', { s: r.status, b: String(r.body).slice(0, 200) });
  ok(Number(j.hours) === 24, 'المهلة راجعة بالساعات (٢٤)', j.hours);
  ok(String(j.note || '') === NOTE, 'الملاحظة راجعة زي ما اتكتبت', j.note);
  const dl = Date.parse(String(j.deadline || ''));
  ok(Number.isFinite(dl) && Math.abs(dl - (t0 + 24 * 3600e3)) < 3 * 60e3, 'الميعاد = دلوقتي + ٢٤ ساعة', j.deadline);


  console.log('== متسجل على الطلب ==');
  const lst = await call('GET', '/api/agent-publish/list?offer=' + OF, T);
  const lj = J(lst) || {};
  const rows = (lj.rows || []).filter((x) => x.agent === AG);
  const row = rows[0] || {};
  ok(lst.status === 200 && rows.length === 1, 'طلب العرض اتسجل للوكيل مرة واحدة', { s: lst.status, n: rows.length });
  ok(Number(row.hours) === 24, 'المهلة متسجلة على الطلب (٢٤ ساعة)', row.hours);
  ok(String(row.note || '') === NOTE, 'الملاحظة متسجلة على الطلب', row.note);
  const dl2 = Date.parse(String(row.deadline || ''));
  ok(Number.isFinite(dl2) && Math.abs(dl2 - (t0 + 24 * 3600e3)) < 3 * 60e3, 'ميعاد الرد متسجل = دلوقتي + ٢٤ ساعة', row.deadline);
  ok(['pending', 'blocked'].indexOf(String(row.status || '')) >= 0, 'حالة الطلب «بانتظار الرد» أو «الرسالة ما خرجتش»', row.status);

  console.log('== مفيش نشر مكرر ==');
  r = await call('POST', '/api/agent-publish/publish', T, { offer: OF, agents: [AG], hours: 12 });
  ok(r.status === 400, 'نشر تاني لنفس الوكيل على نفس الطلب: ٤٠٠', { s: r.status, b: String(r.body).slice(0, 160) });

  console.log(fails ? ('\nFAILED ' + fails) : '\nALL PASS');
  process.exit(fails ? 1 : 0);
})();
