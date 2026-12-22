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

  // ===== ٣) assigngate: نفس الزوج =====
  const AG = require('../assigngate');
  t('assigngate: الزوج المش بيحل لمستند = مرفوض برسالة', () => {
    const r = AG.faceCheck({ code: DR, face_ref_doc: 'DOC-NOPE', face_ref_approved: 'x' }, null, false);
    if (r.ok) throw new Error('اتقبل من غير مستند');
    if (!/مستودع المستندات/.test(String(r.why))) throw new Error('رسالة غلط: ' + r.why);
  });
  t('assigngate: الزوج اللي بيحل لمستند حقيقي = مقبول', () => {
    const r = AG.faceCheck({ code: DR, face_ref_doc: 'DOC-OK', face_ref_approved: 'x' }, null, false);
    if (!r.ok) throw new Error('مااتقبلش: ' + r.why);
  });

  // ===== ٤) assigngate: لو مش قادرين نقرا النقلات، شرط المستندات بيتطبّق =====
  D.db.exec('DROP TABLE IF EXISTS operations');
  t('assigngate: قراءة النقلات فشلت = شرط السجل التجاري والتأمين بيتطبّق (مش بيتخطى)', () => {
    const r = AG.check(DR, { today: plus(0) });
    if (r.skipped === 'already_tripped') throw new Error('اتخطى الشرط لأن القراءة فشلت');
    if (!(r.missing || []).includes('record')) throw new Error('السجل التجاري مش مطلوب: ' + JSON.stringify(r.missing));
    if (!(r.missing || []).includes('insurance')) throw new Error('التأمين مش مطلوب: ' + JSON.stringify(r.missing));
  });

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
      if (r.why !== 'paygate_error') throw new Error('السبب مش مسجل: ' + JSON.stringify(r));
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
  t('drvgate على مخطط مكسور: الزوج مايتقبلش', () => {
    const row = { code: DR, face_ref_doc: 'DOC-OK', face_ref_approved: 'x' };
    if (DG.faceDoc(row)) throw new Error('اتقبل والفحص فاشل');
  });
  t('assigngate على مخطط مكسور: الزوج مايتقبلش', () => {
    const r = AG.faceCheck({ code: DR, face_ref_doc: 'DOC-OK', face_ref_approved: 'x' }, null, false);
    if (r.ok) throw new Error('اتقبل والفحص فاشل');
  });

  console.log('\n' + pass + ' نجح · ' + fail + ' فشل');
  try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) {}
  process.exit(fail ? 1 : 0);
})();
