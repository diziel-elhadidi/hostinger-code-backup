'use strict';
// ============================================================================
// GATES-187 — موافقة التسوية ممنوعة قبل التسليم
//
// الورقة (٢٨ ديسمبر ٢٠٢٦): دالة `canApproveSettlement` تاخد الرحلة وسجل التسليم.
// مسموح فقط لما مفتاح حالة الرحلة `delivered` وفيه سجل تسليم بالوزن أو الكمية المستلمة.
// ممنوع قبل التسليم، وبعد الإلغاء، وبعد الإقفال، ولو التسليم مسجّل ناقص. الحالة غير المعروفة = ممنوع.
//
// التشغيل: node test/settlement-approval-187.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
let pass = 0, fail = 0;
const ok = (l, c, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 300) : '')); } else { pass++; console.log('ok ' + l); } };

let G = null; try { G = require('../gates'); } catch (e) { G = null; }
const can = (op, d) => (G && typeof G.canApproveSettlement === 'function' ? G.canApproveSettlement(op, d) : { ok: null, code: 'MISSING', message_ar: '', message_en: '' });
const op = (status, extra) => Object.assign({ code: 'OP-187', status: status }, extra || {});

console.log('== GATES-187: القرار ==');
ok('GATES-187 canApproveSettlement موجودة ومصدَّرة', !!G && typeof G.canApproveSettlement === 'function');
let r = can(op('تم التسليم', { _pod: 1, qty: 12 }), null);
ok('GATES-187 مسلّمة وسجل التسليم كامل ⇒ الموافقة تتفتح', r.ok === true && r.code === 'OK_APPROVE', r);
r = can(op('تم التسليم', { _pod: 0 }), null);
ok('GATES-187 مسلّمة بلا سجل تسليم ⇒ POD_MISSING', r.ok === false && r.code === 'POD_MISSING', r);
r = can(op('تم التسليم', { _pod: 1, qty: 0, weight_kg: 0 }), null);
ok('GATES-187 سجل تسليم من غير وزن ولا كمية ⇒ POD_MISSING', r.ok === false && r.code === 'POD_MISSING', r);
r = can(op('تم التسليم', { _pod: 1, weight_kg: 900 }), null);
ok('GATES-187 الوزن لوحده يكفي كسجل تسليم', r.ok === true, r);
r = can(op('جاري التنفيذ'), { pod: true, qty: 5 });
ok('GATES-187 مسندة أو قيد التنفيذ ⇒ مرفوض', r.ok === false && r.code === 'NOT_DELIVERED', r);
r = can(op('ملغاة'), { pod: true, qty: 5 });
ok('GATES-187 ملغية ⇒ مفيش تسوية', r.ok === false && r.code === 'CANCELLED', r);
r = can(op('مقفلة مالياً'), { pod: true, qty: 5 });
ok('GATES-187 مقفولة ⇒ التسوية مقفولة أصلًا', r.ok === false && r.code === 'ALREADY_SETTLED', r);
r = can(op('حالة مخترعة'), { pod: true, qty: 5 });
ok('GATES-187 حالة غير معروفة ⇒ ممنوع (فشل مغلق)', r.ok === false && r.code === 'UNKNOWN_STATUS' && r.known === false, r);
r = can(op('delivered'), { pod: true, qty: 3 });
ok('GATES-187 المفتاح اللاتيني مقبول', r.ok === true && r.key === 'delivered', r);
ok('GATES-187 رسالة الرفض بتقول ليه وإيه اللي يعمله', /قبل تسليم الشحنة/.test(can(op('جاري التنفيذ')).message_ar) && /خدمة العملاء/.test(can(op('تم التسليم', { _pod: 0 })).message_ar), can(op('جاري التنفيذ')).message_ar);
ok('GATES-187 الرسالة مفيهاش سعر عربية ولا تأمين ولا تليفون سواق', !/سعر عربية|تأمين|تليفون|هامش|عمولة/.test(can(op('جاري التنفيذ')).message_ar + can(op('تم التسليم', { _pod: 0 })).message_ar));

console.log('== GATES-187: الراوت بينادي الدالة ومفيش مقارنة نص ==');
const PORTAL = fs.readFileSync(path.join(__dirname, '..', 'portal.js'), 'utf8');
// POD-MISSING-TWO-SOURCES: الراوت بينده الدالة بسجل التسليم كمان — التوقع القديم كان وسيط واحد بس.
ok('GATES-187 راوت الموافقة على التسوية بينادي canApproveSettlement', /settle-ok[\s\S]{0,1200}canApproveSettlement\(o[,)]/.test(PORTAL));
ok('GATES-187 المقارنة النصية القديمة اتشالت من الراوت', !/الموافقة على التسوية تُفتح بعد تسليم الشحنة/.test(PORTAL));

console.log('\nالنتيجة: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
