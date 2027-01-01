'use strict';
// بند ٥٦٦: جملة سقف عمولة الوساطة مش بتطبع — والباقي بالحرف زي ما هو.
const F = require('../archive/termsfilter');   // ٢ يناير ٢٠٢٧: الوحدة اتأرشفت — مفيش مسار طباعة بينادي عليها
const fs = require('fs');
const path = require('path');
let pass = 0, fail = 0;
const ok = (n, c, e) => { if (c) { pass++; console.log('PASS ' + n); } else { fail++; console.log('FAIL ' + n + (e ? ' :: ' + e : '')); } };

// نفس نص الإعداد اللي على برود بالحرف (٦ نقاط)
const WT = [
  'المسؤولية عن البضاعة',
  '',
  '١. ديزل وسيط شحن بين الشاحن والجهة المشغّلة وهي الناقل، وليست ناقلًا. النقل بتنفّذه الجهة المشغّلة المذكورة في هذه البوليصة.',
  '٢. الجهة المشغّلة مسؤولة عن البضاعة من وقت استلامها من الشاحن حتى تسليمها للمرسل إليه بنفس الحالة والعدد أو الوزن المثبت في هذه البوليصة، ومسؤوليتها في حدود القيمة المعلنة في البوليصة.',
  '٣. مسؤولية ديزل مقصورة على اختيار جهة مشغّلة مرخصة والتعاقد معها وتوثيق النقلة، وتعويضها في حدود عمولة الوساطة عن هذه النقلة. ولا تتحمل تعويضًا عن تلف أو نقص أو ضياع أو تأخير إلا إذا ثبت خطؤها الجسيم أو غشها.',
  '٤. أي عجز أو تلف أو ضياع يُثبت كتابةً على هذه البوليصة وقت الاستلام مع الكمية والسبب والصور، ويُخطر به ديزل كتابةً خلال ٧ أيام من التسليم، وتُوجّه المطالبة إلى الجهة المشغّلة وتأمينها. ولا يُعتد بأي مطالبة لم تُثبت وقت الاستلام أو لم تُخطر في الميعاد.',
  '٥. التأمين على البضاعة اختيار الشاحن، وإن وُجد يُكتب رقم وثيقته على البوليصة. ديزل تتعاون في استكمال مستندات المطالبة، وليست طرفًا فيها ولا مسؤولة عن قرار شركة التأمين.',
  '٦. لا شيء في هذه البوليصة يعفي من المسؤولية المترتبة على الغش أو الخطأ الجسيم.',
].join('\n');

const r = F.stripBrokerCap(WT);
ok('exactly one point dropped', r.dropped === 1, 'dropped=' + r.dropped);
ok('commission cap sentence gone', !/عمولة الوساطة/.test(r.text));
ok('no mention of "مقصورة على اختيار جهة مشغّلة"', !/مقصورة على اختيار/.test(r.text));
ok('7-day notice kept', /٧ أيام/.test(r.text));
ok('same condition/qty/weight kept', /بنفس الحالة والعدد أو الوزن/.test(r.text));
ok('insurer-not-a-party kept', /ليست طرفًا فيها/.test(r.text));
ok('fraud/gross-negligence kept', /الغش أو الخطأ الجسيم/.test(r.text));
ok('duplicate heading dropped (prints once, as the row label)', !/^المسؤولية عن البضاعة/.test(r.text.trim()) && !/المسؤولية عن البضاعة/.test(r.text));
ok('heading kept when asked to keep it', /^المسؤولية عن البضاعة/.test(F.stripBrokerCap(WT, '').text.trim()));
const nums = (r.text.match(/^[٠-٩]+\./gm) || []);
ok('renumbered 1..5 with no gap', nums.join(',') === '١.,٢.,٣.,٤.,٥.', nums.join(','));
// كل نقطة باقية لازم تكون مطابقة بالحرف للأصل
const kept = WT.split('\n').filter((l) => /^[٠-٩]+\./.test(l) && !/عمولة الوساطة/.test(l)).map((l) => l.replace(/^[٠-٩]+\.\s*/, ''));
const got = r.text.split('\n').filter((l) => /^[٠-٩]+\./.test(l)).map((l) => l.replace(/^[٠-٩]+\.\s*/, ''));
ok('remaining points verbatim', JSON.stringify(got) === JSON.stringify(kept));
ok('empty text is safe', F.stripBrokerCap('').dropped === 0);
ok('text without numbers passes through', F.stripBrokerCap('سطر واحد بس').text === 'سطر واحد بس');

const src = fs.readFileSync(path.join(__dirname, '..', 'bol.js'), 'utf8');
// 2026-12-25 (أمر-٢٧٢): الفلتر اتشال من مسار الطباعة — الورقة بتطبع نص الإعداد بالحرف
ok('bol.js prints the stored text without the cap filter', /_wtPrinted/.test(src) && !/stripBrokerCap/.test(src.split('\n').filter((l) => !/^\s*\/\//.test(l)).join('\n')));
const dsrc = fs.readFileSync(path.join(__dirname, '..', 'docsen.js'), 'utf8');
ok('docsen.js prints the stored English text without the filter', !/stripBrokerCap/.test(dsrc.split('\n').filter((l) => !/^\s*\/\//.test(l)).join('\n')));
ok('liability box still printed without the cap', /class="cap"/.test(src) && /وسيط نقل بري/.test(src) && !/عمولة الوساطة/.test(src.split('\n').filter((l) => !/^\s*\/\//.test(l)).join('\n')));   // 2026-12-22 — قرار محمد 222136154: الصفة بقت «وسيط نقل بري» بدل «وكيل بالعمولة»   // 2026-12-22: الصندوق في bol.js اسمه class="cap" — الحارس على الماركب الحقيقي + نص الوسيط وحد التعويض

console.log('\n566 terms filter: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
