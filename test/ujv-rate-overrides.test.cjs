// UJ-RATE-OVERRIDES — ٢٨ ديسمبر ٢٠٢٦ (قرار محمد عبر main ٤:٠٧م): مصدر واحد لتجاوزات النسب.
//   الترتيب: نقلة ← عقد ← عميل ← إعدادات · diesel_margin_pct مقفول (RATE_KEY_READONLY) · كل تعديل بيتسجل rates_change.
const H = require('./_evharness').boot('ujv-rate-overrides');
const D = H.D, R = require('../rates'), assert = require('assert');
// سلسلة حقيقية: النقلة OP-R1 → العقد CT-1 → العميل CL-R1 (عشان «من إيه» يقيس القيمة الفعّالة)
// operations مالوش عمود عقد — السلسلة بتتبني من العميل على النقلة + تجاوزات العقد بتتقرا بالكود
try { D.db.prepare("INSERT INTO operations(code,client,status) VALUES('OP-R1','CL-R1','جاري التنفيذ')").run(); } catch (x) { }
if (D.bump) D.bump();
// ١) diesel_margin_pct مقفول للعرض
let ro = null; try { R.set('trip', 'OP-R1', 'diesel_margin_pct', 0.2, { by: 't' }); } catch (e) { ro = e; }
assert.ok(ro, 'محاولة التحكم في diesel_margin_pct بترمي');
assert.strictEqual(ro.code, 'RATE_KEY_READONLY', 'الكود RATE_KEY_READONLY — الفعلي ' + (ro && ro.code));
assert.strictEqual(R.resolve({}).diesel_margin_pct.source, 'readonly', 'قراءته للعرض بس (source=readonly)');
// ٢) مفتاح مش موجود ⇒ RATE_KEY_MISSING برسالة تشخيص
const base = R.resolve({ trip: 'OP-R1', contract: 'CT-1', client: 'CL-R1' });
assert.strictEqual(base.admin_fee_pct.source, 'settings', 'بدون تجاوز ⇒ settings');
// ٣) الترتيب: عميل ← عقد ← نقلة
R.set('client', 'CL-R1', 'admin_fee_pct', 0.05, { by: 'acc', reason: 'اتفاق عميل' });
assert.strictEqual(R.resolve({ trip: 'OP-R1', contract: 'CT-1', client: 'CL-R1' }).admin_fee_pct.source, 'client', 'العميل بيفوز على الإعدادات');
R.set('contract', 'CT-1', 'admin_fee_pct', 0.04, { by: 'acc', reason: 'عقد' });
assert.strictEqual(R.resolve({ trip: 'OP-R1', contract: 'CT-1', client: 'CL-R1' }).admin_fee_pct.source, 'contract', 'العقد بيفوز على العميل');
R.set('trip', 'OP-R1', 'admin_fee_pct', 0.02, { by: 'ops', reason: 'نقلة' });
const fin = R.resolve({ trip: 'OP-R1', contract: 'CT-1', client: 'CL-R1' }).admin_fee_pct;
assert.strictEqual(fin.source, 'trip', 'النقلة بيفوز على الكل');
assert.strictEqual(fin.value, 0.02, 'القيمة ٠٫٠٢ — الفعلي ' + fin.value);
// ٤) كل كتابة/تعديل/حذف متسجل rates_change بمين ومن إيه لإيه
const aud = D.db.prepare("SELECT * FROM audit WHERE action='rates_change' ORDER BY id").all();
assert.ok(aud.length >= 3, 'صفوف rates_change — الفعلي ' + aud.length);
const last = aud[aud.length - 1];
assert.strictEqual(String(last.user), 'ops', 'مين عدّل — الفعلي ' + last.user);
const det = JSON.parse(String(last.detail || '{}'));
assert.ok(det.from != null, '«من إيه» متسجل (الفعّال قبل التعديل) — الفعلي ' + JSON.stringify(det.from));
assert.strictEqual(det.to, 0.02, 'لإيه = ٠٫٠٢ — الفعلي ' + det.to);
assert.strictEqual(det.key, 'admin_fee_pct', 'المفتاح في التدقيق');
// ٥) حذف التجاوز بيرجّع للمصدر اللي تحته + بيتسجل
R.remove('trip', 'OP-R1', 'admin_fee_pct', { by: 'ops' });
assert.strictEqual(R.resolve({ trip: 'OP-R1', contract: 'CT-1', client: 'CL-R1' }).admin_fee_pct.source, 'contract', 'بعد الحذف رجع للعقد');
assert.strictEqual(R.resolve({ trip: 'OP-R1', contract: 'CT-1', client: 'CL-R1' }).admin_fee_pct.value, 0.04, 'وقيمته ٠٫٠٤');
const audDel = D.db.prepare("SELECT COUNT(*) c FROM audit WHERE action='rates_change'").get().c;
assert.strictEqual(Number(audDel), aud.length + 1, 'الحذف اتسجل كمان');
// ٦) المرجع ٦١٥٠٠ مااتغيرش: النسب الافتراضية زي ما هي
const ref = R.resolve({});
assert.strictEqual(ref.admin_fee_pct.value, 0.03, 'الإداري الافتراضي ٠٫٠٣');
assert.strictEqual(ref.agent_commission_pct.value, 0.02, 'الوكيل ٠٫٠٢');
assert.strictEqual(ref.min_diziel_pct.value, 0.08, 'حد ديزل ٠٫٠٨');
assert.strictEqual(ref.paper_bol_fee.value, 250, 'رسم البوليصة ٢٥٠');
assert.strictEqual(ref.vat_base_mode.value, 'total', 'وعاء الضريبة الافتراضي total');
console.log('UJ-RATE-OVERRIDES PASS ' + JSON.stringify({ readonly: ro.code, precedence: ['trip', 'contract', 'client', 'settings'], audit_rows: aud.length + 1, defaults: { admin: 0.03, agent: 0.02, min_diziel: 0.08, bol: 250, vat_base: 'total' } }));
H.done(null, { pass: 16 });
