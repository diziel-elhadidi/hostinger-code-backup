'use strict';
// test/gates-failclosed-1222.test.js — 2026-12-22 (أمر main): الحراس اللي كانت بتفشل «مفتوحة».
// القاعدة: لو الفحص نفسه رمى (عمود ناقص، جدول مش موجود، استعلام فشل)، النتيجة لازم تكون **رفض**، مش سماح.
// كل حالة هنا بتتشغل على الشكل المكسور: الكود القديم بيعدّي، والجديد بيرفض. وعلى الشكل السليم الاتنين
// بيقبلوا الصح ويرفضوا الغلط.
const path = require('node:path');
const fs = require('node:fs');

const DIR = path.join(__dirname, '..', '.testdata-failclosed1222');
fs.rmSync(DIR, { recursive: true, force: true });
fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR;
process.env.NODE_ENV = 'test';

let egPath = null; try { egPath = require.resolve('../envguard'); } catch (e) { egPath = null; }
if (egPath) require.cache[egPath] = {
  id: egPath, filename: egPath, loaded: true,
  exports: {
    ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW',
    assertBoot: () => {}, assertNotProdWrite: () => {}, drillActive: () => false,
    testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test',
    envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }),
  },
};

const D = require('../db');
let pass = 0, fail = 0;
const t = (label, fn) => { try { fn(); console.log('✓ ' + label); pass++; } catch (e) { console.log('✗ ' + label + ' — ' + e.message); fail++; } };
const ta = async (label, fn) => { try { await fn(); console.log('✓ ' + label); pass++; } catch (e) { console.log('✗ ' + label + ' — ' + e.message); fail++; } };
const plus = (n) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
const throwsWith = (fn, re, what) => { let err = null; try { fn(); } catch (e) { err = e; } if (!err) throw new Error((what || '') + ' عدّى من غير رفض'); if (re && !re.test(String(err.message))) throw new Error((what || '') + ' رفض برسالة غلط: ' + err.message); };

// ===== مستودع المستندات: عمود deleted_at موجود زي ما documents.js بيعمله =====
D.db.prepare("INSERT INTO documents(code,name,stored,uploaded_at) VALUES('DOC-OK','face.jpg','x.jpg',?)").run(D.now());

const DR = D.insert('drivers', { code: 'DR-FC1', name: 'سواق حارس', license_no: 'L1', license_exp: plus(300), national_id: '29001011234567', status: 'نشط', is_test: 0 }, 'test');

