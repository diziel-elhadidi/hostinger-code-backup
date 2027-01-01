'use strict';
// ============================================================================
// PRICEAPPROVE-ON-ACCEPT-ONLY — اعتماد سعر العرض مطلوب على **قبول العرض بس**.
//   مصدر القرار: محمد ٢٨ ديسمبر ٧:٤٧م — «اعتماد سعر العرض مطلوب. يتوصل على قبول العرض بس —
//   مش على الفاتورة ولا على البث للملاك. priceapprove.js ليه صفر مستدعي دلوقتي؛ وصّله.»
//   المقيس: (١) الانتقال لـ«تم الاتفاق» من غير اعتماد ⇒ مرفوض ٤٠٠ · (٢) بعد الاعتماد ⇒ بيعدّي ·
//   (٣) تغيير السعر بعد الاعتماد ⇒ الموافقة بتبطل · (٤) إصدار الفاتورة **مش** متوقف على الاعتماد ·
//   (٥) حارس انحدار: مفيش نداء لـrequireApproved في مسار الفواتير.
//   node test/priceapprove-on-accept-only.test.js
// ============================================================================
const H = require('./_evharness').boot('priceapprove-accept');
const _ok0 = H.ok.bind(H); H.ok = (c, l, x) => _ok0(c, 'PRICEAPPROVE-ON-ACCEPT-ONLY: ' + l, x);
const fs = require('node:fs');
const path = require('node:path');
const D = H.D, ins = H.ins;
const PA = require('../priceapprove');

ins('parties', { code: 'CL-PA', type: 'عميل مباشر', name: 'عميل الاعتماد', status: 'نشط', approval: 'معتمد', credit_limit: 0, credit_days: 0 });
ins('offers', { code: 'OF-PA', date: '2026-12-20', client: 'CL-PA', from_place: 'القاهرة', to_place: 'أسيوط', status: 'جديد', tons: 20, trucks_needed: 1, price: 8000, unit_price: null, currency: 'جنيه', s_currency: 'جنيه', is_test: 0 });

// ١) من غير اعتماد ⇒ مرفوض (نفس الدالة اللي مسار القبول بيناديها)
let e1 = null;
try { PA.requireApproved(D.getRow('offers', 'OF-PA')); } catch (e) { e1 = e; }
H.ok(!!e1 && Number(e1.status) === 400, 'قبول عرض من غير اعتماد سعر ⇒ ٤٠٠', e1 && { s: e1.status, m: String(e1.message).slice(0, 80) });

// ٢) بعد الاعتماد ⇒ بيعدّي
PA.stateOf({ code: 'OF-PA' });   // بيتأكد إن جدول الاعتماد موجود
ins('offer_price_approvals', { offer: 'OF-PA', price: 8000, unit_price: null, by: 'mgr1', at: D.now(), note: 'اعتماد سعر' });
let e2 = null, ok2 = null;
try { ok2 = PA.requireApproved(D.getRow('offers', 'OF-PA')); } catch (e) { e2 = e; }
H.ok(!e2 && ok2 && ok2.approved === true, 'بعد اعتماد السعر القبول بيعدّي', e2 && String(e2.message).slice(0, 70));

// ٣) تغيير السعر بعد الاعتماد ⇒ الموافقة بتبطل
D.db.prepare('UPDATE offers SET price=9000 WHERE code=?').run('OF-PA');
const st3 = PA.stateOf(D.getRow('offers', 'OF-PA'));
H.ok(st3.approved === false && st3.reason === 'price_changed', 'تغيير السعر بعد الاعتماد بيلغي الموافقة', st3 && st3.reason);
let e3 = null; try { PA.requireApproved(D.getRow('offers', 'OF-PA')); } catch (e) { e3 = e; }
H.ok(!!e3 && /اتغير/.test(String(e3.message)), 'الموافقة الملغية بتمنع القبول التالي برسالة السعر اتغير', e3 && String(e3.message).slice(0, 60));

// ٤) مسار الفاتورة: بيتقاس بحارس انحدار تحت (مفيش نداء لـrequireApproved في invoices.js/bol.js).
//    السلوك الكامل (إصدار فاتورة على نقلة محسوبة) بيتغطّى في تيستات الفواتير القائمة — مش هنعيد بناء
//    نقلة كاملة هنا لمجرد نفي بوابة مش موجودة.

// ٥) حارس انحدار: الاعتماد في مسار القبول بس
const root = path.join(__dirname, '..');
const callers = [];
for (const f of fs.readdirSync(root)) {
  if (!f.endsWith('.js') || f === 'priceapprove.js') continue;
  let src = ''; try { src = fs.readFileSync(path.join(root, f), 'utf8'); } catch (e) { continue; }
  if (src.indexOf('requireApproved') < 0) continue;
  const lines = src.split('\n').map((l, i) => [i + 1, l]).filter(([, l]) => l.indexOf('requireApproved') >= 0 && l.indexOf('//') !== 0);
  callers.push(f + ':' + lines.map(([n]) => n).join(','));
}
H.ok(callers.length > 0, 'فيه مستدعي فعلي لـrequireApproved (مش صفر)', callers.join(' · '));
H.ok(callers.every((c) => !/^invoices\.js|^bol\.js|^bulkorders\.js/.test(c)), 'مفيش نداء في مسار الفواتير/البث', callers.join(' · '));

const f = H.T.fail.length;
console.log('\n' + (f ? 'FAILED — ' : 'OK — ') + '✓' + H.T.pass + ' ✗' + f);
process.exit(f ? 1 : 0);
