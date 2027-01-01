'use strict';
// ============================================================================
// guard-EDIT-REASON-ONE-GATE — بوابة واحدة لسبب التعديل المالي.
// أمر main ١ يناير ٢٠٢٧: كانت ٣ نسخ (db.js تعديل مبلغ · server.js سعر نقلة عليها دفعة ·
//   salesquotes.js خصم تحت القاع) بحدود ١/٥/١٠ حروف ورسائل مختلفة. المصدر بقى D.requireEditReason.
// الضابط السالب: الحد الأدنى بيتغيّر بالـopts — لو البوابة بتتجاهل min، الحارس يقع.
//   node test/guard-EDIT-REASON-ONE-GATE.test.js
// ============================================================================
const path = require('node:path'); const fs = require('node:fs');
const H = require('./_evharness').boot('editreason');
const D = H.D;
let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 200) : '')); } else console.log('✓ ' + l); };
const grab = (fn) => { try { fn(); return null; } catch (e) { return e; } };

// (١) البوابة موجودة وفيها الشكل الموحّد
ok(typeof D.requireEditReason === 'function', '(١) D.requireEditReason موجودة');
const e0 = grab(() => D.requireEditReason({ reason: '' }));
ok(e0 && e0.code === 'EDIT_REASON_REQUIRED', '(١) سبب فاضي ⇒ رفض بكود EDIT_REASON_REQUIRED', e0 && e0.code);
ok(e0 && e0.status === 400, '(١) والرفض 400 (طلب ناقص، مش 500)', e0 && e0.status);
ok(e0 && e0.extra && e0.extra.need_reason === true && e0.extra.min === 5, '(١) والرد بيقول need_reason + الحد الأدنى ٥', e0 && JSON.stringify(e0.extra));

// (٢) الحد الافتراضي ٥ حروف
ok(grab(() => D.requireEditReason({ reason: '   ' })) !== null, '(٢) مسافات بس ⇒ رفض');
ok(grab(() => D.requireEditReason({ reason: 'سبب' })) !== null, '(٢) ٣ حروف ⇒ رفض');
ok(D.requireEditReason({ reason: '  اتفاق مع المالك  ' }) === 'اتفاق مع المالك', '(٢) سبب كفاية ⇒ يقبل وبيرجّع النص منظّف', 'اتفاق مع المالك');
ok(grab(() => D.requireEditReason({ reason: null })) !== null, '(٢) null ⇒ رفض (مش بيعدي بصمت)');

// (٣) الضابط السالب: min بيتغيّر فعلًا
const e10 = grab(() => D.requireEditReason({ reason: 'خمسة' }, { min: 10 }));
ok(e10 && e10.extra && e10.extra.min === 10, '(٣) min=10 ⇒ خمسة حروف مرفوضة والحد مذكور', e10 && JSON.stringify(e10.extra));
ok(D.requireEditReason({ reason: 'عشرة حروف كاملة' }, { min: 10 }) === 'عشرة حروف كاملة', '(٣) وmin=10 بيقبل ١٠ حروف');

// (٤) المواضع التلاتة بتستدعي البوابة — مش نسخة محلية
const ROOT = path.join(__dirname, '..');
const dbSrc = fs.readFileSync(path.join(ROOT, 'db.js'), 'utf8');
const svSrc = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
const sqSrc = fs.readFileSync(path.join(ROOT, 'salesquotes.js'), 'utf8');
ok((dbSrc.match(/function requireEditReason\(/g) || []).length === 1, '(٤) تعريف واحد بس للبوابة في db.js');
ok(/if \(post\) requireEditReason\(_st0/.test(dbSrc), '(٤) تعديل المبلغ بعد الإصدار بيعدي من البوابة');
ok(/D\.requireEditReason\(\{ reason: _why2 \}/.test(svSrc), '(٤) تعديل سعر نقلة عليها دفعة بيعدي من البوابة');
ok(/D\.requireEditReason\(\{ reason: reason \}, \{ min: 10/.test(sqSrc), '(٤) الخصم تحت القاع بيعدي من البوابة بحد ١٠');
ok(!/_why2\.length < 5/.test(svSrc), '(٤) مفيش فحص طول محلي متبقّي في server.js');
ok(!/String\(reason \|\| ''\)\.trim\(\)\.length < 10/.test(sqSrc), '(٤) ومفيش فحص طول محلي متبقّي في salesquotes.js');

console.log(fails ? '\nFAIL editreason — ' + fails : '\nOK editreason — كله أخضر');
process.exit(fails ? 1 : 0);
