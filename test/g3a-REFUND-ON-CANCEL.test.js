'use strict';
// REFUND-ON-CANCEL — قرار محمد ٢٨ ديسمبر ٢٠٢٦: «استرداد كامل قبل التحميل»، والباقي:
//   قبل التحميل ١٠٠٪ · بعد التحميل وقبل التفريغ ٥٠٪ · بعد التفريغ صفر.
// الاختبار بيقيس الحالات الحدّية بالظبط: لحظة التحميل، لحظة التفريغ، والحالتين اللي قبلهم وبعدهم.
// الحساب صافي (refund.js) — مفيش قاعدة بيانات، فمفيش أي كتابة ولا قياس على الشجرة.
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const ROOT = path.join(__dirname, '..');
const DIR = path.join(os.homedir(), '.dz-test-g3arefund-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true }); fs.writeFileSync(path.join(DIR, '.drill'), '1');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, assertBoot() { }, assertNotProdWrite() { }, drillActive: () => true, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert() { }, note() { }, warn() { } } }; } catch (e) { }
let pass = 0, fail = 0;
const ok = (l, c, x) => { if (c) { pass++; console.log('ok REFUND-ON-CANCEL: ' + l); } else { fail++; console.log('x REFUND-ON-CANCEL: ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 240) : '')); } };
const R = require(path.join(ROOT, 'refund'));

const PAID = 10000;
const cases = [
  // [الوصف, النقلة, المرحلة المتوقعة, النسبة, الاسترداد, المحتفظ به]
  ['قبل أي حركة (جاري التنفيذ، مفيش صور تحميل)', { status: 'جاري التنفيذ' }, 'before_load', 100, 10000, 0],
  ['لسه متعيّن، مفيش حالة', {}, 'before_load', 100, 10000, 0],
  ['لحظة التحميل بالظبط: صورة تحميل اتسجلت والحالة لسه جاري التنفيذ', { status: 'جاري التنفيذ', _load_photos: 1 }, 'loaded', 50, 5000, 5000],
  ['بعد التحميل: الحالة «تم التحميل»', { status: 'تم التحميل' }, 'loaded', 50, 5000, 5000],
  ['في الطريق', { status: 'في الطريق' }, 'loaded', 50, 5000, 5000],
  ['في الطريق ووزن التحميل مسجّل', { status: 'في الطريق', load_weight: 20000 }, 'loaded', 50, 5000, 5000],
  ['لحظة التفريغ بالظبط: POD اتسجل والحالة لسه في الطريق', { status: 'في الطريق', _pod: 1 }, 'unloaded', 0, 0, 10000],
  ['بعد التفريغ: وزن التفريغ مسجّل', { status: 'في الطريق', unload_weight: 19900 }, 'unloaded', 0, 0, 10000],
  ['تم التسليم', { status: 'تم التسليم' }, 'unloaded', 0, 0, 10000],
  ['مقفلة مالياً', { status: 'مقفلة مالياً' }, 'unloaded', 0, 0, 10000],
];
for (const [desc, op, st, pct, refund, kept] of cases) {
  const p = R.plan(PAID, op);
  ok(desc + ' → ' + pct + '٪', p.stage === st && p.pct === pct && p.refund === refund && p.kept === kept, p);
  ok(desc + ' → استرداد + محتفظ = المحصَّل', Math.abs(p.refund + p.kept - PAID) < 0.005, p);
}

// الحدّيات الحسابية
const odd = R.plan(999.99, { status: 'تم التحميل' });
ok('مبلغ فردي: ٥٠٪ من ٩٩٩٫٩٩ = ٥٠٠٫٠٠ والفرق يروح للشركة', odd.refund === 500 && odd.kept === 499.99, odd);
const zero = R.plan(0, { status: 'جاري التنفيذ' });
ok('مفيش تحصيل: مفيش استرداد ومفيش تعويض', zero.refund === 0 && zero.kept === 0, zero);
ok('مفيش تحصيل: مفيش أي سطر حسابات', R.accounts(zero).length === 0, R.accounts(zero));
const neg = R.plan(-500, {});
ok('مبلغ سالب = صفر، مش استرداد بالسالب', neg.refund === 0 && neg.kept === 0, neg);

// اللي بياخده كل طرف
const before = R.plan(PAID, {});
const ab = R.accounts(before);
ok('قبل التحميل: إشعار دائن ١٠٠٠٠ للعميل', ab.some((x) => x.kind === 'credit_note' && x.amount === 10000), ab);
ok('قبل التحميل: صرف نقدي ١٠٠٠٠ للعميل', ab.some((x) => x.kind === 'cash_out' && x.amount === 10000), ab);
ok('قبل التحميل: الشركة مابتاخدش حاجة', !ab.some((x) => x.side === 'company'), ab);
const loaded = R.accounts(R.plan(PAID, { status: 'تم التحميل' }));
ok('بعد التحميل: العميل ٥٠٠٠ والشركة ٥٠٠٠', loaded.find((x) => x.kind === 'credit_note').amount === 5000 && loaded.find((x) => x.kind === 'revenue_cancel').amount === 5000, loaded);
const unloaded = R.accounts(R.plan(PAID, { status: 'تم التسليم' }));
ok('بعد التفريغ: العميل صفر والشركة ١٠٠٠٠', !unloaded.some((x) => x.side === 'client') && unloaded.find((x) => x.kind === 'revenue_cancel').amount === 10000, unloaded);

// مفيش ازدواج: مجموع سطور العميل = الاسترداد بالظبط، ومجموع الشركة = المحتفظ به
for (const op of [{}, { status: 'تم التحميل' }, { status: 'تم التسليم' }]) {
  const p = R.plan(PAID, op), a = R.accounts(p);
  const cn = a.filter((x) => x.kind === 'credit_note').reduce((s, x) => s + x.amount, 0);
  const cash = a.filter((x) => x.kind === 'cash_out').reduce((s, x) => s + x.amount, 0);
  const co = a.filter((x) => x.side === 'company').reduce((s, x) => s + x.amount, 0);
  ok('الإشعار الدائن = الاسترداد مرة واحدة (' + p.stage_label + ')', Math.abs(cn - p.refund) < 0.005, { cn, refund: p.refund });
  ok('الصرف النقدي بيقفل الإشعار بنفس المبلغ (' + p.stage_label + ')', Math.abs(cash - p.refund) < 0.005, { cash, refund: p.refund });
  ok('مجموع سطور الشركة = المحتفظ به (' + p.stage_label + ')', Math.abs(co - p.kept) < 0.005, { co, kept: p.kept });
}

// ===== مين يحق له الإلغاء بعد دفع: المالك أو المحاسب بس =====
ok('المحاسب يقدر يلغي بعد دفع', R.canOverride({ username: 'acc', role: 'accountant' }) === true);
ok('مدير الحسابات يقدر', R.canOverride({ username: 'm', role: 'acc_mgr' }) === true);
ok('الأوبريشن مايقدرش', R.canOverride({ username: 'op', role: 'operations' }) === false);
ok('مدير الأوبريشن مايقدرش', R.canOverride({ username: 'opm', role: 'ops_mgr' }) === false);
ok('بلا مستخدم = ممنوع', R.canOverride(null) === false);

// ===== opcancel: الدفعة بتمنع الإلغاء إلا للمالك/المحاسب، ومعاها خطة الاسترداد =====
const OC = require(path.join(ROOT, 'opcancel'));
const exPaid = { _clinked: 10000, _slinked: 0, _others: 0, status: 'تم التحميل' };
const blocked = OC.check({ cancel_reason: 'العميل لغى' }, exPaid, { username: 'op', role: 'operations' });
ok('أوبريشن + دفعة = مرفوض بسبب الدفعات', blocked.ok === false && blocked.code === 'payments', blocked);
const allowed = OC.check({ cancel_reason: 'العميل لغى' }, exPaid, { username: 'acc', role: 'accountant' });
ok('محاسب + دفعة = مسموح', allowed.ok === true, allowed);
ok('ومعاه استرداد ٥٠٪ على ١٠٠٠٠', !!allowed.refund && allowed.refund.refund === 5000 && allowed.refund.kept === 5000, allowed.refund);
ok('المبلغ المحصَّل راجع في الخطة', allowed.paid === 10000, allowed.paid);
const noPay = OC.check({ cancel_reason: 'سبب' }, { _clinked: 0, _slinked: 0, _others: 0, status: 'جاري التنفيذ' }, { username: 'op', role: 'operations' });
ok('بلا دفعات: الأوبريشن يقدر يلغي عادي', noPay.ok === true, noPay);
ok('بلا دفعات: مفيش استرداد', !!noPay.refund && noPay.refund.refund === 0, noPay.refund);

// ===== النسب قابلة للتغيير بإعداد =====
const keys = R.SETTING_KEYS;
ok('مفاتيح الإعداد للتلات شرائح', keys.before_load && keys.loaded && keys.unloaded, keys);

console.log('\n' + (fail === 0 ? 'PASS' : 'FAIL') + ' ' + pass + '/' + (pass + fail));
process.exit(fail === 0 ? 0 : 1);
