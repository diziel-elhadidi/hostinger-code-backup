'use strict';
// ============================================================================
// test/uj-price-21-phone-reply.test.js — UJ-PRICE-21
//   تسجيل الرد الهاتفي اتشال من مسارات عروض أسعار الموردين:
//   «مكالمة» مش خيار في VIA (فبتختفي من قائمة الشاشة اللي بتبنيها من d.vias)،
//   والرد بالنيابة اللي من غير via بيتسجل «أخرى» مش «مكالمة».
//   node test/uj-price-21-phone-reply.test.js
//   إثبات الفشل على الكود القديم: QUOTES_JS=/path/to/old/quotes.js node test/uj-price-21-phone-reply.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');

const TARGET = process.env.QUOTES_JS || path.join(__dirname, '..', 'quotes.js');
const APP = process.env.APP_JS || path.join(__dirname, '..', 'public', 'app.js');
const src = fs.readFileSync(TARGET, 'utf8');
const app = fs.existsSync(APP) ? fs.readFileSync(APP, 'utf8') : '';

let fails = 0;
const ok = (cond, label, extra) => { if (!cond) { fails++; console.log('✗ ' + label + (extra ? ' — ' + extra : '')); } else console.log('✓ ' + label); };

const CALL = 'مكالمة';

// ١) قائمة VIA مفيش فيها «مكالمة»
{ const m = src.match(/const VIA = \[([^\]]*)\];/);
  ok(!!m, '١) سطر VIA موجود');
  ok(!!m && m[1].indexOf(CALL) < 0, '١) «مكالمة» مش خيار في VIA', m ? m[1] : '-');
  ok(!!m && m[1].indexOf('واتساب') >= 0, '١) «واتساب» لسه موجود'); }

// ٢) رد المورد بالنيابة من غير via = «أخرى» مش «مكالمة»
{ const line = (src.match(/if \(act === 'reply'\)[^\n]*/) || [''])[0];
  ok(!!line, '٢) سطر رد المورد موجود');
  ok(line.indexOf("'" + CALL + "'") < 0, '٢) الافتراضي مش «مكالمة»', line.slice(0, 160));
  ok(line.indexOf("'أخرى'") >= 0, '٢) الافتراضي بقى «أخرى»'); }

// ٣) مفيش أي سطر تنفيذي في quotes.js لسه بيكتب «مكالمة» (التعليقات مش بتنفّذ)
{ const live = src.split('\n').map((l, i) => [i + 1, l]).filter(([, l]) => { const k = l.indexOf(CALL); if (k < 0) return false; const c = l.indexOf('//'); return c < 0 || k < c; });
  ok(live.length === 0, '٣) مفيش سطر تنفيذي بيسجل «مكالمة»', live.map(([n, l]) => n + ': ' + l.trim().slice(0, 70)).join(' | ')); }

// ٤) شاشة الرد بتبني خيارات via من السيرفر (d.vias) — مش خيار ثابت في الواجهة
{ if (!app) { console.log('… مفيش app.js — اتخطى ٤'); }
  else {
    const dialog = (app.match(/async function quoteReplyDialog[\s\S]{0,2500}/) || [''])[0];
    ok(dialog.length > 0, '٤) quoteReplyDialog موجود في app.js');
    ok(dialog.indexOf(CALL) < 0, '٤) الشاشة مفيهاش خيار «مكالمة» ثابت', 'quoteReplyDialog');
    ok(/via/.test(dialog), '٤) الشاشة لسه بتبعت via');
  } }

console.log(fails ? ('\nFAILED: ' + fails) : '\nALL PASS');
process.exit(fails ? 1 : 0);
