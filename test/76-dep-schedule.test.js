'use strict';
// needs: empty-db — افتراضي الكود 10/50/40 (paysched.js:9)؛ القاعدة المزروعة فيها إعداد قديم 10/60/30 فبيغلب الافتراضي.
// ============================================================================
// test/76-dep-schedule.test.js — UJ-DEP-24: جدول السداد ١٠٪ حجز · ٥٠٪ تحميل · ٤٠٪ تفريغ
//   قرار محمد ٢١ ديسمبر: تصحيح نسب ١٣ ديسمبر (كانت ١٠/٦٠/٣٠).
//   node test/76-dep-schedule.test.js
// ============================================================================
// ⚠️ التيست ده **أحمر عن قصد** من ٣١ ديسمبر ٢٠٢٦: بيقيس قرار محمد ٢١ ديسمبر (١٠/٥٠/٤٠) والكود
//    بيرجع افتراضي ١٠/٥٠/٤٠ من paysched.js:9 — بس على قاعدة فيها إعداد قديم ١٠/٦٠/٣٠ فبيغلب
//    الإعداد على الافتراضي. **محتاج قرار محمد**: النسب الافتراضية تتكتب في الكود ولا تفضل إعداد؟
const fs = require('node:fs'); const path = require('node:path'); const os = require('node:os');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('✓ ' + l); } };

const DIR = path.join(os.homedir(), '.dz-test-76');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

const D = require('../db');
const fresh = () => { const p = require.resolve('../paysched'); delete require.cache[p]; return require('../paysched'); };

// ١) الافتراضي في الكود = قرار محمد
const PS = fresh();
const p0 = PS.pcts();
ok(p0[0] === 10 && p0[1] === 50 && p0[2] === 40, 'الافتراضي ١٠/٥٠/٤٠ (مش ١٠/٦٠/٣٠)', p0);

// ٢) المبالغ على عرض ١٠ طن × ١٠٠٠
// تحديث قرار ٢٦ ديسمبر ٢٠٢٦: الأساس بقى «إجمالي اللي العميل بيدفعه» (قرار ٢٥ ديسمبر · a4a9667e)،
// ومعنى السعر بيتحدد بالـbasis (pricelog.js:16): الافتراضي «للنقلة» ⇒ السعر إجمالي، مش × الطن.
// فالتوقع القديم (١٠٠٠٠) كان بيثبّت سلوك ما قبل القرار. الصح: ١٠٠٠ سعر النقلة + ٣٪ إداري = ١٠٣٠.
const s = PS.schedule({ tons: 10, price: 1000, trucks_needed: 1, unit: 'عربية' });
ok(!!s && s.total === 1030, 'الإجمالي ١٠٣٠ (سعر النقلة ١٠٠٠ + إداري ٣٪ — basis افتراضي «للنقلة»)', s && s.total);
ok(s && s.parts[0].amount === 103 && s.parts[1].amount === 515 && s.parts[2].amount === 412, 'البنود ١٠٣ / ٥١٥ / ٤١٢', s && s.parts.map((x) => x.amount));

// نفس العرض بـbasis='للطن' ⇒ السعر × الطن = ١٠٠٠٠ + الإداري
const sTon = PS.schedule({ tons: 10, price: 1000, trucks_needed: 1, unit: 'طن' });
ok(!!sTon && sTon.total === 10300, 'basis=للطن ⇒ الإجمالي ١٠٣٠٠ (١٠٠٠×١٠ + إداري)', sTon && sTon.total);

// تفسير واحد للسعر: paysched و pricelog لازم يدّوا نفس الأساس لنفس المدخلات
{ const PLy = require('../pricelayer');
  const cases = [
    { price: 1000, tons: 10, unit: 'عربية', want: 1000, label: 'عربية ⇒ للنقلة' },
    { price: 1000, tons: 10, unit: 'طن', want: 10000, label: 'طن ⇒ للطن' },
    { price: 1000, tons: 10, unit: 'بالتة', want: 10000, label: 'بالتة ⇒ للبالتة' },
  ];
  for (const c of cases) {
    const g = PLy.normalizePrice(c);
    ok(g === c.want, 'normalizePrice · ' + c.label + ' = ' + c.want, g);
    const sch = PS.schedule(Object.assign({ trucks_needed: 1 }, c));
    const sp = PLy.splitPrice(c.want, 'single', null, 0);
    ok(sch && sch.total === Math.round(sp.invoice * 100) / 100, 'paysched و pricelayer نفس الأساس · ' + c.label, sch && [sch.total, sp.invoice]);
  }
}
ok(s && s.parts[0].pct === 10 && s.parts[1].pct === 50 && s.parts[2].pct === 40, 'النسب على البنود ١٠/٥٠/٤٠', s && s.parts.map((x) => x.pct));
ok(s && s.parts[0].label === 'عربون الحجز' && s.parts[1].label === 'عند التحميل' && s.parts[2].label === 'عند التفريغ', 'تسميات البنود زي ما هي');
ok(s && Math.abs(s.parts.reduce((a, b) => a + b.amount, 0) - s.total) < 0.005, 'مجموع البنود = إجمالي العرض بالظبط');

