'use strict';
// test/g4-UJ-PORTAL-FIELDS-02.test.js — قايمة سماح العميل (allow-list) بدل منع بالأسماء.
//   الفحص بينفّذ قايمة السماح الحقيقية من portal.js وبيتأكد إنها قايمة سماح فعلاً:
//   الحقول المالية/الداخلية مش فيها، وأي حقل جديد مش فيها بالتعريف.
const { src, ok, done } = require('./_g4');
const S = src('portal.js');
const i = S.indexOf('const PORTAL_FIELDS_CREATE = new Set([');
const j = S.indexOf(']);', i);
ok(i > 0 && j > i, 'قايمة السماح PORTAL_FIELDS_CREATE موجودة في portal.js');
let set = null;
try { set = new Function(S.slice(i, j + 3) + '\nreturn PORTAL_FIELDS_CREATE;')() } catch (e) { ok(false, 'قايمة السماح اتنفذت', e.message); }
if (set) {
  ok(set.size >= 20, 'القايمة فيها حقول الطلب المعروفة', set.size);
  const forbidden = ['price', 'c_rate', 's_rate', 'client_price', 'supplier_price', 'margin', 'commission', 'commission_pct', 'distance_km', 'grace_days', 'discount', 'admin_fee'];
  const leaked = forbidden.filter((k) => set.has(k));
  ok(leaked.length === 0, 'UJ-PORTAL-FIELDS-02 · مفيش سعر/هامش/عمولة/مسافة/أيام سماح في قايمة السماح', leaked);
  const junk = ['__proto__', 'constructor', 'is_admin', 'role', 'approval'];
  ok(junk.every((k) => !set.has(k)), 'UJ-PORTAL-FIELDS-02 · مفيش مفاتيح صلاحيات/قرار داخلي');
  ok(set.has('from_place') && set.has('to_place') && set.has('cargo') && set.has('tons'), 'UJ-PORTAL-FIELDS-02 · حقول الطلب الأساسية موجودة');
  ok(/else b\.weigh_tol = 0\.003/.test(S), 'UJ-PORTAL-FIELDS-02 · نسبة سماح الوزن بيحطها السيرفر (قيمة العميل بتتغلب)');
}
// السلوك: أي مفتاح مش في القايمة بيتشال قبل التخزين (مش deny-list بأسماء)
ok(/PORTAL_ALLOW\.has\(_ak\)[\s\S]{0,80}delete b\[_ak\]/.test(S), 'UJ-PORTAL-FIELDS-02 · الطلب بيتفلتر على القايمة قبل التخزين');
ok(!/if \(\[.*'s_rate'.*\]\.includes/.test(S), 'UJ-PORTAL-FIELDS-02 · مفيش منع بالأسماء بدل القايمة');
done('UJ-PORTAL-FIELDS-02');
