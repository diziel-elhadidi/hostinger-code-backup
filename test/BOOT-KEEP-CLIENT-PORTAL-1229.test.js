'use strict';
// BOOT-KEEP-CLIENT-PORTAL (٢٩ ديسمبر ٢٠٢٦، قرار محمد عبر main):
//   حساب مش عميل (ستاف/أدمن) يفتح /client/ كان بياخد redirect على /app/staff/ من boot() —
//   فبوابة العميل ماكانتش بتفتح أصلًا لحد. المطلوب: يفضل في البوابة على شاشة الدخول.
const fs = require('fs');
const path = require('path');
const N = require('./_named')('BOOT-KEEP-CLIENT-PORTAL');
const src = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
const at = src.indexOf('async function boot()');
const boot = at < 0 ? '' : src.slice(at, at + 8000);

N.ok(at > 0, 'دالة boot موجودة في public/app.js', String(at));
N.ok(/if \(APP === 'client' && m\.app && m\.app !== 'client'\) \{ showEntry\(\); return; \}/.test(boot),
  'بوابة العميل بتعرض شاشة الدخول بدل ما تحوّل لتطبيق تاني', 'شرط APP===client مش موجود');
N.ok(/m\.app !== APP && APP !== 'client' \? m\.app : ''/.test(boot),
  'شرط التحويل العام بيستثني بوابة العميل', 'الاستثناء مش موجود');
N.ok(/wrong_app[\s\S]{0,260}APP === 'client'\) \{ S\.meta = null; showEntry\(\); return; \}/.test(boot),
  'مسار wrong_app كذلك بيعرض شاشة الدخول للعميل بدل التحويل', 'حارس wrong_app مش موجود');
N.ok(!/APP === 'client'[\s\S]{0,160}location\.replace\('\/staff'/.test(boot),
  'مفيش أي تحويل صريح من بوابة العميل لتطبيق الستاف', 'فيه تحويل مباشر');
const server = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
N.ok(/function staffGateOk\(req\)/.test(server), 'بوابة الستاف (staffGateOk) زي ما هي — ماتلمستش', '');
N.done();
