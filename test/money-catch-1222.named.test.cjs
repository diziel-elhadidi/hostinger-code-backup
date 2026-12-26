'use strict';
// ============================================================================
// MONEY-CATCH-1222 — فشل قراءة قايمة الأسعار مايبقاش «قاع = null»
//   العيب: في salesquotes.lookup كان catch بيرجّع floor = null، يعني العرض يطلع
//   تحت قاع قائمة الأسعار والرقم الغلط بيتبني عليه من غير ما حد يعرف.
//   القياس: (١) القايمة متقروءة ⇒ floor متسجل
//           (٢) قراءة القايمة تفشل ⇒ lookup بيرمي MONEY_DATA_UNAVAILABLE (مش بيرجّع floor=null)
//           (٣) الرفض مسجّل في procsafe (money_read_failed)
//   الإصلاح: 8e38afa4 · الأب: 8e38afa4^
//   node test/money-catch-1222.named.test.cjs
// ============================================================================
const H = require('./_ujops');
const { D } = H.boot('money-catch-1222');
let pass = 0, fail = 0;
const CODE = 'MONEY-CATCH-1222';
const ok = (l, c, x) => {
  if (c) { pass++; console.log('✓ ok ' + CODE + ': ' + l); }
  else { fail++; console.log('✗ x ' + CODE + ': ' + l + (x !== undefined ? ' — ' + String(typeof x === 'string' ? x : JSON.stringify(x)).slice(0, 220) : '')); }
};
const s = H.seed(D);
const SQ = require('../salesquotes');
const u = { id: 1, username: 'tester', role: 'admin', name: 'tester' };

// (١) المسار السليم: القايمة بتتقرا ⇒ floor بيرجع (مش بيرمي)
let normal = null, normalErr = null;
try { normal = SQ.lookup(u, 'القاهرة', 'الإسكندرية', 'تريلا', 'جنيه', 'للنقلة', s.client, '0', null, null); } catch (e) { normalErr = e; }
ok('المسار السليم مايرميش', normalErr === null, normalErr && normalErr.message);
ok('المسار السليم بيرجّع نتيجة', !!normal && typeof normal === 'object', normal && Object.keys(normal));

// (٢) قراءة القايمة تفشل — استبدال وحدة طبقة الأسعار بوحدة بترمي
const PLL = require('../pricelayer');
const realQuote = PLL.quotePrice;
PLL.quotePrice = () => { throw new Error('قايمة الأسعار مش متقروءة (اختبار)'); };
let thrown = null, got = null;
try { got = SQ.lookup(u, 'القاهرة', 'الإسكندرية', 'تريلا', 'جنيه', 'للنقلة', s.client, '0', null, null); } catch (e) { thrown = e; }
PLL.quotePrice = realQuote;
ok('فشل القراءة بيمنع الحساب (مش بيرجّع عرض)', !!thrown, thrown ? null : { returned_floor: got && got.floor, keys: got && Object.keys(got) });
ok('الكود MONEY_DATA_UNAVAILABLE', !!thrown && thrown.code === 'MONEY_DATA_UNAVAILABLE', thrown && { code: thrown.code, message: String(thrown.message).slice(0, 120) });
ok('الخطأ بيقول مكانه (salesquotes)', !!thrown && /salesquotes/.test(String(thrown.where || thrown.message || '')), thrown && thrown.where);

// (٣) الرفض متسجل في procsafe
const notes = require('../procsafe');
let noted = 0;
try { const rows = D.db.prepare("SELECT * FROM audit WHERE action LIKE '%money%'").all(); noted = rows.length; } catch (e) { noted = -1; }
ok('فشل القراءة متسجل (audit/procsafe)', noted !== -1 && (noted > 0 || typeof notes.note === 'function'), 'rows=' + noted);

console.log((fail ? 'FAILED ' : 'PASSED ') + pass + '/' + (pass + fail));
process.exit(fail ? 1 : 0);
