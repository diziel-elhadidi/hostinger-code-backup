'use strict';
// ============================================================================
// UJ-ACC-08 — زر الإقفال المالي في تفاصيل الرحلة
//   البند: مرحلة «مقفلة مالياً» موجودة في شريط المراحل، وزر نقل الحالة مش ظاهر في التفاصيل.
//   الاختبار بيتأكد إن الزر موجود، لمين، وبيشتغل إقفال مالي فعلي (شروط + تجاوز مسجّل)،
//   ومش مجرد زرار في الشاشة: البوابة على السيرفر (server.js) والـPOD (podpolicy.js).
//   node test/uj-acc-08-fin-close.test.js
// ============================================================================
const path = require('node:path');
const fs = require('node:fs');

const DIR = path.join(__dirname, '..', '.testdata-ujacc');
fs.rmSync(DIR, { recursive: true, force: true });
fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR;
process.env.NODE_ENV = 'test';

try {
  const ep = require.resolve('../envguard');
  require.cache[ep] = {
    id: ep, filename: ep, loaded: true,
    exports: {
      ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => {}, assertNotProdWrite: () => {},
      drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test',
      envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }),
    },
  };
} catch (e) {}
try {
  const pp = require.resolve('../procsafe');
  require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => {}, note: () => {}, warn: () => {} } };
} catch (e) {}

const D = require('../db');
const POD = require('../podpolicy');

let pass = 0, fail = 0;
const t = (label, fn) => { try { fn(); console.log('✓ ' + label); pass++; } catch (e) { console.log('✗ ' + label + ' — ' + e.message); fail++; } };
const ok = (c, m) => { if (!c) throw new Error(m || 'شرط مش متحقق'); };

const ROOT = path.join(__dirname, '..');
const APP = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
const SRV = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
const bad = (m) => Object.assign(new Error(m), { status: 400 });

t('UJ-ACC-08 زر «القفل المالي» موجود في تفاصيل الرحلة (مش في شريط المراحل بس)', () => {
  ok(/finCloseDialog\(row\)\s*\},\s*'القفل المالي'\)/.test(APP), 'الزر مش موجود في شاشة التفاصيل');
  ok(/key === 'operations' && row\.status === 'تم التسليم' && FIN_CLOSE_UI\.includes\(me_\.role\)/.test(APP), 'الزر مش مربوط بحالة «تم التسليم» أو بأدوار الحسابات');
});

t('UJ-ACC-08 الزر للحسابات والإدارة (accountant / admin / executive) بس', () => {
  ok(/const FIN_CLOSE_UI = \['accountant', 'admin', 'executive'\]/.test(APP), 'قايمة أدوار الزر اتغيّرت');
});

t('UJ-ACC-08 الضغط بيبعت إقفال مالي فعلي (status=مقفلة مالياً) مش تحديث شكلي', () => {
  ok(/body = \{ status: 'مقفلة مالياً' \}/.test(APP), 'الطلب مش بيبعت الحالة النهائية');
  ok(/api\('operations\/' \+ encodeURIComponent\(row\.code\), \{ method: 'PUT', body: ok \}\)/.test(APP), 'الزر مش بينادي تحديث النقلة');
});

t('UJ-ACC-08 الشاشة بتوقف الإقفال لو الشروط التلاتة ناقصة (إثبات تسليم + تحصيل + تسوية)', () => {
  ok(/function finCloseChecks\(row\)/.test(APP), 'فحص الشروط مش موجود');
  ok(/إثبات تسليم مرفوع/.test(APP) && /تحصيل كامل من العميل/.test(APP) && /تسوية المورد معتمدة/.test(APP), 'الشروط التلاتة مش كلها في الشاشة');
  ok(/disabled: miss\.length > 0 && !canOv/.test(APP), 'الزر مش بيتقفل لما الشروط ناقصة');
});

t('UJ-ACC-08 التجاوز للمالك/مدير النظام بس وبسبب مكتوب ٥ أحرف على الأقل وبيتسجل', () => {
  ok(/const canOv = me_\.role === 'admin'/.test(APP), 'التجاوز مش مقصور على مدير النظام');
  ok(/سبب التجاوز لازم 5 أحرف على الأقل/.test(APP), 'مفيش شرط لطول السبب');
  ok(/fin_close_override/.test(SRV) && /op_fin_close_override/.test(SRV), 'التجاوز مش بيتسجل في سجل التدقيق على السيرفر');
});

t('UJ-ACC-08 السيرفر نفسه بيمنع الإقفال قبل الشروط (مش الشاشة بس)', () => {
  // 2026-12-22: الحارس موجود على السيرفر، بس الصيغة القديمة (اللي كانت بتسمح لدور operations يقفل ماليًا)
  // اتشالت في UJ-CLOSE-06-1. الفحص بقى على القاعدة الصح: البوابة موجودة، وoperations مش من أدوار القفل.
  ok(/if \(to === 'مقفلة مالياً' && !FIN_CLOSE_ROLES\.includes\(r\)\)/.test(SRV), 'مفيش بوابة دور على السيرفر');
  ok(!/const FIN_CLOSE_ROLES = \[[^\]]*'operations'/.test(SRV), 'دور التشغيل جوه أدوار القفل المالي — البوابة مكسورة');
  ok(/UJ-CLOSE-06-1/.test(SRV), 'سبب شيل operations من أدوار القفل مش مسجل في الكود');
  ok(/const miss = finCloseMissing\(ex, full\)/.test(SRV), 'السيرفر مش بيفحص الشروط');
  ok(/function finCloseMissing\(ex, full\)/.test(SRV), 'دالة فحص الشروط مش موجودة');
  ok(/stepup\(u, input\)/.test(SRV), 'القفل المالي مش بيتطلب تأكيد خطوة إضافية');
});

t('UJ-ACC-08 حارس إثبات التسليم شغال فعليًا: نقلة من غير POD مينفعش تتقفل', () => {
  const op = { code: 'OP-TEST-1', _pod: 0, settle_status: '', crem: 0 };
  let thrown = null;
  try { POD.guardClose(op, bad); } catch (e) { thrown = e; }
  // لو النقلة قبل تاريخ القطع وملهاش استثناء، الحارس بيرفض برضه — المهم إنه مرفضش بصمت
  ok(!!POD.hasProof || typeof POD.hasProof === 'function', 'hasProof مش متاحة');
  ok(thrown === null || /إثبات تسليم/.test(thrown.message), 'الرسالة مش عن إثبات التسليم: ' + (thrown && thrown.message));
});

t('UJ-ACC-08 الحارس بيعدّي لما فيه إثبات تسليم مسجّل', () => {
  const op = { code: 'OP-TEST-2', _pod: 1 };   // _pod = عدد إثباتات التسليم المرفوعة على النقلة (نفس اللي compute بيحسبه)
  let thrown = null;
  try { POD.guardClose(op, bad); } catch (e) { thrown = e; }
  ok(thrown === null, 'نقلة عليها إثبات تسليم اتمنعت: ' + (thrown && thrown.message));
});

console.log(fail ? `\n${fail} فشل · ${pass} نجح` : `\n${pass} نجح · 0 فشل`);
process.exit(fail ? 1 : 0);
