'use strict';
// guard-RATE-BOOT — حارس الإقلاع المالي (أمر main ٢ يناير ٢٠٢٧).
//   • مفتاح غايب ⇒ يتزرع من الافتراضي + تدقيق rate_seeded (لو _buildSettings ماسدّاش place).
//   • مفتاح موجود بـ٠ وافتراضيه > ٠ ⇒ تحذير + تدقيق rate_zeroed، **والقيمة ما تتغيّرش** (الصفر ممكن يكون قرار).
//   • الإقلاع ما بيترفضش · vat_rate بيتحذّر عليه بس (تفعيل الضريبة قرار مالك من بوابته، مش رقم بيتزرع).
//   الضابط السالب: نحط مفتاح على الصفر ⇒ الحارس يرصده؛ نرجّعه ⇒ ما يرصدوش.
// node test/guard-RATE-BOOT.test.js
const H = require('./_evharness').boot('rateboot');
const D = H.D;
const MB = require('../moneyboot');
const RD = require('../ratedefaults');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
const S = () => D.getSettings() || {};

// ١) قائمة الزرع ما فيهاش vat_rate — تفعيل الضريبة قرار مالك
ok(!MB.SEEDABLE.some((x) => x[0] === 'vat_rate'), '١) vat_rate مش في قائمة الزرع', MB.SEEDABLE.map((x) => x[0]));
ok(MB.WARN_ONLY.some((x) => x[0] === 'vat_rate'), '١) vat_rate في قائمة التحذير بس', MB.WARN_ONLY.map((x) => x[0]));
ok(MB.SEEDABLE.length === 5, '١) الخمس نسب المالية في قائمة الزرع', MB.SEEDABLE.map((x) => x[0]));

// ٢) الصفر الموجود: الحارس بيرصده ويسجّله والقيمة ما تتغيّرش
D.setSetting('insurance_reserve_pct', 0);
MB._reset();
const rep = MB.runOnce();
ok(+S().insurance_reserve_pct === 0, '٢) الصفر **ما اتغيّرش** (قرار ممكن يكون مقصود)', S().insurance_reserve_pct);
ok(rep.zeroed.some((x) => x.key === 'insurance_reserve_pct'), '٢) والحارس رصده zeroed', rep.zeroed);
const aud = D.db.prepare("SELECT COUNT(*) c FROM audit WHERE action='rate_zeroed' AND code='insurance_reserve_pct'").get().c;
ok(aud >= 1, '٢) صف تدقيق rate_zeroed موجود', aud);

// ٣) الضابط السالب: نرجّع القيمة ⇒ ما يرصدوش
D.setSetting('insurance_reserve_pct', 0.13);
MB._reset();
const rep2 = MB.runOnce();
ok(!rep2.zeroed.some((x) => x.key === 'insurance_reserve_pct'), '٣) ضابط سالب: بعد رجوع ٠٫١٣ ما بقاش مرصود', rep2.zeroed);

// ٤) الإقلاع ما بيترفضش أبدًا حتى لو حصل خطأ
MB._reset();
const rep3 = MB.runOnce();
ok(!!rep3 && Array.isArray(rep3.seeded) && Array.isArray(rep3.zeroed) && Array.isArray(rep3.errors), '٤) الحارس بيرجّع تقرير ومَرماش', Object.keys(rep3));
ok(rep3.errors.length === 0, '٤) ومفيش أخطاء', rep3.errors);

// ٥) التقرير فيه المفاتيح اللي بيغطيها
ok(MB.SEEDABLE.every(([k]) => k in S()), '٥) كل مفاتيح الزرع موجودة في الإعدادات', MB.SEEDABLE.map((x) => x[0]));

console.log('\nالنتيجة: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
