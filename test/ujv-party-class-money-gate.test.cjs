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
// ٢) طرف تصنيفه unknown ⇒ الفاتورة مرفوضة بكود البوابة
trip('UNK', '');
let unkErr = null; try { IV.createFromOp({ opCode: 'OP-UNK', user: 'tester' }); } catch (e) { unkErr = e; }
assert.ok(unkErr, 'طرف unknown: الفاتورة اترفضت');
assert.strictEqual(unkErr.code, 'PARTY_CLASS_UNKNOWN', 'كود الرفض PARTY_CLASS_UNKNOWN — الفعلي ' + unkErr.code);
assert.strictEqual(Number(unkErr.status), 400, 'الستاتس ٤٠٠');
assert.strictEqual(!!D.db.prepare("SELECT 1 FROM invoices WHERE op_code='OP-UNK'").get(), false, 'مفيش فاتورة اتكتبت للطرف ده');
// ٣) إشعار الديبوزيت مرفوض لنفس الطرف
let depErr = null; try { DN.generate('OF-UNK', { username: 'tester' }); } catch (e) { depErr = e; }
assert.ok(depErr, 'إشعار الديبوزيت اترفض للطرف unknown');
assert.strictEqual(depErr.code, 'PARTY_CLASS_UNKNOWN', 'كود رفض الديبوزيت — الفعلي ' + depErr.code);
// ٤) إيصال الديبوزيت مرفوض لنفس الطرف
let recErr = null; try { DR.create({ client: 'CL-UNK', amount: 1000 }, { username: 'tester' }); } catch (e) { recErr = e; }
assert.ok(recErr, 'إيصال الديبوزيت اترفض للطرف unknown');
assert.strictEqual(recErr.code, 'PARTY_CLASS_UNKNOWN', 'كود رفض الإيصال — الفعلي ' + recErr.code);
console.log('UJ-PARTY-CLASS-GATE PASS ' + JSON.stringify({ known: r2(inv.total), invoice_block: unkErr.code, deposit_block: depErr.code, receipt_block: recErr.code }));
H.done();