// ٣) متوافق مع جدول السداد الجديد (payplan) — ١٠/٥٠/٤٠ في الاتنين
// 2026-12-24: payplan مبقاش فيه نسب مدفونة (قرار محمد 2026-12-21 عبر Main — payplan.js:28): كلها من paysched.
const PP = require('../payplan');
ok(require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'payplan.js'), 'utf8').includes("require('./paysched')") && fresh().pcts().join('/') === '10/50/40', 'payplan بياخد النسب من paysched — مفيش جدولين متخالفين', fresh().pcts());
// TEST-EDIT-CITES-DECISION: التيست ده كان بيطلب PP.PCT من payplan — التصدير ده ماجاش في الكود أبدًا؛
// التصميم (مصدر واحد للنسب = paysched) دخل في الكوميت 038c45d4 — payplan.js:28 «مفيش نسب مدفونة هنا».
// السبب: التيست كان بيقيس حالة قديمة/مفترضة من الكود، مش قرار جديد.
// ٣) مصدر واحد للنسب: payplan مابيدفنش نسب — بياخدها من paysched (تعليق payplan.js:28)
const ppSrc = fs.readFileSync(path.join(__dirname, '..', 'payplan.js'), 'utf8');
// ١ يناير ٢٠٢٧ (UJ-DEP-24 — تحديث تيست مش تغيير سلوك): الفحص القديم كان بيمسك `let pct = 0`
// في payplan.js:83 (نسبة الإداري) ويعتبره نسبة سداد مكتوبة. الفحص بقى على النسب نفسها بس:
// أسماء حقول السداد، أو مصفوفة نسب مكتوبة. القاعدة (١٠/٥٠/٤٠ من paysched) زي ما هي.
const noHardcodedPct = (src) => !/\b(deposit_pct|after_load_pct|before_unload_pct)\s*[:=]\s*\d/.test(src) && !/\bpcts\s*[:=]\s*\[/.test(src) && !/\b(deposit_pct|after_load_pct|before_unload_pct)\s*:\s*\d/.test(src);
ok(/require\('\.\/paysched'\)/.test(ppSrc), 'payplan بياخد النسب من paysched (مصدر واحد)');
ok(noHardcodedPct(ppSrc), 'payplan مفيهوش أي نسبة مكتوبة', (ppSrc.match(/\b(deposit_pct|after_load_pct|before_unload_pct)\s*[:=]\s*\d/) || [])[0]);
ok(!noHardcodedPct(ppSrc + "\nconst deposit_pct = 60;\n"), 'الفحص بيمسك نسبة محقونة (اختبار الفحص نفسه)');

// ٤) إعدادات مجموعها مش ١٠٠ → رجوع للافتراضي ١٠/٥٠/٤٠
D.setSetting('pay_sched_deposit', 10); D.setSetting('pay_sched_after_load', 60); D.setSetting('pay_sched_before_unload', 40);
ok(fresh().pcts().join('/') === '10/50/40', 'مجموع ١١٠٪ → رجوع ١٠/٥٠/٤٠');

// ٥) إعدادات المالك الصحيحة بتتطبق
D.setSetting('pay_sched_deposit', 20); D.setSetting('pay_sched_after_load', 50); D.setSetting('pay_sched_before_unload', 30);
ok(fresh().pcts().join('/') === '20/50/30', 'إعدادات المالك ٢٠/٥٠/٣٠ بتتطبق');

// ٦) الافتراضيات في الإعدادات وحفظها على السيرفر بقت ٥٠/٤٠
const metaSrc = fs.readFileSync(path.join(__dirname, '..', 'meta.js'), 'utf8');
ok(/pay_sched_after_load: 50/.test(metaSrc) && /pay_sched_before_unload: 40/.test(metaSrc), 'افتراضي الإعدادات في meta: ٥٠ و٤٠');
ok(!/pay_sched_after_load: 60/.test(metaSrc), 'مفيش ٦٠ متبقي في افتراضي meta');
const srv = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
// ١ يناير ٢٠٢٧ (تحديث تيست): الحفظ بقى بيمر على _dflt — g('after_load', _dflt('pay_sched_after_load', 50)).
// التوقع القديم كان بيدوّر على g('after_load', 50) بالحرف، فكان بيفشل على الشكل الجديد الصح.
ok(/after_load', _dflt\('pay_sched_after_load', 50\)/.test(srv) && /before_unload', _dflt\('pay_sched_before_unload', 40\)/.test(srv), 'حفظ جدول السداد على السيرفر بياخد ٥٠/٤٠ افتراضي');

console.log(fail ? '\nFAILED 76 — ' + fail + '/' + (pass + fail) : '\nOK 76 — ' + pass + '/' + pass + ' فحص: جدول السداد ١٠/٥٠/٤٠');
process.exit(fail ? 1 : 0);
