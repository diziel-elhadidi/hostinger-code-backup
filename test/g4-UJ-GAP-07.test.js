'use strict';
// test/g4-UJ-GAP-07.test.js — تأمين النقلة في تطبيق العميل: العميل يختار التأمين،
//   ويشوف سعره والوثيقة من مزود مرخّص.
const { src, ok, done } = require('./_g4');
const P = src('portal.js');
const INS = src('insurance.js');
const INSURE = src('insure.js');
ok(/ins_type/.test(P), 'UJ-GAP-07 · الطلب بياخد اختيار مؤمن/غير مؤمن (ins_type)');
// المطلوب: مسار للعميل يرجّع سعر التأمين من مزود + وثيقة/بوليصة
ok(/p\[1\] === 'insurance'/.test(P) || /p\[1\] === 'insure'/.test(P), 'UJ-GAP-07 · مسار تأمين في بوابة العميل', { portalInsuranceRoute: false });
ok(/premium|price|سعر/.test(INS + INSURE), 'UJ-GAP-07 · وحدة التأمين بتحسب قسط/سعر');
ok(/policy|وثيقة|بوليصة/.test(INS + INSURE), 'UJ-GAP-07 · فيه وثيقة/بوليصة تأمين تتولّد');
done('UJ-GAP-07');
