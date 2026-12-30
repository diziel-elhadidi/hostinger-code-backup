'use strict';
// ============================================================================
// GATES-198 — الإقرار على النقلة ممنوع على الملغاة
//
// الورقة (٢٨ ديسمبر ٢٠٢٦): `canAcknowledgeCustody` — ممنوع لما المفتاح cancelled أو void
// (كود TRIP_CANCELLED)، ومسموح في كل الحالات الحية والمسلّمة. إقرار قديم على نقلة اتلغت
// بعد كده يفضل مقروء — البوابة بتمنع إقرار جديد بس، ومفيش حذف.
//
// التشغيل: node test/custody-ack-198.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
let pass = 0, fail = 0;
const ok = (l, c, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 300) : '')); } else { pass++; console.log('ok ' + l); } };
let G = null; try { G = require('../gates'); } catch (e) { G = null; }
const ack = (status) => (G && typeof G.canAcknowledgeCustody === 'function' ? G.canAcknowledgeCustody({ code: 'OP-198', status: status }) : { ok: null, code: 'MISSING', message_ar: '' });

console.log('== GATES-198: الإقرار ==');
ok('GATES-198 canAcknowledgeCustody موجودة ومصدَّرة', !!G && typeof G.canAcknowledgeCustody === 'function');
for (const st of ['جاري التنفيذ', 'في الطريق', 'تم التسليم', 'مقفلة مالياً']) {
  const r = ack(st);
  ok('GATES-198 «' + st + '» ⇒ الإقرار متاح', r.ok === true && r.code === 'OK', r);
}
let r = ack('ملغاة');
ok('GATES-198 ملغية ⇒ TRIP_CANCELLED', r.ok === false && r.code === 'TRIP_CANCELLED', r);
r = ack('باطلة');
ok('GATES-198 باطلة ⇒ TRIP_CANCELLED', r.ok === false && r.code === 'TRIP_CANCELLED', r);
r = ack('حالة مخترعة');
ok('GATES-198 حالة غير معروفة ⇒ ممنوع', r.ok === false && r.code === 'UNKNOWN_STATUS', r);
ok('GATES-198 رسالة الرفض واضحة ومفيهاش تفصيل داخلي', /نقلة ملغية/.test(ack('ملغاة').message_ar) && !/سعر|تأمين|تليفون/.test(ack('ملغاة').message_ar));
const PORTAL = fs.readFileSync(path.join(__dirname, '..', 'portal.js'), 'utf8');
ok('GATES-198 راوت الإقرار بينادي canAcknowledgeCustody', /canAcknowledgeCustody\(o\)/.test(PORTAL));
ok('GATES-198 مفيش حذف لإقرار قديم عند الإلغاء', !/DELETE FROM .*custody.*ack/i.test(PORTAL));

console.log('\nالنتيجة: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
