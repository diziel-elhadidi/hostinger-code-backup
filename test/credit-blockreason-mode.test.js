'use strict';
// test/credit-blockreason-mode.test.js — 2026-12-23 (قرار main): blockReason تتنادى، والوضع بيقرر
// block = تمنع · warn = تسجل وتعدّي · off = مفيش فحص. الافتراضي off ⇒ مفيش حجب ائتمان (قرار محمد).
// 2026-12-25: برود نزّل نفس السلوك بتسمياته (creditMode + _cgMode + credit_gate_error) — الفحص بقى على
// العقد الفعلي: الدالة بتتنادى، الوضع من collect.creditMode، والمنع في وضع block بس، والاستثناء مسجّل.
const fs=require('node:fs'), path=require('node:path');
let pass=0, fail=0;
const ok=(c,l,x)=>{ if(!c){fail++;console.log('✗ '+l+(x!==undefined?' — '+JSON.stringify(x):''));} else {pass++;console.log('✓ '+l);} };
const SRV=fs.readFileSync(path.join(__dirname,'..','server.js'),'utf8');
const COL=fs.readFileSync(path.join(__dirname,'..','collect.js'),'utf8');

ok(/require\('\.\/collect'\)\.blockReason\(full\.client/.test(SRV), 'server.js بينادي collect.blockReason على مسار إنشاء العرض');
ok(/require\('\.\/collect'\)\.creditMode\(\)/.test(SRV) && /_cgMode/.test(SRV), 'والوضع بيتقرا من collect.creditMode (service_stop_mode/credit_gate_mode)');
ok(/_cb\.blocked && _cgMode === 'block'/.test(SRV), 'المنع بيحصل في وضع block بس (مع استثناء المدير بسبب)');
ok(/credit_warn/.test(SRV), 'وفي وضع warn بيسجل credit_warn بدل ما يمنع');
ok(/credit_override/.test(SRV), 'واستثناء المدير لسه بيتسجل credit_override');
ok(/credit_gate_error/.test(SRV), 'ولما الفحص يقع بيتسجل credit_gate_error (مش بلع صامت)');
ok(/const MODES = \['warn', 'block', 'off'\]/.test(COL), 'الأوضاع التلاتة معرّفة في collect.js');
// ٢٥ ديسمبر ٢٠٢٦ (أمر main): blockReason رجعت عقدها في برود = بوابة الائتمان (creditCheck)،
// وفحص «إيقاف الخدمة» مكانه guard() — بنقيس الاتنين في مكانهم.
ok(/function blockReason\(clientCode, order, opts\)[\s\S]{0,160}creditCheck\(clientCode, order, opts\)/.test(COL), 'blockReason عقدها بوابة الائتمان (creditCheck) زي برود');
ok(/if \(c\.service_stop_mode === 'off'\) return \{ ok: true, why: 'OFF' \}/.test(COL), 'وضع off في guard بيرجّع مسموح صريح');
// ٢٥ ديسمبر ٢٠٢٦: الفحص كان بيثبّت ترتيب أول تلات أسماء في module.exports، فأي تصدير جديد
// قبلهم (guardOrThrow) بيكسره من غير أي عيب. المطلوب «blockReason مصدّرة» — الترتيب مش عقد.
ok(/module\.exports = \{[\s\S]{0,400}\bblockReason\b/.test(COL), 'blockReason لسه مصدّرة (مش كود ميت)');
console.log('\nCREDIT-BLOCKREASON-MODE: '+pass+' passed, '+fail+' failed');
process.exit(fail?1:0);
