'use strict';
// ============================================================================
// PAYGATE-CLASS — قرار محمد ٢٠٢٦-١٢-٢٣ (بند «مفيش تحميل قبل التحصيل»)
//   العميل الفرد   ⇒ block (مفيش تحميل قبل التحصيل)
//   الشركة/المصنع  ⇒ warn  (تسجيل وتدقيق، والاتفاق هو اللي يحدد)
//   فئة فاضية/غير معروفة ⇒ سلوك الوضع العام + تسجيل load_pay_gate_class_unknown
//   الفئة من operations.c_class (لقطة tax_class وقت إنشاء النقلة) — نفس الحقل
//   اللي بوابة التحرك (checkMove) بتستخدمه.
// وحدة معزولة: التبعيات كلها مستبدلة — مفيش قاعدة ومفيش سيرفر ومفيش كتابة.
//   node test/paygate-class-1223.test.js
// ============================================================================
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + x : '')); } else { pass++; console.log('✓ ' + l); } };

const audits = [];
const settings = { load_pay_gate_mode: 'warn' };
let paidRows = [];
function stub(mod, exp) { const p = require.resolve(path.join(ROOT, mod)); require.cache[p] = { id: p, filename: p, loaded: true, exports: exp }; }
stub('db', {
  getSettings: () => settings,
  db: { prepare: () => ({ all: () => paidRows, get: () => ({ n: 0 }) }) },
  audit: (who, action, entity, code, detail) => audits.push({ who, action, entity, code, detail }),
  now: () => new Date().toISOString(), DATA_DIR: '/tmp',
});
stub('compute', { curOf: () => 'EGP', computeAll: () => { throw new Error('computeAll مش مستخدم في التيست'); } });
stub('paysched', { pcts: () => [10, 40] });
stub('scope', { moneyBoss: () => false });
stub('setaudit', { noteSet: () => {}, noteFallback: () => {} });
stub('gatefail', { throwGate: (m, e) => { throw e; } });

const PG = require(path.join(ROOT, 'paygate'));
const U = { id: 9, username: 'ops9', name: 'مشغّل', role: 'operations' };
const comp = (cls) => ({ maps: { ops: new Map([['OP-1', { code: 'OP-1', client: 'C1', offer: 'ORD-1', status: 'تم التحميل', client_price: 10000, c_cur: 'EGP', c_class: cls }]]) }, R: { operations: [] } });
const last = () => audits[audits.length - 1] || {};

// ١) فرد + ناقص تحصيل ⇒ منع
paidRows = [];
let threw = null;
try { PG.guard('OP-1', U, {}, comp('فرد')); } catch (e) { threw = e; }
ok(threw && threw.status === 400 && threw.code === 'PAY_GATE', '١) فرد ناقص: اترفض بـ400 PAY_GATE', threw ? threw.message.slice(0, 90) : 'عدّى!');
ok(threw && /فئة العميل: فرد/.test(threw.message), '٢) رسالة الرفض بتقول فئة العميل', threw ? threw.message.slice(0, 60) : '');

// ٣) شركة + ناقص ⇒ warn + تسجيل (مش منع)
audits.length = 0;
let r3 = null;
try { r3 = PG.guard('OP-1', U, {}, comp('شركة')); } catch (e) { r3 = e; }
ok(r3 && r3.warn === true && r3.ok === false, '٣) شركة ناقصة: عدّت بـwarn', JSON.stringify(r3 && r3.mode));
ok(last().action === 'load_pay_gate_warn', '٤) شركة: اتسجل load_pay_gate_warn', last().action);

// ٥) مصنع ⇒ warn كمان
audits.length = 0;
let r5 = null;
try { r5 = PG.guard('OP-1', U, {}, comp('مصنع')); } catch (e) { r5 = e; }
ok(r5 && r5.warn === true, '٥) مصنع ناقص: عدّى بـwarn');

// ٦) فرد + متحصّل كامل ⇒ يعدي
paidRows = [{ operation: 'OP-1', offer: 'ORD-1', net: 5000, currency: 'EGP' }];
let r6 = null;
try { r6 = PG.guard('OP-1', U, {}, comp('فرد')); } catch (e) { r6 = e; }
ok(r6 && r6.ok === true && !(r6 instanceof Error), '٦) فرد متحصّل بالكامل: عدّى', JSON.stringify(r6 && { ok: r6.ok, missing: r6.missing }));

paidRows = [];
// ٦ب) مقاول ومكتب ⇒ warn زي الشركات (قرار main ٢٣ ديسمبر: كيانات مش أفراد)
audits.length = 0;
let r6b = null;
try { r6b = PG.guard('OP-1', U, {}, comp('مقاول')); } catch (e) { r6b = e; }
ok(r6b && r6b.warn === true && r6b.class_known === true, '٦ب) مقاول: warn وفئة معروفة', JSON.stringify(r6b && { m: r6b.mode, k: r6b.class_known }));
let r6c = null;
try { r6c = PG.guard('OP-1', U, {}, comp('مكتب')); } catch (e) { r6c = e; }
ok(r6c && r6c.warn === true && r6c.class_known === true, '٦ج) مكتب: warn وفئة معروفة');

// ٧) فئة فاضية + ناقص ⇒ warn + تسجيل «فئة غير معروفة»
paidRows = []; audits.length = 0;
let r7 = null;
try { r7 = PG.guard('OP-1', U, {}, comp('')); } catch (e) { r7 = e; }
ok(r7 && r7.warn === true && r7.class_known === false, '٧) فئة فاضية: عدّت بـwarn وclass_known=false', JSON.stringify(r7 && { mode: r7.mode, known: r7.class_known }));
ok(audits.some((a) => a.action === 'load_pay_gate_class_unknown'), '٨) فئة فاضية: اتسجلت load_pay_gate_class_unknown', audits.map((a) => a.action).join(','));

// ٨ب) status() بيطلع عدّاد الفئة الفاضية
const st = PG.status();
ok('class_empty_ops' in st && 'class_unknown_7d' in st && 'class_empty_real' in st, '٨ب) status() فيه عدّاد الفئة الفاضية', JSON.stringify({ a: st.class_empty_ops, b: st.class_unknown_7d }));

// ٩) الوضع off ⇒ فرد ناقص يعدي (المفتاح العام لسه بيفصل)
settings.load_pay_gate_mode = 'off';
let r9 = null;
try { r9 = PG.guard('OP-1', U, {}, comp('فرد')); } catch (e) { r9 = e; }
ok(r9 && r9.ok === true && r9.mode === 'off', '٩) وضع off: فرد ناقص يعدي', JSON.stringify(r9 && r9.mode));
settings.load_pay_gate_mode = 'warn';

// ١٠) check() بيرجّع الفئة والوضع الفعلي
const c10 = PG.check('OP-1', comp('فرد'));
ok(c10.client_class === 'فرد' && c10.mode === 'block' && c10.class_known === true, '١٠) check(): فرد ⇒ mode=block وفئة ظاهرة', JSON.stringify({ m: c10.mode, c: c10.client_class }));
const c11 = PG.check('OP-1', comp('شركة'));
ok(c11.mode === 'warn' && c11.class_known === true, '١١) check(): شركة ⇒ mode=warn');

console.log((fail ? 'FAILED' : 'OK') + ' — ✓' + pass + ' ✗' + fail);
process.exit(fail ? 1 : 0);
