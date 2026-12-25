'use strict';
// test/uj-495-paygate.test.js — بند ٤٩٥: بوابة «مفيش تحميل بضاعة قبل تحصيل مستحق الوصول».
//   المطلوب: paygate.js موصول فعلًا في server.js (guard عند مرحلة «تم التحميل» + route للحالة)،
//   والوضع من الإعداد load_pay_gate_mode، والاستثناء بمسؤول مالي + سبب مكتوب فقط.
//   node test/uj-495-paygate.test.js
require('./_harness').prepare('paygate495');
const fs = require('node:fs'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
const D = require('../db');
const PG = require('../paygate');
let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (c) console.log('✓ ' + l); else { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };

// --- ٠) LOAD-PAY-GATE-SWITCH — التوقع اتحدّث ٢٣ ديسمبر ٢٠٢٦ بقرار محمد 224344404:
// الافتراضي بقى **block** بأمر-٢٦٨ (محمد، ٢٣ ديسمبر ٢٠٢٦) — كان warn بقرار 224344404 واتلغى. المفتاح لسه
// موجود في الشاشة ويتحول لـblock/off بقرار صريح. (كان 'block' بقرار main ٢٢ ديسمبر — اتلغى.)
const META = require('../meta');
const APPSRC = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
ok(!('load_pay_gate_mode' in META.DEFAULT_SETTINGS), '٠) مفيش مفتاح افتراضي في meta.js — الغياب = block (أمر-٢٦٨، بدل قرار 224344404)', META.DEFAULT_SETTINGS.load_pay_gate_mode);
ok(PG.mode() === 'block', '٠) على قاعدة نضيفة البوابة بتمنع (block) — أمر-٢٦٨', PG.mode());
ok(/function loadGateCard\(s\)/.test(APPSRC), '٠) كارت وضع بوابة التحميل في شاشة الإعدادات');
ok(/if \(isAdmin\) main\.appendChild\(loadGateCard\(s\)\)/.test(APPSRC), '٠) الكارت مركّب في الإعدادات للأدمن');
ok(/\{ load_pay_gate_mode: sel\.value \}/.test(APPSRC), '٠) الكارت بيحفظ load_pay_gate_mode من نفس مسار PUT settings');


// --- ١) موصول في السيرفر مش مجرد ملف موجود ---
const SRV = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
ok(/require\('\.\/paygate'\)\.guard\(existing\.code, u, input\)/.test(SRV), 'server.js بينده paygate.guard عند مرحلة «تم التحميل»');
ok(/if \(existing && to === 'تم التحميل'\) \{ require\('\.\/paygate'\)\.guard/.test(SRV), 'الحاجز على مرحلة التحميل نفسها');
ok(/require\('\.\/paygate'\)\.route\(/.test(SRV), 'server.js بيربط مسار بوابة الدفع (حالة/فحص)');

// --- ٢) سلوك البوابة على نقلة بسعر ومافيش تحصيل ---
const comp = {
  maps: { ops: new Map([['OP-T1', { code: 'OP-T1', client_price: 10000, c_cur: 'جنيه', status: 'جاري التنفيذ', offer: null }]]) },
  R: { operations: [{ code: 'OP-T1', offer: null, status: 'جاري التنفيذ', client_price: 10000, c_cur: 'جنيه' }] }
};
const setMode = (m) => { const st = D.getSettings() || {}; st.load_pay_gate_mode = m; D.setSetting('load_pay_gate_mode', m); };
const uPlain = { username: 'op-1', role: 'operations', name: 'مشغل' };

setMode('off');
const gOff = PG.guard('OP-T1', uPlain, {}, comp);
ok(gOff && gOff.ok === true, 'الوضع off: البوابة مش بتمنع', gOff);

setMode('warn');
const gWarn = PG.guard('OP-T1', uPlain, {}, comp);
ok(gWarn && gWarn.warn === true && gWarn.ok === false, 'الوضع warn: بيسجل تحذير ومش بيمنع', gWarn && { ok: gWarn.ok, warn: gWarn.warn, missing: gWarn.missing });

setMode('block');
let thrown = null;
try { PG.guard('OP-T1', uPlain, {}, comp); } catch (e) { thrown = e; }
ok(thrown && thrown.code === 'PAY_GATE', 'الوضع block: بيمنع التحميل ويرمي PAY_GATE', thrown && thrown.code);
ok(thrown && /مفيش تحميل قبل الدفع/.test(thrown.message), 'رسالة المنع بتقول السبب بالعربي');
ok(thrown && /ناقص/.test(thrown.message), 'الرسالة بتقول الناقص كام', thrown && thrown.message.slice(0, 80));

// --- ٣) مشغّل عادي مش بيمرقّي بسبب مكتوب (مفيش استثناء بلا مسؤول مالي) ---
let thrown2 = null;
try { PG.guard('OP-T1', uPlain, { pay_gate_override: 'سبب طويل كفاية للتجاوز' }, comp); } catch (e) { thrown2 = e; }
ok(thrown2 && thrown2.code === 'PAY_GATE', 'مشغّل عادي + سبب مكتوب = لسه ممنوع (الاستثناء لمسؤول مالي بس)');

// --- ٤) نقلة مش موجودة أو ملغاة مش بتوقف الشغل ---
const gNone = PG.guard('OP-NOPE', uPlain, {}, comp);
ok(gNone && gNone.ok === true && gNone.why === 'NO_OP', 'نقلة مش موجودة → مش بتوقف');
const comp2 = { maps: { ops: new Map([['OP-T2', { code: 'OP-T2', client_price: 10000, c_cur: 'جنيه', status: 'ملغاة' }]]) }, R: { operations: [] } };
const gCancel = PG.guard('OP-T2', uPlain, {}, comp2);
ok(gCancel && gCancel.ok === true && gCancel.why === 'CANCELED', 'نقلة ملغاة → مش بتوقف');

setMode('warn');
ok(PG.MODES.join(',') === 'warn,block,off', 'الأوضاع التلاتة معرّفة: warn/block/off');

console.log(fails ? '\nFAILED uj-495-paygate — ' + fails + '/' + checks : '\nOK uj-495-paygate — ' + checks + '/' + checks + ' فحص: بوابة الدفع قبل التحميل موصولة، والأوضاع والمنع والرسالة والاستثناء');
process.exit(fails ? 1 : 0);
