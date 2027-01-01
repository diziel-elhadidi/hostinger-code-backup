'use strict';
// اختبار بوابة صرف المورد (payoutgate.js) — UJ-PAY-03-3
//   node test/payoutgate.test.js
const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else console.log('✓ ' + l); };
const eq = (g, w, l) => ok(Math.abs((+g) - (+w)) <= 0.011, l, `متوقع ${w} · طلع ${g}`);
const same = (g, w, l) => ok(String(g) === String(w), l, `متوقع ${w} · طلع ${g}`);

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'payoutgate-'));
const db = new DatabaseSync(path.join(dir, 'app.db'));
db.exec(`
CREATE TABLE operations (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT, offer TEXT, status TEXT, sinv REAL, s_payable REAL, supplier_price REAL, s_cur TEXT, c_amt REAL, client_price REAL, c_cur TEXT, is_test INTEGER DEFAULT 0);
CREATE TABLE ledger (id INTEGER PRIMARY KEY AUTOINCREMENT, operation TEXT, offer TEXT, type TEXT, net REAL, currency TEXT, void TEXT, review TEXT);
`);
const io = db.prepare('INSERT INTO operations(code,offer,status,sinv,s_payable,s_cur,c_amt,client_price,c_cur,is_test) VALUES(?,?,?,?,?,?,?,?,?,0)');
io.run('OP-1', 'OF-1', 'تم التسليم', 5000, 5000, 'جنيه', 10000, 10000, 'جنيه');
io.run('OP-2', 'OF-2', 'ملغاة', 3000, 3000, 'جنيه', 4000, 4000, 'جنيه');
io.run('OP-3', 'OF-3', 'تم التسليم', 0, 0, 'جنيه', 2000, 2000, 'جنيه');
const led = db.prepare('INSERT INTO ledger(operation,offer,type,net,currency,void,review) VALUES(?,?,?,?,?,?,?)');
led.run('OP-1', 'OF-1', 'تحصيل من عميل', 2000, 'جنيه', '', 'معتمد');

const settings = { payout_gate_mode: 'block' };
const inj = { db, getSettings: () => settings, setSetting: (k, v) => { settings[k] = v; }, noTest: () => '' };
const P = require('../payoutgate').setDb(inj);

same(P.mode(), 'block', 'الوضع الافتراضي منع');
const c1 = P.collectedFor('OP-1');
eq(c1.collected, 2000, 'المحصّل المعتمد على النقلة');
const k1 = P.check('OP-1');
eq(k1.payout, 5000, 'المطلوب صرفه');
eq(k1.missing, 3000, 'الناقص من التحصيل');
ok(k1.ok === false, 'مش مغطّى = مش مسموح');

const e1 = P.enforce('OP-1', { username: 'acc', role: 'accountant' }, {});
ok(e1.ok === false && /صرف المورد ممنوع/.test(e1.message), 'المنع بيرجّع رسالة بالعربي فيها الأرقام', e1.message && e1.message.slice(0, 60));
ok(/3,000/.test(e1.message) && /5,000/.test(e1.message), 'الرسالة فيها الناقص والمصروف');

led.run('OP-1', 'OF-1', 'تحصيل من عميل', 3000, 'جنيه', '', 'معتمد');
const k2 = P.check('OP-1');
eq(k2.collected, 5000, 'بعد تحصيل الباقي');
ok(k2.ok === true, 'التغطية الكاملة = مسموح');

ok(P.check('OP-2').why === 'CANCELED', 'نقلة ملغاة مش بتتحاسب');
ok(P.check('OP-3').why === 'NO_AMOUNT', 'نقلة بلا مستحق مش بتتحاسب');

settings.payout_gate_mode = 'warn';
led.run('OP-1', 'OF-1', 'تحصيل من عميل', -5000, 'جنيه', '', 'معتمد');   // رجّعنا المتحصل لـ ٠ عمليًا
const e2 = P.enforce('OP-1', { username: 'acc', role: 'accountant' }, {});
ok(e2.ok === true && e2.warn === true, 'وضع warn: بيعدي ويسجل');

settings.payout_gate_mode = 'off';
ok(P.enforce('OP-1', { username: 'x', role: 'operations' }, {}).why === 'OFF', 'وضع off: مفيش فحص');

settings.payout_gate_mode = 'block';
const e3 = P.enforce('OP-1', { username: 'ops1', role: 'operations' }, { payout_override: 'شغل متعاقد عليه' });
ok(e3.ok === false, 'سبب مكتوب من غير دور مالي مايفكش المنع');

// ٢٦ ديسمبر ٢٠٢٦ (قرار محمد ٢:٠٨ص): حفظ الوضع بقى تحت paygateauth.canChange — القايمة الافتراضية [٣، ١٥٩].
const sv = P.saveMode({ mode: 'warn' }, { id: 3, username: 'admin' });
same(sv.mode, 'warn', 'حفظ وضع البوابة');
same(P.mode(), 'warn', 'القراءة من الإعدادات');
let err = null; try { P.saveMode({ mode: 'x' }, { id: 3 }); } catch (e) { err = e.message; }
ok(err && /block/.test(err), 'وضع غير معروف مرفوض');
let err403 = null; try { P.saveMode({ mode: 'off' }, { id: 77, role: 'admin', username: 'adm77' }); } catch (e) { err403 = e; }
ok(err403 && err403.status === 403, 'admin مش في القايمة ⇒ ٤٠٣ (paygateauth.canChange)');
ok(String(settings.payout_gate_mode) === 'warn', 'ومفيش حفظ للوضع بعد الرفض');

try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) { }
console.log(fails ? `\nFAIL ${fails}` : '\nOK payoutgate all checks');
process.exit(fails ? 1 : 0);
