// UJ-PARTY-CLASS-GATE — توصيل بوابة وكيل الواجهة: `partyclass.moneyBlock(party)` بترجّع ممنوع لأي طرف تصنيفه unknown.
// المطلوب: مسارات الفلوس عندي (إصدار الفاتورة · إشعار الديبوزيت · إيصال الديبوزيت) ترفض بكوده.
// الموديول مش موجود على الفرع ده بعد، فالبوابة بتشتغل بنفس القاعدة محليًا وبتسلّم لموديول الواجهة أول ما ينزل.
const H = require('./_evharness').boot('ujv-party-class-gate');
const D = H.D, path = require('node:path'), assert = require('assert');
const IV = require('../invoices');
const DN = require('../depositnotice');
const DR = require('../depositreceipts');
const r2 = (x) => Math.round(x * 100) / 100;
D.setSetting('insurance_premium', 'off'); D.bump();
function trip(sfx, cls) {
  H.ins('parties', { code: 'CL-' + sfx, name: 'عميل ' + sfx, type: 'عميل مباشر', client_class: cls, status: 'نشط', approval: 'معتمد', is_test: 0 });
  H.ins('offers', { code: 'OF-' + sfx, client: 'CL-' + sfx, client_name: 'عميل', status: 'تم الاتفاق', approval: 'معتمد', date: '2026-12-20', from_place: 'القاهرة', to_place: 'أسيوط', tons: 20, price: 61500, trucks_needed: 1, pay_terms: 'كاش', currency: 'جنيه', is_test: 0 });
  H.ins('operations', { code: 'OP-' + sfx, offer: 'OF-' + sfx, client: 'CL-' + sfx, supplier: 'SP-1', status: 'تم التسليم', approval: 'معتمد', c_rate: 61500, qty: 1, s_rate: 49500, calc: 'مقطوع', c_vat: 'نعم', c_cur: 'جنيه', start_date: '2026-12-20', is_test: 0 });
  D.bump();
}
// ١) طرف تصنيفه معروف ⇒ الفاتورة بتطلع عادي
trip('OK', 'شركة');
let okErr = null; try { IV.createFromOp({ opCode: 'OP-OK', user: 'tester' }); } catch (e) { okErr = e; }
assert.strictEqual(okErr, null, 'طرف معروف: الفاتورة طلعت — ' + (okErr && okErr.message));
const inv = D.db.prepare("SELECT total FROM invoices WHERE op_code='OP-OK'").get();
assert.strictEqual(r2(inv.total), 72213.30, 'الإجمالي ٧٢٢١٣٫٣٠ — الفعلي ' + inv.total);
// ٢) طرف تصنيفه unknown ⇒ **مش مرفوض** (قرار محمد ٢٨ ديسمبر، عبر main ٣:٥٦م: البوابة للتسجيل الجديد بس).
//    البوابة بترجع تحذير + صف تدقيق، والفلوس بتعدي. عميل موجود تصنيفه مش معروف مايتقفلش.
trip('UNK', '');
let unkErr = null; try { IV.assertMoneyAllowed('CL-UNK'); } catch (e) { unkErr = e; }
assert.strictEqual(unkErr, null, 'طرف unknown: assertMoneyAllowed مابيرميش — ' + (unkErr && unkErr.message));
const warnAud = D.db.prepare("SELECT COUNT(*) c FROM audit WHERE action='party_class_warn' AND code='CL-UNK'").get().c;
assert.ok(warnAud >= 1, 'تحذير party_class_warn متسجل على الطرف — الفعلي ' + warnAud);
// ٣) نفس النداء على طرف مصنّف: مفيش تحذير جديد
const before = D.db.prepare("SELECT COUNT(*) c FROM audit WHERE action='party_class_warn' AND code='CL-OK'").get().c;
try { IV.assertMoneyAllowed('CL-OK'); } catch (e) { }
const after = D.db.prepare("SELECT COUNT(*) c FROM audit WHERE action='party_class_warn' AND code='CL-OK'").get().c;
assert.strictEqual(after, before, 'طرف مصنّف: صفر تحذير (قبل ' + before + ' · بعد ' + after + ')');
// ٤) الفاتورة على طرف unknown بتطلع فعلًا (مفيش منع)
let unkInvErr = null, unkInv = null;
try { IV.createFromOp({ opCode: 'OP-UNK', user: 'tester' }); unkInv = D.db.prepare("SELECT total FROM invoices WHERE op_code='OP-UNK'").get(); } catch (e) { unkInvErr = e; }
assert.strictEqual(unkInvErr, null, 'فاتورة الطرف unknown طلعت — ' + (unkInvErr && unkInvErr.message));
assert.ok(unkInv && Number(unkInv.total) > 0, 'الفاتورة مكتوبة بإجمالي > ٠ — ' + (unkInv && unkInv.total));
console.log('UJ-PARTY-CLASS-GATE PASS ' + JSON.stringify({ known: r2(inv.total), unknown_invoice_total: unkInv && Number(unkInv.total), warns: warnAud, blocked: false }));
H.done(null, { pass: 7 });   // 2026-12-31 (أمر main): إعلان عدد الفحوص — الهارنس بيرفض صفر فحوص
