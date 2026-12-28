'use strict';
// UJ-PAY-05-1 — طرق تحويل العميل المسجلة على طرفه (client_pay_methods).
const { D, ok, done } = require('./_g3bdb');
const PF = require('../payfields');
const p = 'CD-G3BPAY1';
D.db.prepare("INSERT INTO parties(code,name,type,phone,approval,status,created_at) VALUES(?,?,?,?,?,?,?)").run(p, 'عميل تحويل', 'عميل مباشر', '01000000542', 'معتمد', 'نشط', D.now());
D.db.prepare("INSERT INTO client_pay_methods(party_code,kind,label,details,is_default,created_at) VALUES(?,?,?,?,?,?)").run(p, 'bank', 'تحويل بنكي', 'CIB 1000', 1, D.now());
const fn = PF.clientMethods || PF.listPayMethods || PF.payMethods;
ok(typeof fn === 'function', 'payfields.js فيه دالة بتقرا طرق دفع العميل', Object.keys(PF));
const rows = typeof fn === 'function' ? fn(p) : [];
ok(Array.isArray(rows) && rows.length >= 1, 'طرق تحويل العميل بترجع من قاعدة البيانات', rows);
ok(rows[0] && /تحويل بنكي|bank/i.test(String(rows[0].label || rows[0].kind)), 'الطريقة المسجلة ظاهرة باسمها', rows[0]);
ok(rows[0] && Number(rows[0].is_default) === 1, 'الطريقة الافتراضية معلّمة', rows[0] && rows[0].is_default);
done('uj-pay-05-1');
