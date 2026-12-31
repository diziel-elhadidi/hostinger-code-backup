'use strict';
// DEF-192 — مطابقة العربيات للطلب بالحمولة الصافية (إجمالي النوع − الوزن الفارغ) مش بالحمولة الاسمية المسجّلة.
// البند: «المطابقة بتقبل عربية ٤٠ طن اسمي على طلب ٣٥ طن، والصافي المسجّل لنوعها ٣١ طن ⇒ العربية بتتحمّل زيادة».
// التيست ده بيقفل الحسبة نفسها (netpayload.capTons) وبيكد إن quotes.candidates بقت بتستخدمها.
const fs = require('fs'); const path = require('path'); const os = require('os');
process.env.DATA_DIR = path.join(os.tmpdir(), 'dz-test-def192-' + process.pid);
const NP = require('../netpayload');

let pass = 0, fail = 0;
const ok = (name, cond, got) => { if (cond) { pass++; console.log('  ok   ' + name); } else { fail++; console.log('  FAIL ' + name + (got === undefined ? '' : ' — got ' + JSON.stringify(got))); } };

// مواصفات زي اللي في meta.truckSpecs: الصافي = gross − empty
const SPECS = {
  'تريلا ستارة': { gross_kg: 40000, empty_kg: 9000, max_load_kg: 31000, needs_confirm: true },
  'دينا': { gross_kg: 5000, empty_kg: 1800, max_load_kg: 3200, needs_confirm: true },
  'تريلا قلاب': { gross_kg: null, empty_kg: null, max_load_kg: null, needs_confirm: true }   // نوع بدون صافي مسجّل
};

console.log('DEF-192 — الحمولة الصافية');

// 1) الصافي من المواصفة
ok('صافي «تريلا ستارة» = 31 طن', NP.netOf(SPECS['تريلا ستارة']) === 31, NP.netOf(SPECS['تريلا ستارة']));
ok('صافي نوع بدون مواصفة = null', NP.netOf(SPECS['تريلا قلاب']) === null, NP.netOf(SPECS['تريلا قلاب']));

// 2) السعة = الأقل بين الاسمي والصافي — الحالة اللي في البند
const t40 = { code: 'T1', type: 'تريلا ستارة', tons: 40 };
ok('تريلا ٤٠ اسمي / ٣١ صافي ⇒ السعة ٣١', NP.capTons(t40, SPECS) === 31, NP.capTons(t40, SPECS));
ok('طلب ٣٥ طن: العربية ما بتطابقش', !(NP.capTons(t40, SPECS) >= 35));
ok('طلب ٣٠ طن: العربية بتطابق', NP.capTons(t40, SPECS) >= 30);

// 3) الاسمي أقل من الصافي ⇒ الاسمي هو الحاكم (ما بنزوّدش سعة حد)
const t25 = { code: 'T2', type: 'تريلا ستارة', tons: 25 };
ok('تريلا ٢٥ اسمي / ٣١ صافي ⇒ السعة ٢٥', NP.capTons(t25, SPECS) === 25, NP.capTons(t25, SPECS));

// 4) نوع بدون صافي مسجّل ⇒ بنرجع للاسمي (بيانات ناقصة مش رفض)
const tq = { code: 'T3', type: 'تريلا قلاب', tons: 30 };
ok('نوع بدون صافي ⇒ السعة = الاسمي ٣٠', NP.capTons(tq, SPECS) === 30, NP.capTons(tq, SPECS));
const tun = { code: 'T4', type: '', tons: 20 };
ok('نوع غير مسجّل ⇒ السعة = الاسمي ٢٠', NP.capTons(tun, SPECS) === 20, NP.capTons(tun, SPECS));

// 5) عربية بصافي وبدون اسمي ⇒ الصافي
const tnoname = { code: 'T5', type: 'دينا' };
ok('دينا بدون اسمي ⇒ السعة ٣.٢', NP.capTons(tnoname, SPECS) === 3.2, NP.capTons(tnoname, SPECS));

// 6) عربية بدون أي سعة معروفة ⇒ null (ما تتقصّاش من المطابقة)
const tnone = { code: 'T6', type: '', tons: '' };
ok('بدون سعة معروفة ⇒ null', NP.capTons(tnone, SPECS) === null, NP.capTons(tnone, SPECS));

// 7) أرقام مكتوبة بفواصل: بتتقرا مجهولة (زي compute.N) وما تتفسّرش لسعة مزيّفة، والصافي هو اللي بيمسك
ok('«18,5» اسمي مش رقم ⇒ مجهول مش 185', NP.nominalOf({ tons: '18,5' }) === null, NP.nominalOf({ tons: '18,5' }));
ok('«40,000» اسمي مش رقم ⇒ مجهول', NP.nominalOf({ tons: '40,000' }) === null, NP.nominalOf({ tons: '40,000' }));
ok('اسمي مجهول + نوع بصافي ⇒ بنطابق بالصافي 31', NP.capTons({ type: 'تريلا ستارة', tons: '40,000' }, SPECS) === 31, NP.capTons({ type: 'تريلا ستارة', tons: '40,000' }, SPECS));

// 8) التوصيل: candidates بقت بتطابق بـcapTons وبتعدّ اللي فشل بالصافي
const src = fs.readFileSync(path.join(__dirname, '..', 'quotes.js'), 'utf8');
ok('quotes.js بيستورد netpayload', /require\('\.\/netpayload'\)/.test(src));
ok('candidates بيحسب capOf من مواصفات الإعدادات', /const capOf = \(t\) => NP\.capTons\(t, specs\)/.test(src));
ok('المطابقة بتستخدم capOf مش t.tons', /const matched = free\.filter\(t => !reqTons \|\| !capOf\(t\) \|\| capOf\(t\) >= reqTons\)/.test(src));
ok('اللي فشل بالصافي بيتعدّ (net_short) ومش بيتشال في السر', /net_short: netShort/.test(src) && /netShort = reqTons \? free\.filter/.test(src));

console.log('\n' + pass + ' ok / ' + fail + ' fail');
process.exit(fail ? 1 : 0);
