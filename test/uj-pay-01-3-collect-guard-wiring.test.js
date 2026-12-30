'use strict';
// ============================================================================
// test/uj-pay-01-3-collect-guard-wiring.test.js — UJ-PAY-01-3
//   إعداد «إيقاف الخدمة عند التأخر» (collect.js) كان مكتوب ومش متنادي من أي مسار،
//   فعميل متأخر بيفتح عليه شغل عادي. المطلوب: الحارس بيتنادى في مسار فتح عملية جديدة
//   بكود العميل والدور، فـ block يرمي 400 بالسبب و warn يسجل.
//   منطق الحارس نفسه متغطي في test/collect.test.js — هنا بنثبت الربط.
//   node test/uj-pay-01-3-collect-guard-wiring.test.js
//   إثبات الفشل على الكود القديم: SERVER_JS=/path/to/old/server.js node test/uj-pay-01-3-collect-guard-wiring.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');

const TARGET = process.env.SERVER_JS || path.join(__dirname, '..', 'server.js');
const src = fs.readFileSync(TARGET, 'utf8');

let fails = 0;
const ok = (cond, label, extra) => { if (!cond) { fails++; console.log('✗ ' + label + (extra ? ' — ' + extra : '')); } else console.log('✓ ' + label); };

// ١) collect.js لسه فيه guard (المنطق موجود ومتغطي في test/collect.test.js)
{ const c = fs.readFileSync(path.join(__dirname, '..', 'collect.js'), 'utf8');
  ok(/function guard\(partyCode, u, input[,)]/.test(c), '١) collect.guard موجود');
  ok(/SERVICE_STOP/.test(c), '١) الحارس بيرمي سبب مقروء (SERVICE_STOP)'); }

// ٢) الربط: الحارس بيتنادى في نفس بلوك فتح العملية الجديدة اللي فيه فحص اعتماد العميل
{ const i = src.indexOf('const cl = comp.maps.par.get(of_.client);');
  ok(i > 0, '٢) بلوك فتح العملية الجديدة موجود في server.js');
  const win = i > 0 ? src.slice(Math.max(0, i - 900), i + 200) : '';
  // ٢٥ ديسمبر: الراوت بينادي الغلاف guardOrThrow (بيحوّل الرفض لخطأ 400/409) — التيست كان بيثبّت الاسم القديم
  ok(/EXT_COLLECT\.(guard|guardOrThrow)\(/.test(win), '٢) حارس التحصيل بيتنادى في مسار فتح العملية', win ? win.slice(-160).replace(/\n/g, ' ⏎ ') : '-');
  ok(/if \(!existing && of_ && EXT_COLLECT/.test(win), '٢) النداء للنقلة الجديدة بس (مش كل تعديل)');
  ok(/EXT_COLLECT\.(guard|guardOrThrow)\(String\(of_\.client \|\| ''\), u, input\)/.test(win), '٢) بيمرّر كود العميل والدور وبيانات الطلب'); }

// ٣) الحارس متحمّل في server.js
{ ok(/EXT_COLLECT = optReq\('\.\/collect\.js'\)/.test(src), '٣) collect.js متحمّل في server.js'); }

console.log(fails ? ('\nFAILED: ' + fails) : '\nALL PASS');
process.exit(fails ? 1 : 0);
