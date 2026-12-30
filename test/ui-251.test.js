'use strict';
// test/ui-251.test.js — بند UI-251: نافذة المناقصات بتقفل بالضغط برّه وتضيّع الفورم، والحذف/الاعتماد بـconfirm() المتصفح.
const fs = require('node:fs');
const path = require('node:path');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x ? ' — ' + x : '')); } else { pass++; console.log('ok ' + l); } };
const T = fs.readFileSync(path.join(__dirname, '..', 'public', 'tenders.js'), 'utf8');
ok(!/if \(e\.target === ov\) ov\.remove\(\);/.test(T), 'UI-251: الضغط برّه النافذة مبقاش يقفلها في صمت');
ok(/if \(e\.target !== ov\) return; if \(!await askConfirm\('تقفل النافذة؟ اللي اتكتب فيها هيضيع\.'\)\) return; ov\.remove\(\);/.test(T), 'UI-251: القفل من برّه بيسأل الأول');
ok(!/(?<![A-Za-z])confirm\('حذف البند؟'\)/.test(T), 'UI-251: حذف البند مبقاش بـconfirm() بتاع المتصفح');
ok(/if \(!await askConfirm\('حذف البند؟'\)\) return;/.test(T), 'UI-251: حذف البند بيسأل بنافذة النظام');
ok(!/(?<![A-Za-z])confirm\('تحويل المناقصة/.test(T), 'UI-251: التحويل لعقد مبقاش بـconfirm()');
ok(/if \(!await askConfirm\('تحويل المناقصة لعقد مفتوح/.test(T), 'UI-251: التحويل بيسأل بنافذة النظام');
ok(/askConfirm\('اعتماد التسعير؟/.test(T), 'UI-251: اعتماد التسعير بيسأل قبل التنفيذ');
ok(/askConfirm\('رفض التسعير؟/.test(T), 'UI-251: رفض التسعير بيسأل قبل التنفيذ');
ok((T.match(/(?<![A-Za-z])confirm\(/g) || []).length === 0, 'UI-251: مفيش أي confirm() بتاع المتصفح باقي', String((T.match(/(?<![A-Za-z])confirm\(/g) || []).length));
console.log((fail ? 'FAIL' : 'OK') + ' ui-251 — ' + pass + ' ناجح، ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
