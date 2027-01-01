'use strict';
// ============================================================================
// PAYGATE-DEAD-BRANCH-1228 — بند (٢) في قايمة عيوب الفلوس: «PAYGATE فرع ميت».
//   مصدر القرار: main ١٠:٠٩م ٢٨ ديسمبر (قايمة الـ١٢) + ١١:٥٠م (ابدأ بالآمنين بترتيب الأثر المالي).
//   العيب: في `checkMove` كان فيه فرع تاني لـ`NO_PRICE` بيرجّع **ok: true**، وهو **مش بيتنفّذ أبدًا**
//   لأن فوقه بسطرين نفس الفحص بيرجّع ok:false. فرع ميت + لو حد وصّله = بوابة عربون مفتوحة لنقلة بلا سعر.
//   الإصلاح: اتشال. الأساس بيتقرا من نفس الرقم اللي اتفحص فوق (سلوك اليوم زي ما هو بالحرف).
//   وكمان: `load_pay_gate_warn` كان `catch (e) {}` — تدقيق التحذير يضيع بصمت ⇒ بقى auditfail.
//   node test/paygate-dead-branch-1228.test.js
// ============================================================================
const fs = require('fs'), path = require('path');
const H = require('./_evharness').boot('pgdead');
const _ok0 = H.ok.bind(H);
const ok = (c, l, x) => _ok0(c, 'PAYGATE-DEAD-BRANCH: ' + l, x);
const D = H.D;
const PG = require('../paygate');
const AF = require('../auditfail');
const afTxt = () => { try { return fs.readFileSync(AF.file(), 'utf8'); } catch (e) { return ''; } };
const src = fs.readFileSync(path.join(__dirname, '..', 'paygate.js'), 'utf8');

// ── ١) نقلة بلا سعر: مقفولة (fail-closed) — الفرع الميت ماكانش بيرجّع كده ──────
const comp0 = { maps: { ops: new Map([['OP-NOPRICE', { code: 'OP-NOPRICE', client_price: 0, status: 'جاري التنفيذ', c_class: '' }]]) } };
const r0 = PG.checkMove('OP-NOPRICE', comp0);
ok(r0 && r0.ok === false, '١) نقلة بلا سعر = مقفولة مش مفتوحة', r0 && r0.ok);
ok(r0 && r0.why === 'NO_PRICE', '٢) السبب NO_PRICE', r0 && r0.why);

// ── ٢) الحارس على المصدر: مفيش فرع NO_PRICE بيرجّع ok:true ───────────────────
// بنشيل سطور التعليق قبل الفحص — التعليق بيسجّل الفرع القديم بنصّه عن قصد
const codeOnly = src.split('\n').filter((l) => !/^\s*\/\//.test(l)).join('\n');
ok(!/ok: true, why: 'NO_PRICE'/.test(codeOnly), '٣) مفيش فرع NO_PRICE بيرجّع ok:true في كود paygate.js', null);
ok(/PAYGATE-فرع-ميت/.test(src), '٤) الفرع الميت متشال بتعليق بيسجّل السبب (مش مسح صامت)', null);

// ── ٣) نقلة بسعر ومفيش تحصيل: مفتوحة في وضع warn + التدقيق بيروح auditfail ────
const comp1 = { maps: { ops: new Map([['OP-PRICE', { code: 'OP-PRICE', client_price: 50000, status: 'جاري التنفيذ', c_class: '', c_cur: 'جنيه' }]]) } };
const realGet = D.getSettings, realAudit = D.audit;
D.getSettings = function () { return { load_pay_gate_mode: 'warn' }; };
D.audit = function () { throw new Error('audit down (محقون)'); };
let g = null, gErr = null;
try { g = PG.guard('OP-PRICE', { username: 'u-pg', role: 'operations' }, {}, comp1); } catch (e) { gErr = e; }
D.audit = realAudit; D.getSettings = realGet;
ok(gErr === null, '٥) وضع warn مابيرميش', gErr && gErr.message);
ok(g && g.warn === true, '٦) وضع warn بيرجّع warn:true (تحذير مش منع)', g && g.warn);
ok(/load_pay_gate_warn/.test(afTxt()), '٧) فشل تدقيق التحذير اتحفظ في auditfail (كان catch فاضي)', afTxt().slice(-200));

H.done();
