'use strict';
// test/g4-UJ-GAP-05.test.js — دفع فعلي في تطبيق العميل (تحصيل أونلاين).
//   السيرفر فيه مسار pay/start، بس البوابة مقفولة بمفتاح client_pay_enabled (افتراضيًا مقفول).
const { src, ok, done } = require('./_g4');
const { tempDb } = require('./_g4');
const { D } = tempDb('ujgap05');
const P = src('portal.js');
ok(/p\[1\] === 'pay' && p\[2\] === 'start'/.test(P), 'UJ-GAP-05 · مسار pay/start للعميل موجود في الكود');
const s = D.getSettings() || {};
const on = s.client_pay_enabled === true || s.client_pay_enabled === 1 || String(s.client_pay_enabled || '').toLowerCase() === 'true';
ok(on, 'UJ-GAP-05 · الدفع الأونلاين مفعّل على النظام (client_pay_enabled)', { client_pay_enabled: s.client_pay_enabled });
ok(!/if \(!clientPayEnabled\(\)\) throw bad\('الدفع أونلاين غير مفعّل على النظام بعد\.'\)/.test(P) || on, 'UJ-GAP-05 · مسار الدفع مش مقفول برسالة «غير مفعّل بعد»');
done('UJ-GAP-05');
