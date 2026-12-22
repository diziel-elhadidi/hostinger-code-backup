'use strict';
// ============================================================================
// test/uj-plan-router-routes.test.js — UJ-PLAN-8…18.3: كل مسار في /api/portal/plans/*
//   السبب المشترك (جرد «خطة البناء»): transportplans.serve كان بيتنادى بعد رمي في راوتر البوابة،
//   فكل مسارات الخطط كانت بترجع 404 من الرمي بدل ما توصل للموزّع.
//   الاختبار بيضرب كل مسار بسيسشن عميل ويطبع رد كل واحد، وبيتأكد إن الرد جاي من الموزّع نفسه.
//   node test/uj-plan-router-routes.test.js
// ============================================================================
const fs = require('node:fs'); const path = require('node:path');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 400) : '')); } else { pass++; console.log('✓ ' + l); } };
const DIR = require('./_drill').mk('planrouter-');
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
  req.headers = { host: '127.0.0.1', 'x-requested-with': 'app', cookie: 'sid=' + tok, 'content-length': String(payload.length) };
  if (payload.length) req.headers['content-type'] = 'application/json';
  req.socket = { remoteAddress: '127.0.0.1' };
  const chunks = []; let status = 0;
  const res = { statusCode: 200, setHeader: () => {}, getHeader: () => undefined, removeHeader: () => {}, writeHead: (s) => { status = s; }, write: (c) => { if (c) chunks.push(Buffer.from(c)); return true; }, end: (c) => { if (c) chunks.push(Buffer.from(c)); resolve({ status: status || res.statusCode, body: Buffer.concat(chunks).toString('utf8') }); }, on: () => {}, once: () => {}, emit: () => {} };
  try { server.emit('request', req, res); } catch (e) { resolve({ status: 0, body: 'THROW ' + e.message }); }
});
const J = (r) => { try { return JSON.parse(r.body); } catch (e) { return null; } };
const ROUTER_THROW = ['الطرف المرتبط بالحساب غير موجود', 'سجّل الدخول'];

