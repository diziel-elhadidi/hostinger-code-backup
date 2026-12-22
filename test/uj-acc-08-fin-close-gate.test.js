'use strict';
// ============================================================================
// test/uj-acc-08-fin-close-gate.test.js — UJ-ACC-08 (الإقفال المالي)
//   الخطة قالت إن server.js بيستثني دور operations من منع القفل المالي.
//   الاختبار ده بيثبّت العقد اللي لازم يكون موجود:
//     ١) بوابة القفل المالي بترفض أي دور مش في FIN_CLOSE_ROLES
//     ٢) operations مش في FIN_CLOSE_ROLES (الحسابات/الإدارة بس)
//     ٣) شروط القفل (إثبات تسليم + البنود الناقصة) موجودة قبل الحالة
//     ٤) المسار الوحيد التاني اللي بيحط «مقفلة مالياً» (weighmatch autoLock) بيشترط
//        التسليم + إثبات التسليم + مفيش بنود معلّقة
//   node test/uj-acc-08-fin-close-gate.test.js
//   على كوميت قديم: SERVER_JS=/path/server.js WEIGHMATCH_JS=/path/weighmatch.js node ...
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');

const SERVER = process.env.SERVER_JS || path.join(__dirname, '..', 'server.js');
const WEIGH = process.env.WEIGHMATCH_JS || path.join(__dirname, '..', 'weighmatch.js');
const src = fs.readFileSync(SERVER, 'utf8');
const wm = fs.readFileSync(WEIGH, 'utf8');

let fails = 0;
const ok = (cond, label, extra) => { if (!cond) { fails++; console.log('✗ ' + label + (extra ? ' — ' + extra : '')); } else console.log('✓ ' + label); };

// ١) البوابة موجودة على حالة القفل المالي
{ const gate = /if \(to === 'مقفلة مالياً' && !FIN_CLOSE_ROLES\.includes\(r\)\) throw forbid\(/.test(src);
  ok(gate, '١) بوابة: «مقفلة مالياً» بترفض أي دور مش في FIN_CLOSE_ROLES'); }

// ٢) قائمة الأدوار المسموحة — الحسابات والإدارة بس
{ const m = src.match(/const FIN_CLOSE_ROLES = \[([^\]]*)\]/);
  ok(!!m, '٢) FIN_CLOSE_ROLES معرّفة');
  const list = m ? m[1].split(',').map((x) => x.trim().replace(/^'|'$/g, '')).filter(Boolean) : [];
  ok(list.indexOf('accountant') >= 0, '٢) accountant مسموح', list.join('|'));
  ok(list.indexOf('admin') >= 0 && list.indexOf('executive') >= 0, '٢) admin/executive مسموحين', list.join('|'));
  ok(list.indexOf('operations') < 0, '٢) operations ممنوع من القفل المالي', list.join('|'));
  ok(list.indexOf('sales') < 0 && list.indexOf('driver') < 0 && list.indexOf('agent') < 0, '٢) sales/driver/agent ممنوعين', list.join('|')); }

// ٣) شروط القفل قبل الحالة
{ ok(/POD\.guardClose\(ex, bad\)/.test(src), '٣) حارس إثبات التسليم (POD.guardClose) متنادى عند القفل');
  ok(/const miss = finCloseMissing\(ex, full\);/.test(src), '٣) قائمة البنود الناقصة (finCloseMissing) بتتحسب');
  ok(/fin_close_override/.test(src), '٣) التجاوز بقرار مكتوب ومسجل (fin_close_override)'); }

// ٤) المسار التاني اللي بيكتب «مقفلة مالياً» — القفل التلقائي للميزان
{ const i = wm.indexOf("status: 'مقفلة مالياً'");
  ok(i > 0, '٤) القفل التلقائي (weighmatch) بيكتب الحالة');
  const win = i > 0 ? wm.slice(Math.max(0, i - 1600), i) : '';
  ok(/if \(o\.status !== 'تم التسليم'\) continue;/.test(win), '٤) القفل التلقائي بعد التسليم بس');
  ok(/(const|let) other = \[\]/.test(win) && /if \(other\.length\) continue;/.test(win), '٤) القفل التلقائي بيوقف لو فيه بنود معلّقة');
  ok(/attachments WHERE entity='operations'/.test(win) && /if \(!_podN\) continue;/.test(win), '٤) القفل التلقائي بيرفض من غير إثبات تسليم'); }

console.log(fails ? ('\nFAILED: ' + fails) : '\nALL PASS');
process.exit(fails ? 1 : 0);