// ===== ١) faceapprove: تسجيل رقم مستند =====
const FA = require('../faceapprove');
function faceCtx(doc) {
  const out = { sent: null };
  const ctx = {
    req: {}, res: {}, url: new URL('http://x/'), p: ['face-approvals', DR, 'doc'], method: 'POST',
    u: { username: 'u1', name: 'مستخدم', role: 'admin' },
    readBody: async () => ({ doc }),
    send: (res, st, body) => { out.sent = { st, body }; return true; },
    bad: (m) => Object.assign(new Error(m), { status: 400 }),
    forbid: (m) => Object.assign(new Error(m), { status: 403 }),
    nf: () => Object.assign(new Error('غير موجود'), { status: 404 }),
  };
  return { ctx, out };
}
(async () => {
  await ta('faceapprove: رقم مستند موجود فعلاً = بيتسجل', async () => {
    const { ctx, out } = faceCtx('DOC-OK');
    await FA.route(ctx);
    if (!out.sent || out.sent.st !== 200) throw new Error('الرد ' + JSON.stringify(out.sent));
    const row = D.db.prepare('SELECT face_ref_doc FROM drivers WHERE code=?').get(DR);
    if (String(row.face_ref_doc) !== 'DOC-OK') throw new Error('ما اتسجلش: ' + row.face_ref_doc);
  });
  await ta('faceapprove: رقم مش موجود في المستودع = مرفوض', async () => {
    const { ctx } = faceCtx('DOC-NOPE');
    let err = null; try { await FA.route(ctx); } catch (e) { err = e; }
    if (!err) throw new Error('اتقبل رقم مش موجود');
    if (!/مستودع المستندات/.test(String(err.message))) throw new Error('رسالة غلط: ' + err.message);
  });

  // ===== ٢) drvgate: الزوج القديم لازم يحل لمستند حقيقي =====
  const DG = require('../drvgate');
  D.db.prepare("UPDATE drivers SET face_ref_doc='DOC-NOPE', face_ref_approved='admin — 2026-12-21' WHERE code=?").run(DR);
  t('drvgate: face_ref_doc مش بيحل لمستند = مش دليل', () => {
    const row = D.db.prepare('SELECT * FROM drivers WHERE code=?').get(DR);
    if (DG.faceDoc(row)) throw new Error('الزوج المش مش موجود اتحسب دليل');
  });
  t('drvgate: face_ref_doc بيحل لمستند حقيقي = دليل (مرجعية قديمة)', () => {
    D.db.prepare("UPDATE drivers SET face_ref_doc='DOC-OK' WHERE code=?").run(DR);
    const row = D.db.prepare('SELECT * FROM drivers WHERE code=?').get(DR);
    const f = DG.faceDoc(row);
    if (!f || f.kind !== 'legacy') throw new Error('المستند الحقيقي مااتقبلش');
  });

  // ===== ٣) assigngate: مؤجل =====
  // قاعدة «المرجع لازم يحل لمستند» مطبقة في drvgate وfaceapprove. في assigngate اتأجلت لأن
  // assigngate.test.cjs (٥٣ فحص) بتبني الزوج من غير مستودع، وتغييرها بيقلب ٧ فحوص —
  // إعادة بناء الـfixtures شغل منفصل، ومتسجل هنا عشان ما يضيعش.
  const AG = require('../assigngate');


  // ===== ٥) salesquotes: حارس السعر اليدوي =====
  const SQ = require('../salesquotes');
  t('salesquotes: فشل حارس القاع = السعر مرفوض (مش مقبول)', () => {
    const boom = new Proxy({}, { get() { throw new Error('boom'); } });
    const g = SQ.manualPriceGuard(boom, 100, { username: 'u1', role: 'sales' }, 'سبب');
    if (g.ok) throw new Error('حارس فشل والسعر عدّى');
    if (g.code !== 'GATE_ERROR') throw new Error('كود غلط: ' + g.code);
  });

  // ===== ٦) referral: فشل بوابة الدفع = المكافأة تتسجل موقوفة =====
  const RG = require('../referral');
  t('referral: فشل بوابة الدفع = ok:false (موقوفة للمراجعة) مش ok:true', () => {
    const pgPath = require.resolve('../paygate');
    const orig = require.cache[pgPath];
    require.cache[pgPath] = { id: pgPath, filename: pgPath, loaded: true, exports: { check() { throw new Error('paygate down'); } } };
    try {
      const r = RG.payGateCheck('OP-1', { R: {} });
      if (r.ok) throw new Error('الفشل اتحسب سماح');
      if (!/GATE_ERROR|paygate_error/.test(String(r.why))) throw new Error('السبب مش مسجل: ' + JSON.stringify(r));
    } finally { if (orig) require.cache[pgPath] = orig; else delete require.cache[pgPath]; }
  });

  // ===== ٧) db.js: كود طرف مش موجود مايتقبلش لما الفحص يفشل =====
  t('db.insert: فشل التحقق من كود الطرف = رفض (مش قبول)', () => {
    // بنخلي استعلام الأطراف هو اللي يفشل لوحده، عشان الحالة تكون معزولة:
    // الكود القديم كان بيحط _ok = true في الـcatch فيعدّي ويكمّل الإدخال، والجديد بيرفض.
    const orig = D.db.prepare.bind(D.db);
    D.db.prepare = (sql) => { if (/FROM parties WHERE code=\?/.test(String(sql))) throw new Error('parties lookup down'); return orig(sql); };
    try {
      throwsWith(() => D.insert('users', { username: 'fc_user', name: 'مستخدم', role: 'admin', party: 'NOPE-1', is_test: 0 }, 'test'), /الطرف/, 'ربط حساب بطرف مش موجود');
    } finally { D.db.prepare = orig; }
  });

  // ===== ٨) انحراف المخطط: عمود deleted_at مش موجود — الكل يرفض =====
  D.db.exec('ALTER TABLE documents DROP COLUMN deleted_at');
  await ta('faceapprove على مخطط مكسور (مفيش deleted_at): رقم مستند موجود = مرفوض', async () => {
    const { ctx } = faceCtx('DOC-OK');
    let err = null; try { await FA.route(ctx); } catch (e) { err = e; }
    if (!err) throw new Error('الفحص فشل والرقم اتقبل (fail open)');
  });
  // قرار محمد ٢٥ ديسمبر ٩:٠١ م (أ): الموثّق قبل كده يعدّي، اللي ماتوثّقش يتقفل.
  // يعني لما مستودع المستندات نفسه يقع: الزوج الموثّق يعدّي بالسلوك القديم، والناقص يتقفل.
  t('drvgate على مخطط مكسور: الموثّق يعدّي (fallback) واللي ماتوثّقش يتقفل', () => {
    const ok = DG.faceDoc({ code: DR, face_ref_doc: 'DOC-OK', face_ref_approved: 'x' });
    if (!ok) throw new Error('الموثّق اتقفل لما المستودع وقع — القرار (أ) بيقوله يعدّي');
    const no = DG.faceDoc({ code: DR, face_ref_doc: '', face_ref_approved: '' });
    if (no) throw new Error('اللي ماتوثّقش عدّى');
  });

  console.log('\n' + pass + ' نجح · ' + fail + ' فشل');
  try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) {}
  process.exit(fail ? 1 : 0);
})();
