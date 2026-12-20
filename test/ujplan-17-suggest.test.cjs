'use strict';
// UJ-PLAN-17 — اقتراح نوع العربية والحمولة القصوى والمسار
const { boot, ok, finish } = require('./ujplan-harness.cjs');
const { p } = boot();
const s = p.suggest({ tons: 20, from_place: 'العاشر من رمضان', to_place: 'الإسكندرية' });
ok(s.truck_type === 'فرداني', '٢٠ طن → أقرب عربية تنفع (فرداني ٢٥ طن)', String(s.truck_type));
ok(s.max_load_ton === 25, 'الحمولة القصوى للنوع المقترح', String(s.max_load_ton));
ok(s.trucks === 1, 'عربية واحدة كفاية');
ok(s.route && s.route.km === 220, 'المسافة من محرك التسعير', JSON.stringify(s.route));
const big = p.suggest({ tons: 70 });
ok(big.trucks === 3 && big.max_load_ton === 30, '٧٠ طن → ٣ عربيات بأكبر نوع (٣٠ طن)', JSON.stringify(big));
ok(/أكبر/.test(big.note || ''), 'فيه سبب واضح لما الحمولة تزيد عن أكبر عربية', big.note);
const noTons = p.suggest({});
ok(noTons.truck_type === null, 'من غير حمولة مفيش اقتراح');
finish();
