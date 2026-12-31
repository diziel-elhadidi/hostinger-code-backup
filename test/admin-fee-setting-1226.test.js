// قرار محمد ٢٦ ديسمبر ٢٠٢٦ (268626004 عبر Main): نسبة الرسوم الإدارية إعداد في شاشة الإعدادات
// (settings.admin_fee_pct)، قابلة للتجاوز على نقلة بعينها (tripsplit/op_split)، والافتراضي ٣٪ لو مفيش حاجة.
// بيفشل على الكود القديم: pricelayer كان بياخد الافتراضي من الكود وماكانش يقرا settings.admin_fee_pct خالص.
const H = require('./_evharness').boot('adminfee1226');
const D = H.D;
const db = D.db;

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' :: ' + JSON.stringify(x) : '')); } };
const near = (a, b) => Math.abs(Number(a) - Number(b)) < 1e-9;

const PL = require('../pricelayer');
const TS = require('../tripsplit');
const INV = require('../invoices');

// ---- ١) الافتراضي ٣٪ لو مفيش إعداد ----
try { db.prepare("DELETE FROM settings WHERE k='admin_fee_pct'").run(); } catch (e) { console.log('WARN del: ' + e.message); }
try { db.prepare("INSERT OR REPLACE INTO settings(k,v) VALUES('pricing','{}')").run(); } catch (e) { }
ok(!!PL.settingsAdminPct, 'pricelayer بيعرض settingsAdminPct');
ok(near(PL.adminPct(), 0.03), 'الافتراضي ٣٪ بدون أي إعداد', PL.adminPct());
ok(near(PL.ratesFor('single').admin_pct, 0.03), 'ratesFor(single) = 0.03 افتراضي', PL.ratesFor('single').admin_pct);

// ---- ٢) الإعداد بيتطبق على الحساب ----
D.setSetting('admin_fee_pct', 0.05);
const _sAdmin = PL.settingsAdminPct ? PL.settingsAdminPct() : NaN;
ok(near(_sAdmin, 0.05), 'settingsAdminPct بيقرا الإعداد', String(_sAdmin));
ok(near(PL.adminPct(), 0.05), 'adminPct بياخد من الإعداد (0.05)', PL.adminPct());
ok(near(PL.ratesFor('single').admin_pct, 0.05), 'ratesFor(single) بياخد من الإعداد', PL.ratesFor('single').admin_pct);
// ٣١ ديسمبر ٢٠٢٦ (حكم main): القاعدة الشغالة في محرك النسب هي:
//   «**قيمة مسجّلة للحالة = اتبع الإعداد العام؛ قيمة مختلفة = هي اللي تتحسب**»
//   (pricelayer.js:146: admin_pct = (_def.admin_pct === DEFAULT_ADMIN_ON_TOP_PCT ? settingsAdminPct() : _def.admin_pct)).
//   حالة «عقد» مسجّلة على الافتراضي العام (DEFAULT_ADMIN_ON_TOP_PCT) ⇒ بتتبع الإعداد — ده سلوك مقصود مش عطل.
//   النقص الحقيقي (إن ٠٪ صريح و٠٪ غير مسجّل مش متفرقين) مسجّل بند لوحده: ADMIN-FEE-EXPLICIT-ZERO.
ok(near(PL.ratesFor('contract').admin_pct, 0.05), 'حالة «عقد» مسجّلة على الافتراضي ⇒ بتتبع الإعداد العام (0.05)', PL.ratesFor('contract').admin_pct);

