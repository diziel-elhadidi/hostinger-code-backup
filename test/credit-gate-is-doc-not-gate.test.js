'use strict';
// test/credit-gate-is-doc-not-gate.test.js — CREDIT-GATE-IS-DOC-NOT-GATE
//
// البند: check() كانت بوابة توثيق مش بوابة منع — بترجع «مسموح» من أول سطر،
// وcredit_limit = NULL كان معناه «البوابة متعطلة» على العميل الجديد.
//
// قرار محمد ٢٥ ديسمبر ٢٠٢٦ (عبر main):
//   • الحد الافتراضي صفر لكل عميل، والبوابة لازم تشتغل عند صفر (NULL = صفر).
//   • الكاش/الدفع عند التسليم مش بيع بالأجل، فمابيتقفلش.
//   • العميل مايشوفش كلمة «حد ائتماني».
//
// التيست بيحسب على compute مزيّف (مفيش قاعدة بيانات) عشان يثبت السلوك نفسه.
const path = require('node:path');
const fs = require('node:fs');
const ROOT = path.join(__dirname, '..');

let fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else console.log('✓ ' + l); };

// compute مزيّف: طرف واحد بحد متغيّر
const state = { limit: null, balance: 0 };
const compPath = require.resolve(path.join(ROOT, 'compute.js'));
require.cache[compPath] = { id: compPath, filename: compPath, loaded: true, exports: {
  computeAll: () => ({ R: {
    parties: [{ code: 'C-1', name: 'عميل اختبار', credit_limit: state.limit, balance: state.balance, open_wo_value: 0, credit_status: '' }],
    offers: [], operations: [],
  } }),
} };
const CG = require(path.join(ROOT, 'credit-gate.js'));

// ١) NULL = صفر: أي بيع بالأجل ممنوع
state.limit = null;
let ev = CG.evaluate('C-1', 1000, { payTerms: 'آجل ٣٠ يوم' });
ok(!!ev && ev.limit === 0, '١) الحد NULL بيتقرا صفر مش «متعطل»', ev && ev.limit);
ok(!!ev && ev.over === true, '٢) البوابة بتمنع البيع بالأجل عند صفر', ev && ev.over);

// ٢) صفر صريح: نفس النتيجة
state.limit = 0;
ev = CG.evaluate('C-1', 1000, { payTerms: 'آجل' });
ok(!!ev && ev.over === true, '٣) الحد صفر بيمنع برضه');

// ٣) الكاش/عند التسليم مابيتقفلش
ev = CG.evaluate('C-1', 1000, { payTerms: 'عند التسليم' });
ok(!!ev && ev.over === false, '٤) الدفع عند التسليم مش بيع بالأجل — مابيتقفلش');

// ٤) حد موجب: بيقارن
state.limit = 5000;
ev = CG.evaluate('C-1', 1000, { payTerms: 'آجل' });
ok(!!ev && ev.over === false, '٥) طلب ١٠٠٠ على حد ٥٠٠٠ بيعدي');
ev = CG.evaluate('C-1', 6000, { payTerms: 'آجل' });
ok(!!ev && ev.over === true, '٦) طلب ٦٠٠٠ على حد ٥٠٠٠ بيتقفل');

// ٥) check() مابقاش يرجّع «مسموح» ثابت من غير حساب
const cgSrc = fs.readFileSync(path.join(ROOT, 'credit-gate.js'), 'utf8');
ok(!/function check\(\) \{\s*return \{ ok: true, over: false, limit: null, after: null \};/.test(cgSrc),
  '٧) check() مابقاش stub بيرجّع مسموح دايمًا');
ok(/function check\(code\)/.test(cgSrc) && /evaluate\(row\.client/.test(cgSrc),
  '٨) check(code) بتحسب فعليًا من صف العرض');

// ٦) بوابة السيرفر مابقاش معطّلة بـreturn في أولها
const srv = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
const gateFn = (srv.match(/function creditGate\(u, out, b, bad, opts\) \{[\s\S]{0,600}?\n/) || [''])[0];
ok(!/function creditGate\(u, out, b, bad, opts\) \{\s*\n(?:\s*\/\/[^\n]*\n)*\s*return;/.test(srv),
  '٩) creditGate في server.js مابقاش بيعمل return قبل الحساب');

// ٧) العميل مايشوفش كلمة «حد ائتماني» في شاشة حسابه
const app = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
const stripComments = (x) => x.split('\n').filter((l) => !/^\s*\/\//.test(l)).map((l) => l.replace(/\/\*[\s\S]*?\*\//g, '')).join('\n');
const clientBlock = stripComments(app.slice(app.indexOf("api('portal/credit-limit')") - 400, app.indexOf("api('portal/credit-limit')") + 1600));
ok(!/الحد الائتماني|حد ائتماني/.test(clientBlock), '١٠) شاشة حساب العميل مافيهاش «حد ائتماني»');
ok(/شروط السداد/.test(clientBlock), '١١) الشاشة بقت «شروط السداد»');
ok(/الطلبات الآجلة مش متاحة لحسابك دلوقتي/.test(clientBlock), '١٢) عند الحد صفر بتظهر الرسالة المحايدة');

const portal = fs.readFileSync(path.join(ROOT, 'portal.js'), 'utf8');
const pBlock = stripComments(portal.slice(portal.indexOf("p[1] === 'credit-limit'"), portal.indexOf("p[1] === 'credit-limit'") + 1600));
ok(!/حد الائتماني|حد ائتمان/.test(pBlock), '١٣) رد البوابة للعميل مافيهوش المصطلح');

console.log(fail ? '\nFAILED: ' + fail : '\nPASSED');
process.exit(fail ? 1 : 0);
