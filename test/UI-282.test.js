'use strict';
// test/UI-282.test.js — بند UI-282: زرار «اطلب نقلة» كان بيبعت tons=0 لو الخانة فاضية، ومن غير تأكيد.
// قبل: الاتنين (شاشة العقود في البوابة + شاشة عقود العميل) بيبعتوا { tons: +ti.value || 0 } على طول.
// بعد: دالة واحدة portalOrderAsk بتتحقق من الحمولة (أكبر من صفر، بتفهم الأرقام العربية) وبتأكد قبل الإنشاء.
const fs = require('node:fs');
const path = require('node:path');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x ? ' — ' + x : '')); } else { pass++; console.log('ok ' + l); } };
const done = () => { console.log((fail ? 'FAIL' : 'OK') + ' UI-282 — ' + pass + ' ناجح، ' + fail + ' فاشل'); process.exit(fail ? 1 : 0); };

const S = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
const arDigits = (s) => String(s).replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
const fmtNum = (n) => String(n);

(async () => {
  // 1) الشكل العام في الملف: مفيش إرسال tons من غير تحقق، والاتنين بيستخدموا الدالة
  ok(!/tons: \+ti\.value \|\| 0/.test(S), 'UI-282: مفيش إرسال tons من غير تحقق');
  ok((S.match(/await portalOrderAsk\(ti, c\)/g) || []).length === 2, 'UI-282: الاتنين بيستخدموا التحقق', String((S.match(/await portalOrderAsk\(ti, c\)/g) || []).length));
  ok((S.match(/portal\/contracts\/' \+ c\.id \+ '\/order/g) || []).length === 2, 'UI-282: عدد نداءات إنشاء الطلب', String((S.match(/portal\/contracts\/' \+ c\.id \+ '\/order/g) || []).length));

  // 2) الدالة الحقيقية من الملف، مش نسخة
  const i = S.indexOf('async function portalOrderAsk');
  ok(i > 0, 'UI-282: دالة portalOrderAsk موجودة');
  if (i <= 0) return done();
  const j = S.indexOf('\n}\n', i);
  const src = S.slice(i, j + 3);
  let asked = [], toastMsg = '';
  const make = (answer) => new Function('toast', 'arDigits', 'fmtNum', 'askConfirm', src + '\nreturn portalOrderAsk;')(
    (m) => { toastMsg = m; }, arDigits, fmtNum, async (m) => { asked.push(m); return answer; });
  const ask = make(true);
  const el = (v) => ({ value: v, focus() { } });
  const c = { id: 7 };

  asked = []; let r = await ask(el(''), c);
  ok(r === null && asked.length === 0, 'UI-282: خانة فاضية → مفيش إرسال ومفيش سؤال', String(r));
  ok(/الحمولة/.test(toastMsg), 'UI-282: رسالة واضحة للمستخدم', toastMsg);
  asked = []; r = await ask(el('0'), c);
  ok(r === null && asked.length === 0, 'UI-282: صفر → مرفوض', String(r));
  asked = []; r = await ask(el('  '), c);
  ok(r === null, 'UI-282: مسافات → مرفوض', String(r));
  asked = []; r = await ask(el('abc'), c);
  ok(r === null, 'UI-282: نص مش رقم → مرفوض', String(r));
  asked = []; r = await ask(el('12'), c);
  ok(r === 12 && asked.length === 1, 'UI-282: ١٢ طن → بيأكد ويرجع الرقم', String(r));
  ok(/12/.test(asked[0] || '') && /#7/.test(asked[0] || ''), 'UI-282: نص التأكيد فيه الحمولة ورقم العقد', asked[0]);
  asked = []; r = await ask(el('١٢'), c);
  ok(r === 12, 'UI-282: الأرقام العربية بتتحوّل', String(r));
  const decline = make(false);
  asked = []; r = await decline(el('12'), c);
  ok(r === null && asked.length === 1, 'UI-282: لو رجع في التأكيد → مفيش إنشاء', String(r));
  done();
})().catch(e => { console.log('x UI-282 خطأ: ' + e.message); process.exit(1); });
