'use strict';
// UJ-DEP-26 — بوابة الديبوزيت قبل التحرك: مفيش «تحرك للتحميل» قبل تحصيل العربون.
// قبل البند: مرحلة ٥ كانت بتتسجل عادي، والكود بينادي paygate.checkMove اللي مكانش موجود —
// الخطأ كان بيتغطى في try/catch فالديبوزيت مكانش بيتحقق خالص.
const H = require('./_ujops');
const { D } = H.boot('dep26');
const PG = require('../paygate');
const t = H.harness();

const setS = (k, v) => (D.setSetting ? D.setSetting(k, v) : D.db.prepare('INSERT INTO settings(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v').run(k, JSON.stringify(v)));
const s = H.seed(D);
D.db.prepare('UPDATE operations SET c_rate=100, c_cur=? WHERE code=?').run('جنيه', s.op);

const comp = { maps: { ops: new Map([[s.op, { code: s.op, offer: s.offer, client_price: 10000, c_cur: 'جنيه', status: 'جاري التنفيذ' }]]) } };

console.log('== الدالة موجودة وبتحسب نصيب العربون وحده ==');
t.ok('paygate.checkMove موجودة (كانت ناقصة والخطأ بيتغطى)', typeof PG.checkMove === 'function');
t.ok('paygate.guardMove موجودة', typeof PG.guardMove === 'function');
const r0 = PG.checkMove(s.op, comp);
// ١ يناير ٢٠٢٧ (قرار main): المتوقع بيتشتق من الدالة نفسها — مش رقم مكتوب بإيد.
//   قبل كده كان 1000 (١٠٪ × 10000 الخام)، فاتكسر لما الأساس بقى مستحق العميل (فيه الإداري).
const due0 = PG.clientTotalDue(comp.maps.ops.get(s.op));
const want0 = Math.round(due0 * (r0.deposit_pct / 100) * 100) / 100;
t.ok('المطلوب = نسبة العربون × مستحق العميل (' + r0.deposit_pct + '% × ' + due0 + ' = ' + want0 + ')', r0.required === want0, JSON.stringify(r0));
t.ok('المتحصل صفر في الأول والناقص = المطلوب', r0.collected === 0 && r0.missing === want0);
t.ok('البوابة مقفولة قبل التحصيل', r0.ok === false);

console.log('== التحصيل المعتمد بيفتح البوابة ==');
H.code(D.insert('ledger', { date: '2026-12-20', type: 'تحصيل من عميل', operation: s.op, net: want0, currency: 'جنيه', review: 'معتمد' }, 'test'));
const r1 = PG.checkMove(s.op, comp);
t.ok('بعد تحصيل المطلوب كامل (' + want0 + '): البوابة مفتوحة', r1.ok === true, JSON.stringify(r1));
t.ok('الناقص بقى صفر', r1.missing === 0);

console.log('== وضع المنع ==');
// 2026-12-22: بوابة التحرك ليها إعدادها الخاص move_pay_gate_mode. التيست ده كان بيديرها بـload_pay_gate_mode
// لأن النسخة اللي كانت شغالة (المكررة) كانت بتقرا وضع بوابة التحميل — وده كان العيب نفسه.
setS('move_pay_gate_mode', 'block');
const s2 = H.seed(D);
const comp2 = { maps: { ops: new Map([[s2.op, { code: s2.op, offer: s2.offer, client_price: 5000, c_cur: 'جنيه', status: 'جاري التنفيذ' }]]) } };
let threw = null;
try { PG.guardMove(s2.op, { username: 'ops1', role: 'operations' }, {}, comp2); } catch (e) { threw = e; }
// ٢٨ ديسمبر ٢٠٢٦: بوابة التحرك بترمي **٤٠٩** (paygate.js:278 `e.status = 409; e.code = 'MOVE_PAY_GATE'`)
// — التيست كان متوقع ٤٠٠. الاتنين رفض، والفرق كود الحالة بس؛ التوقع اتصحح على الكود الفعلي.
t.ok('وضع block: تسجيل التحرك بيرمي ٤٠٩ MOVE_PAY_GATE', !!threw && threw.status === 409 && threw.code === 'MOVE_PAY_GATE', threw && threw.message);
t.ok('الرسالة فيها المطلوب والمتحصل والناقص', /ديبوزيت الحجز/.test(threw.message) && /ناقص/.test(threw.message));
let noGrant = null;
try { PG.guardMove(s2.op, { username: 'admin1', role: 'admin' }, { move_override: 'تحصيل نقدي في المكتب' }, comp2); } catch (e) { noGrant = e; }
t.ok('أدمن من غير منحة صلاحية = مرفوض (أمر-٢٧٧: مفيش استثناء تلقائي لأي دور)', !!noGrant && noGrant.code === 'MOVE_PAY_GATE');
// تجهيزة: صف منحة صريح زي اللي المالك بيديه بالاسم (أمر-٢٧٧)
D.db.prepare("INSERT INTO caps (subject, cap, granted_by, granted_at, note) VALUES (?,?,?,?,?)")
  .run('admin1', 'money:gate_override', 'owner1', new Date().toISOString(), 'اختبار بوابة أمر-٢٧٧');