// ---- ٣) الإعداد بيسري على سطر الفاتورة فعلاً ----
const op = 'OP-2026-900001';
try {
  db.prepare("INSERT OR REPLACE INTO operations(code,status,start_date,c_rate,s_rate,tons,c_cur,s_cur,calc,qty_plan,is_test) VALUES(?,?,?,?,?,?,?,?,?,?,0)").run(op, 'تم التسليم', '2026-12-26', 10000, 8000, 30, 'جنيه', 'جنيه', 'بالنقلة (مبلغ مقطوع)', 1);
  db.bump();   // الإدخال مباشر في القاعدة — لازم نبلّغ الكومبيوت
} catch (e) { console.log('WARN op: ' + e.message); }
let lines = null;
try { const o = require('../compute').computeAll().maps.ops.get(op); lines = o ? INV.linesFor(o) : null; } catch (e) { lines = null; }
// ٢٨ ديسمبر ٢٠٢٦ (قرار main ٥:٣٦): الإداري جوّه سطر النقل — مفيش سطر «رسوم إدارية» على فاتورة العميل
const adminLine = lines && (lines.lines || []).find((l) => /رسوم إدارية/.test(String(l.description)));
ok(!adminLine, 'مفيش سطر «رسوم إدارية» على الفاتورة (الإداري جوّه سطر النقل)', lines && lines.lines);
{
  const _o = require('../compute').computeAll().maps.ops.get(op);
  const _cp = Number(_o && _o.client_price), _adm = Number(_o && _o.cp_admin);
  ok(near(Number(lines.subtotal), Math.round((_cp + _adm) * 100) / 100), 'الإجمالي قبل الضريبة = سعر العميل + الإداري (ملموم جوّه السطر)', { sub: lines.subtotal, calc: _cp + _adm });
  ok(near(_adm, Math.round(_cp * 0.05 * 100) / 100), 'الإداري = ٥٪ من قيمة النقل (من الإعداد)', { cp: _cp, adm: _adm });
  ok(_adm > 0 && near(Number(lines.subtotal) - _adm, _cp), 'الإجمالي مع الإداري = الإجمالي بدونه + الإداري (٥٪ متحصّل، مش متشال)', { sub: lines.subtotal, adm: _adm, without: Number(lines.subtotal) - _adm });
}

// ---- ٤) تجاوز النقلة بيغلب الإعداد ----
try { TS.setOverride(op, { admin_fee_pct: 0.07, diesel_margin_pct: 0.2, agent_commission_pct: 0.02, reason: 'اتفاق خاص مع العميل' }, { username: 'qa1226', role: 'admin' }); } catch (e) { console.log('WARN override: ' + e.message); }
ok(near(INV.adminRateFor(op), 0.07), 'تجاوز النقلة بيغلب الإعداد (0.07)', INV.adminRateFor(op));
ok(near(PL.adminPct(), 0.05), 'الإعداد العام زي ما هو بعد تجاوز النقلة (0.05)', PL.adminPct());

// ---- ٥) تغيير العمولة مابيثبّتش النسبة الإدارية في cases ----
try { TS.saveCfg({ admin_fee_pct: PL.adminPct(), diesel_margin_pct: 0.18, agent_commission_pct: 0.02 }); } catch (e) { console.log('WARN saveCfg: ' + e.message); }
D.setSetting('admin_fee_pct', 0.04);
ok(near(PL.adminPct(), 0.04), 'بعد تعديل العمولة، تغيير الإعداد لسه بيسري (0.04)', PL.adminPct());

// أمر-٢٧٦ (٢٣ ديسمبر): النسبة من الإعدادات — تجاوز النقلة ← الإعداد ← 0.03؛ cases.single.admin_pct مش داخل الحساب. تحديث توقع التيست ٢٧ ديسمبر.

// ---- ٦) تجاوز الحالة في sales_layer.cases بيغلب الإعداد العام ----
const st = D.getSettings() || {};
const pricing = Object.assign({}, st.pricing || {});
const layer = Object.assign({}, pricing.sales_layer || {});
const cases = Object.assign({}, layer.cases || {});
cases.single = Object.assign({}, cases.single || {}, { admin_pct: 0.06 });
layer.cases = cases; pricing.sales_layer = layer;
D.setSetting('pricing', pricing);
ok(near(PL.ratesFor('single').admin_pct, 0.04), 'تجاوز الحالة في cases مابيغلبش الإعداد — النسبة فضلت 0.04 (أمر-٢٧٦)', PL.ratesFor('single').admin_pct);

console.log('TOTAL ok=' + pass + ' fail=' + fail);
process.exit(fail ? 1 : 0);
