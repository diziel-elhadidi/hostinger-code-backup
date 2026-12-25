'use strict';
// ============================================================================
// UJ-MONEY-02 — client_credits تعريف واحد بمخطط واحد.
//   (١) الجدول فيه أعمدة المخطط الجديد (currency/remaining/refund_state) والقديمة (cur/bol_id/ref).
//   (٢) addCredit (invoices.js) بيكتب من غير «table client_credits has no column named currency».
//   (٣) مسار credits.js التاني بيكتب في نفس الجدول، والرصيد بيتقرا صح من الاتنين.
//   (٤) تعريف الجدول موجود في ملف واحد بس في الكود.
//   node test/uj-money-02-client-credits-single-def.test.js
// ============================================================================
const fs = require('node:fs'), path = require('node:path');
const H = require('./_evharness').boot('ccredits');
const D = H.D, ins = H.ins, now = D.now();
const IN = require('../invoices');
ins('parties', { code: 'CL-CC', type: 'عميل مباشر', name: 'عميل رصيد', status: 'نشط', approval: 'معتمد', created_at: now });
const cols = H.cols('client_credits');
H.ok(cols.has('currency') && cols.has('remaining') && cols.has('refund_state'), 'UJ-MONEY-02: المخطط الجديد موجود (currency/remaining/refund_state)', [...cols].join(','));
H.ok(cols.has('cur') && cols.has('bol_id') && cols.has('ref'), 'UJ-MONEY-02: وأعمدة المخطط القديم موجودة — الترحيل مش كسر', [...cols].join(','));
let e1 = null, r1 = null;
try { r1 = IN.addCredit({ party: 'CL-CC', cur: 'جنيه', amount: 300, source: 'اختبار', ref: 'T-1' }); } catch (e) { e1 = e; }
H.ok(!e1, 'UJ-MONEY-02: addCredit بيكتب من غير خطأ عمود ناقص', e1 && e1.message);
H.ok(r1 && r1.id && IN.creditOf('CL-CC', 'جنيه') === 300, 'UJ-MONEY-02: الرصيد الدائن بيتقرا بعد الكتابة', r1 && JSON.stringify(r1) + ' credit=' + IN.creditOf('CL-CC', 'جنيه'));
const CR = require('../credits')(D);
let e2 = null;
try { CR.add({ party: 'CL-CC', amount: 200, bolId: 1, bolNo: 'B-1', ref: 'T-2' }); } catch (e) { e2 = e; }
H.ok(!e2, 'UJ-MONEY-02: مسار credits.js التاني بيكتب في نفس الجدول من غير خطأ', e2 && e2.message);
H.ok(IN.creditOf('CL-CC', 'جنيه') === 500, 'UJ-MONEY-02: الرصيد النهائي ٥٠٠ من المسارين على نفس الجدول', IN.creditOf('CL-CC', 'جنيه'));
const defs = fs.readdirSync(path.join(__dirname, '..')).filter((f) => f.endsWith('.js')).filter((f) => {
  try { return /CREATE TABLE IF NOT EXISTS client_credits/.test(fs.readFileSync(path.join(__dirname, '..', f), 'utf8')); } catch (e) { return false; }
});
H.ok(defs.length === 1 && defs[0] === 'invoices.js', 'UJ-MONEY-02: تعريف الجدول في ملف واحد بس (invoices.js)', defs.join(','));
H.done('client_credits: تعريف واحد ومسارين كتابة متوافقين');
