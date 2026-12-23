'use strict';
// test/credit-blockreason-mode.test.js — 2026-12-23 (قرار main): blockReason تتنادى، والوضع بيقرر
// block = تمنع · warn = تسجل وتعدّي · off = مفيش فحص. الافتراضي warn ⇒ مفيش حجب ائتمان (قرار محمد).
const fs=require('node:fs'), path=require('node:path');
let pass=0, fail=0;
const ok=(c,l,x)=>{ if(!c){fail++;console.log('✗ '+l+(x!==undefined?' — '+JSON.stringify(x):''));} else {pass++;console.log('✓ '+l);} };
const SRV=fs.readFileSync(path.join(__dirname,'..','server.js'),'utf8');
const COL=fs.readFileSync(path.join(__dirname,'..','collect.js'),'utf8');

ok(/require\('\.\/collect'\)\.blockReason\(full\.client\)/.test(SRV), 'server.js بينادي collect.blockReason على مسار إنشاء العرض');
ok(/service_stop_mode/.test(SRV) && /_cmode/.test(SRV), 'والوضع بيتقرا من collect.cfg().service_stop_mode');
ok(/_cmode === 'block' && !\(_boss && _why\.length >= 5\)\) throw bad/.test(SRV), 'المنع بيحصل في وضع block بس (مع استثناء المدير بسبب)');
ok(/credit_warn/.test(SRV), 'وفي وضع warn بيسجل credit_warn بدل ما يمنع');
ok(/credit_override/.test(SRV), 'واستثناء المدير لسه بيتسجل credit_override');
ok(/const MODES = \['warn', 'block', 'off'\]/.test(COL), 'الأوضاع التلاتة معرّفة في collect.js');
ok(/if \(c\.service_stop_mode === 'off'\) return \{ blocked: false/.test(COL), 'وضع off بيرجّع blocked:false');
ok(/module\.exports = \{ setDb, supplierPayDecision, cfg, blockReason/.test(COL), 'blockReason لسه مصدّرة (مش كود ميت)');
console.log('\nCREDIT-BLOCKREASON-MODE: '+pass+' passed, '+fail+' failed');
process.exit(fail?1:0);