(async () => {
  const P = 'C-PLAN';
  ins('parties', { code: P, name: 'عميل خطط', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', phone: '01000000150', email: 'plan@x.co', is_test: 0 });
  const U = Number(ins('users', { username: 'plan_u', name: 'عميل خطط', role: 'portal', salt: 's', hash: 'h', active: 1, must_change: 0, party: P, email: 'plan@x.co', perms: JSON.stringify({ accounts: true, request: true, owner: true }) }).lastInsertRowid);
  const T = ses(U, 'plan'); D.bump();

  // مسار بمسار: بنسجّل الرد ونشوف جاي من مين
  const seen = [];
  const hit = async (method, url, body, label) => {
    const r = await call(method, url, T, body); const j = J(r);
    const err = (j && (j.error || j.message)) || null;
    const routed = !(r.status === 404 && err && ROUTER_THROW.includes(err));
    seen.push({ label, method, url, status: r.status, err, routed });
    return { r, j, err, routed };
  };

  // ١) قايمة الخطط — لازم 200 وفيها plans
  let x = await hit('GET', '/api/portal/plans', null, 'قايمة الخطط');
  ok(x.r.status === 200 && x.j && Array.isArray(x.j.plans), 'GET /plans بيرد 200 بقايمة خطط', { s: x.r.status, e: x.err });

  // ٢) قوايم الخطة (الأنواع/الترددات/التصاريح)
  x = await hit('GET', '/api/portal/plans/lists', null, 'قوايم الخطة');
  ok(x.r.status === 200 && x.j && typeof x.j === 'object', 'GET /plans/lists بيرد 200', { s: x.r.status, e: x.err });

  // ٣) اقتراح خطة
  x = await hit('POST', '/api/portal/plans/suggest', { from_place: 'القاهرة', to_place: 'الإسكندرية', tons: 20 }, 'اقتراح');
  ok(x.r.status === 200, 'POST /plans/suggest بيرد 200', { s: x.r.status, e: x.err });

  // ٤) إنشاء خطة (UJ-PLAN-8) — والمفروض الحمولة تتسعّر
  x = await hit('POST', '/api/portal/plans', { name: 'خطة اختبار', from_place: 'القاهرة', to_place: 'الإسكندرية', tons: 20, trucks_count: 1, frequency: 'مرة واحدة' }, 'إنشاء خطة');
  const planId = x.j && x.j.id ? Number(x.j.id) : null;
  ok(x.r.status === 200 && planId, 'POST /plans بينشئ خطة وبيرجّع id', { s: x.r.status, e: x.err, id: planId });

  // ٥) قراءة خطة (UJ-PLAN-10)
  if (planId) {
    x = await hit('GET', '/api/portal/plans/' + planId, null, 'قراءة خطة');
    ok(x.r.status === 200 && x.j && Number(x.j.id) === planId, 'GET /plans/:id بيرجّع الخطة', { s: x.r.status, e: x.err });
  } else { ok(false, 'GET /plans/:id — مفيش خطة تتقرأ (الإنشاء فشل)'); }

  // ٦) تعديل (UJ-PLAN-11)
  if (planId) {
    x = await hit('PUT', '/api/portal/plans/' + planId, { tons: 25, notes: 'تعديل من الاختبار' }, 'تعديل');
    ok(x.r.status === 200, 'PUT /plans/:id بيرد 200', { s: x.r.status, e: x.err });
  } else ok(false, 'PUT /plans/:id — مفيش خطة تتعدّل');

  // ٧) نسخة (قالب) + فحص مخاطر + فحص سعر + مشاركة
  let copyId = null;
  if (planId) {
    x = await hit('POST', '/api/portal/plans/' + planId + '/copy', {}, 'نسخة');
    copyId = x.j && x.j.id ? Number(x.j.id) : null;
    ok(x.r.status === 200, 'POST /plans/:id/copy بيرد 200', { s: x.r.status, e: x.err });
    x = await hit('POST', '/api/portal/plans/' + planId + '/risks', {}, 'فحص مخاطر');
    ok(x.r.status === 200, 'POST /plans/:id/risks بيرد 200', { s: x.r.status, e: x.err });
    x = await hit('POST', '/api/portal/plans/' + planId + '/price-check', {}, 'فحص سعر');
    ok(x.r.status === 200, 'POST /plans/:id/price-check بيرد 200', { s: x.r.status, e: x.err });
    x = await hit('POST', '/api/portal/plans/' + planId + '/share', {}, 'مشاركة');
    ok(x.r.status === 200, 'POST /plans/:id/share بيرد 200', { s: x.r.status, e: x.err });
    x = await hit('POST', '/api/portal/plans/' + planId + '/unshare', {}, 'إلغاء مشاركة');
    ok(x.r.status === 200, 'POST /plans/:id/unshare بيرد 200', { s: x.r.status, e: x.err });
  }

  // ٨) تنبيهات + مسحها
  x = await hit('GET', '/api/portal/plans/alerts', null, 'تنبيهات');
  ok(x.r.status === 200 && x.j && Array.isArray(x.j.alerts), 'GET /plans/alerts بيرد 200', { s: x.r.status, e: x.err });
  x = await hit('POST', '/api/portal/plans/alerts-seen', {}, 'مسح التنبيهات');
  ok(x.r.status === 200, 'POST /plans/alerts-seen بيرد 200', { s: x.r.status, e: x.err });

  // ٩) فحص أسعار السوق + توليد المستحق
  x = await hit('POST', '/api/portal/plans/price-scan', {}, 'فحص السوق');
  ok(x.r.status === 200, 'POST /plans/price-scan بيرد 200', { s: x.r.status, e: x.err });
  x = await hit('POST', '/api/portal/plans/generate', {}, 'توليد المستحق');
  ok(x.r.status === 200, 'POST /plans/generate بيرد 200', { s: x.r.status, e: x.err });

  // ١٠) تحويل لعقد (UJ-PLAN-16) — على النسخة عشان الأصل يفضل
  if (copyId) {
    x = await hit('POST', '/api/portal/plans/' + copyId + '/contract', { trucks_count: 1 }, 'تحويل لعقد');
    ok(x.r.status === 200 || (x.err && !ROUTER_THROW.includes(x.err)), 'POST /plans/:id/contract بيوصل للموزّع', { s: x.r.status, e: x.err });
    // UJ-PLAN-16: العقد لازم يتكتب عليه إن سعره تقديري — كان فيه خطأ TDZ بيتشال بصمت (cid قبل تعريفه)
    const cid = x.j && x.j.contract ? Number(x.j.contract) : null;
    const crow = cid ? D.db.prepare('SELECT price_note, status, price FROM client_contracts WHERE id=?').get(cid) : null;
    ok(!!crow && /سعر تقديري/.test(String(crow.price_note || '')), 'العقد المتولّد من الخطة مكتوب عليه «سعر تقديري — بانتظار تأكيد العمليات»', crow);
  } else ok(false, 'POST /plans/:id/contract — مفيش خطة');

  // ١١) تحويل لطلب (UJ-PLAN-15) — بيرد من الموزّع (سواء نجح أو رفض بسبب بيانات)
  if (copyId) {
    x = await hit('POST', '/api/portal/plans/' + copyId + '/order', {}, 'تحويل لطلب');
    ok(x.routed, 'POST /plans/:id/order بيوصل للموزّع', { s: x.r.status, e: x.err });
  }

  // ١٢) حذف (UJ-PLAN-12): خطة جديدة مالهاش استخدام تتمسح، والخطة المستخدمة بترفض برسالة مفهومة
  x = await hit('POST', '/api/portal/plans', { name: 'خطة تتحذف', from_place: 'طنطا', to_place: 'المنصورة', tons: 10, trucks_count: 1, frequency: 'مرة واحدة' }, 'إنشاء خطة للحذف');
  const delId = x.j && x.j.id ? Number(x.j.id) : null;
  if (delId) {
    x = await hit('DELETE', '/api/portal/plans/' + delId, null, 'حذف');
    ok(x.r.status === 200, 'DELETE /plans/:id بيرد 200 على خطة مالهاش استخدام', { s: x.r.status, e: x.err });
    const gone = D.db.prepare('SELECT id FROM transport_plans WHERE id=?').get(delId);
    ok(!gone, 'الخطة اتشالت فعلاً من الجدول');
  } else ok(false, 'DELETE /plans/:id — مفيش خطة تتحذف');
  if (copyId) {
    x = await hit('DELETE', '/api/portal/plans/' + copyId, null, 'حذف خطة مستخدمة');
    ok(x.r.status === 409 && /مستخدمة في طلب/.test(String(x.err || '')), 'الخطة المستخدمة في طلب بترفض الحذف برسالة واضحة (409)', { s: x.r.status, e: x.err });
  }

  // ١٣) ولا مسار واحد رجع 404 من رمي الراوتر
  const leaked = seen.filter((s) => !s.routed);
  ok(leaked.length === 0, 'مفيش مسار واحد رجع 404 من رمي الراوتر', leaked);

  // الجدول الكامل — عشان التقرير
  console.log('\n— رد كل مسار —');
  for (const s of seen) console.log('  ' + String(s.status).padStart(3) + '  ' + s.method.padEnd(6) + ' ' + s.url + (s.err ? '   ↳ ' + s.err : ''));

  console.log('\n' + (fail === 0 ? 'ALL PASS' : 'FAILED') + ' — ' + pass + ' ✓ / ' + fail + ' ✗');
  process.exit(fail === 0 ? 0 : 1);
})();