const ov = PG.guardMove(s2.op, { username: 'admin1', role: 'admin' }, { move_override: 'تحصيل نقدي في المكتب' }, comp2);
t.ok('بعد المنحة + سبب مكتوب = استثناء متسجل', ov.override === true);

console.log('== وضع التحذير (الافتراضي) ==');
setS('move_pay_gate_mode', 'warn');
const s3 = H.seed(D);
const comp3 = { maps: { ops: new Map([[s3.op, { code: s3.op, offer: s3.offer, client_price: 5000, c_cur: 'جنيه', status: 'جاري التنفيذ' }]]) } };
const w = PG.guardMove(s3.op, { username: 'ops1', role: 'operations' }, {}, comp3);
t.ok('وضع warn: بيسجل تحذير ومش بيمنع', w.warn === true && w.ok === false);
t.ok('التحذير اتكتب في سجل التدقيق', !!D.db.prepare("SELECT 1 FROM audit WHERE action='move_pay_gate_warn' AND code=?").get(s3.op));

console.log('== الوضع off ==');
setS('move_pay_gate_mode', 'off');
t.ok('وضع off: مفيش فحص', PG.checkMove(s3.op, comp3).why === 'OFF');

console.log('== الربط بمرحلة «تحرك للتحميل» ==');
const stg = H.read('stages.js');
// 2026-12-22 (UJ-DEP-27): النداء بقى جوه بلوك مع moveGate على المسارين — الفحص بقى على الوجود والعدد مش على شكل السطر
t.ok('stages.js بينادي guardMove على مرحلة ٥', (stg.match(/guardMove\(o\.code, u, b\)/g) || []).length >= 2 && /NUM\.MOVE_LOAD\)[^\n]*guardMove\(o\.code, u, b\)/.test(stg));
// UJ-DEP-27: التجميع اتنقل لـ moveReadyOf() عشان الشاشة والسيرفر يقروا من نفس المكان
// ١ يناير ٢٠٢٧ (قرار main): مفيش نافذة حروف ثابتة — بنقرا جسم الدالة نفسها لحد الدالة اللي بعدها.
//   النافذة القديمة (٩٠٠ حرف) اتكسرت لما الكومنتات كبرت، والتيست بقى بيقيس طول الكومنت مش الكود.
const _mvStart = stg.indexOf('function moveReadyOf(');
const _mvEnd = stg.indexOf('\nfunction ', _mvStart + 10);
const _mvBody = _mvStart < 0 ? '' : stg.slice(_mvStart, _mvEnd > 0 ? _mvEnd : stg.length);
t.ok('move-ready بيرجّع شرط الديبوزيت من paygate.checkMove', _mvBody.includes("paygate').checkMove(") && /moveReadyOf\(code, o\)/.test(stg));
t.ok('movegate بيعرض شرط الديبوزيت ضمن شروط التحرك', /add\('deposit', 'الديبوزيت متحصل'/.test(H.read('movegate.js')));

t.done();
