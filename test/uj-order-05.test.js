'use strict';
// test/uj-order-05.test.js — بند UJ-ORDER-05: عملة الحساب.
// البند مصنّف «موجود في الكود — محتاج إثبات». التيست ده إثبات كود (مش تشغيل): مفيش داتابيز في البيئة.
// اللي بيثبته: حساب البوابة بيرجّع عملة الأساس (K.BASE من M.BASE_CUR) + تفصيل لكل عملة (المفوتر/المدفوع/
// المتبقي/المتأخر/المعلّق)، والاتجاه (عليك/لك) بلغتين، ونفس العملة على تفاصيل النقلة (c_cur / s_cur).
// مفيش فشل-أول — التيست بيثبت الحماية الحالية.
const fs = require('node:fs');
const path = require('node:path');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x ? ' — ' + x : '')); } else { pass++; console.log('ok ' + l); } };
const P = fs.readFileSync(path.join(__dirname, '..', 'portal.js'), 'utf8');
const C = fs.readFileSync(path.join(__dirname, '..', 'compute.js'), 'utf8');
const Me = fs.readFileSync(path.join(__dirname, '..', 'meta.js'), 'utf8');

ok(/const BASE = M\.BASE_CUR;/.test(C), 'UJ-ORDER-05: عملة الأساس واحدة معرّفة في compute.js');
ok(/BASE_CUR/.test(Me), 'UJ-ORDER-05: عملة الأساس في meta.js (مصدر واحد)');
ok(/out\.account = \{ currency: K\.BASE, fx:/.test(P), 'UJ-ORDER-05: حساب البوابة بيرجّع العملة + تفصيل العملات');
ok(/\(p\._fx \|\| \[\]\)\.map\(x => \(\{ cur: x\.cur, invoiced: x\.invoiced, paid: x\.paid, balance: x\.balance, overdue: x\.overdue, pending: x\.pending \?\? null \}\)\)/.test(P), 'UJ-ORDER-05: كل عملة ليها المفوتر/المدفوع/المتبقي/المتأخر/المعلّق');
ok(/direction: kind === 'client' \? 'المستحق عليك للشركة' : 'المستحق لك على الشركة'/.test(P), 'UJ-ORDER-05: اتجاه الرصيد (عليك/لك)');
ok(/direction_i18n: pairI18n\(DIRECTION_EN/.test(P), 'UJ-ORDER-05: اتجاه الرصيد بالإنجليزي كمان');
ok(/const b0 = tt\.find\(x => x\.cur === K\.BASE\)/.test(P), 'UJ-ORDER-05: رصيد الأساس بيتحسب من عملة الأساس');
ok(/currency: o\.c_cur/.test(P) && /currency: o\.s_cur/.test(P), 'UJ-ORDER-05: تفاصيل النقلة بعملة العميل/المورد');
ok(/account = \{ currency: K\.BASE, fx: tt\.filter\(x => x\.cur !== K\.BASE\)/.test(P), 'UJ-ORDER-05: العملات غير الأساس بتتفصل عن الأساس');

console.log((fail ? 'FAIL' : 'OK') + ' uj-order-05 — ' + pass + ' ناجح، ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
