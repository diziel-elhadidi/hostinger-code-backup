'use strict';
// test/ORDER-SUBMIT-SILENT-NOOP.named.test.cjs — إرسال طلب مكرر مايبقاش «نجاح صامت»
//   العيب: زر «اطلب نقلة» من عقد متسعّر، لو اتداس مرتين، بيرجع 200 ok من غير رسالة،
//   والشاشة تقول «اتعمل طلب» وهو نفس الطلب القديم.
//   المطلوب: الرد يقول إنه مكرر + رقم الطلب الموجود، وكل شاشة بتعرض الرسالة.
const fs = require('fs'), path = require('path');
const R = require('./_stubdb').runner();
const root = path.join(__dirname, '..');
const portal = fs.readFileSync(path.join(root, 'portal.js'), 'utf8');
const app = fs.readFileSync(path.join(root, 'public', 'app.js'), 'utf8');

// ١) الرد بيحمل رسالة ورقم الطلب الموجود
const m = portal.match(/if \(dupRow\) return send\(res, 200, \{([\s\S]{0,400}?)\}\), true;/);
R.ok(!!m && /duplicate: true/.test(m[1]), 'ORDER-SUBMIT · رد التكرار فيه duplicate:true');
R.ok(!!m && /message:/.test(m[1]) && /اتسجل قبل كده/.test(m[1]), 'ORDER-SUBMIT · رد التكرار فيه رسالة عربية واضحة', m && m[1].slice(0, 120));
R.ok(!!m && /existing_url:/.test(m[1]), 'ORDER-SUBMIT · رد التكرار فيه مسار الطلب الموجود');

// ٢) كل شاشة بتنادي المسار ده بتقرا duplicate — مفيش شاشة بتقول «اتعمل طلب» على رد مكرر
const calls = [];
const re = /api\('portal\/contracts\/' \+ c\.id \+ '\/order'[^\n]*/g;
let mm;
while ((mm = re.exec(app))) {
  const tail = app.slice(mm.index, mm.index + 600);
  calls.push({ hasDup: /r\.duplicate/.test(tail) });
}
R.ok(calls.length >= 2, 'ORDER-SUBMIT · لقينا كل الشاشات اللي بتنادي المسار', calls.length);
R.ok(calls.every((c) => c.hasDup), 'ORDER-SUBMIT · كل شاشة بتقرا duplicate قبل ما تقول «اتعمل طلب»', calls);

// ٣) والرسالة اللي بتتعرض هي رسالة السيرفر نفسها (مش نص تاني)
R.ok(/r\.message \|\|/.test(app), 'ORDER-SUBMIT · الشاشة بتعرض رسالة السيرفر');

R.done('ORDER-SUBMIT-SILENT-NOOP');
