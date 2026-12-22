'use strict';
// ============================================================================
// «خطة النقل» (قرار محمد ١٩ ديسمبر ٢٠٢٦): جدول + API، مربوطة بالطلب، وكل حقل قايمة منسدلة.
// بنود محمد: إنشاء خطة في حساب العميل (اختيارية، أكتر من واحدة) · اختيار خطة وقت الطلب ·
// كل الحقول قوايم (أماكن/نوع بضاعة/نوع شاحنة/وحدة/كمية/مواعيد) · بنودها تتنقل للطلب والبوليصة ·
// تعديل وحذف · خطة استُخدمت في طلبات سابقة تتقفل ولا تتمسح.
//   node test/plan-1219.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else { console.log('✓ ' + l); } };
const ROOT = path.join(__dirname, '..');
const R = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');

const TP = require('../transpplan');
const D = require('../db');

// ١) الجدول والأعمدة
const cols = D.db.prepare('PRAGMA table_info(transport_plans)').all().map((c) => c.name);
for (const c of ['code', 'party', 'from_place', 'to_place', 'cargo_kind', 'truck_type', 'qty_unit', 'qty', 'pickup_date', 'deliver_date', 'status', 'used_count', 'closed_reason']) ok(cols.includes(c), 'عمود transport_plans.' + c);
ok(cols.includes('last_offer') && cols.includes('last_used_at'), 'الخطة بتسجل آخر طلب استخدمها');
const ocols = D.db.prepare('PRAGMA table_info(offers)').all().map((c) => c.name);
ok(ocols.includes('plan_code'), 'الطلب بيحمل كود الخطة (offers.plan_code)');

// ٢) القوايم من مصدر واحد
const o = TP.options();
ok(Array.isArray(o.places) && Array.isArray(o.cargo_kinds) && Array.isArray(o.truck_types) && Array.isArray(o.qty_units), 'options() بترجّع الأماكن وأنواع البضاعة والشاحنات والوحدات');
ok(o.close_reasons.length >= 3, 'أسباب الإقفال قايمة (' + o.close_reasons.join(' · ') + ')');
ok(o.qty_units.join('|') === 'يوم|شهر', 'وحدة الخطة = يوم/شهر (نفس قرار شاشة الطلب)');
ok(o.cargo_kinds.join('|') === 'مبرد|مجمد|جاف|حاويات|معدات', 'نوع البضاعة = قايمة شاشة الطلب');

// ٣) التحقق: نص حر مرفوض، قيمة من القايمة مقبولة
const bad = (m) => { const e = new Error(m); e.status = 400; return e; };
let threw = false; try { TP.validate({ from_place: 'مكان مش في القايمة', to_place: 'مكان مش في القايمة' }, bad, false); } catch (e) { threw = true; }
ok(threw, 'مكان مش من القايمة بيترفض');
threw = false; try { TP.validate({ cargo_kind: 'أي حاجة' }, bad, true); } catch (e) { threw = true; }
ok(threw, 'نوع بضاعة حر بيترفض');
threw = false; try { TP.validate({ truck_type: 'قلاب مخصوص' }, bad, true); } catch (e) { threw = true; }
ok(threw, 'نوع شاحنة حر بيترفض');
threw = false; try { TP.validate({ qty_unit: 'طن' }, bad, true); } catch (e) { threw = true; }
ok(threw, 'وحدة خارج القايمة (طن) بترفض');
const vv = TP.validate({ cargo_kind: 'مبرد', truck_type: o.truck_types[0], qty_unit: 'يوم', qty: 3, pickup_date: '2026-12-20', deliver_date: '2026-12-22' }, bad, true);
ok(vv.cargo_kind === 'مبرد' && vv.qty_unit === 'يوم' && vv.qty === 3, 'القيم اللي من القايمة بتعدي');
threw = false; try { TP.validate({ pickup_date: '20/12/2026' }, bad, true); } catch (e) { threw = true; }
ok(threw, 'تاريخ بصيغة غلط بيترفض');

// ٤) الربط بالطلب
const P = R('portal.js');
ok(/require\('\.\/transpplan'\)\.route\(/.test(P), 'مسار /api/portal/plans موصول في portal.js');
ok(/transpplan'\)\.fillOrder\(b\.plan, party\.code, b\)/.test(P), 'إنشاء الطلب بيملا بنوده من الخطة');
ok(/transpplan'\)\.markUsed\(_planRow, out\.code\)/.test(P), 'الخطة بتتسجل مستخدمة بعد إنشاء الطلب');
ok(/'plan_code'\]\), \{ client: party\.code/.test(P), 'كود الخطة بيتخزن على الطلب');
ok(/'container_weight', 'plan'\]/.test(P), 'حقل plan مقبول في جسم الطلب');

// ٥) الحذف ممنوع لو الخطة اتستخدمت — تتقفل بس
const T = R('transpplan.js');
ok(/used_count > 0\) \{ const e = bad\('الخطة .* مينفعش تتمسح/.test(T), 'خطة استُخدمت مينفعش تتمسح');
ok(/must_close: true/.test(T), 'الرد بيقول للواجهة تقفلها بدل الحذف');
ok(/if \(!inList\(CLOSE_REASONS, why\)\) throw bad/.test(T), 'سبب الإقفال لازم يكون من القايمة');

console.log(fails ? `\nFAILED (${fails})` : '\nALL OK');
process.exit(fails ? 1 : 0);
