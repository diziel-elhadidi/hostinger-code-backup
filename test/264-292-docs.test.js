'use strict';
// بندا ٢٦٤ و٢٩٢ — سجل المعايير (QUALITY_STANDARDS) والحوكمة (GOVERNANCE)
const fs = require('node:fs');
const path = require('node:path');
let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } };
const ROOT = path.join(__dirname, '..');
const Q = path.join(ROOT, 'docs', 'QUALITY_STANDARDS.md');
const G = path.join(ROOT, 'docs', 'GOVERNANCE.md');
ok(fs.existsSync(Q), 'docs/QUALITY_STANDARDS.md موجود');
ok(fs.existsSync(G), 'docs/GOVERNANCE.md موجود');
const q = fs.existsSync(Q) ? fs.readFileSync(Q, 'utf8') : '';
const g = fs.existsSync(G) ? fs.readFileSync(G, 'utf8') : '';
for (const s of ['## ١) الكود', '## ٢) الصفحات والنصوص الظاهرة', '## ٣) البيانات والحسابات', '## ٤) التواصل والتسليم', '## ٥) اللي بيمنع الإطلاق']) {
  ok(q.indexOf(s) > 0, 'قسم موجود: ' + s);
}
const cited = [...q.matchAll(/test\/([a-z0-9-]+)/g)].map((m) => m[1]).filter((v, i, a) => a.indexOf(v) === i);
ok(cited.length >= 4, 'المعايير بتستشهد باختبارات حقيقية', String(cited.length));
for (const t of cited) {
  ok(fs.existsSync(path.join(ROOT, 'test', t + '.test.js')), 'الاختبار المذكور موجود: ' + t);
}
const raw = JSON.parse(fs.readFileSync(path.join(ROOT, 'public', 'aihq-agents.json'), 'utf8'));
const list = Array.isArray(raw.agents) ? raw.agents : Object.values(raw.agents || {});
const ids = list.map((a) => a && (a.id || a.code)).filter(Boolean);
ok(ids.length >= 10, 'الوكلاء في الملف الرسمي', String(ids.length));
for (const id of ids) ok(g.indexOf('`' + id + '`') > 0, 'الوكيل مذكور في الحوكمة: ' + id);
for (const rule of ['الشجرة المنشورة', 'النشر', 'الفلوس', 'بيانات العملاء', 'الحسابات', 'الحذف', 'الشيت']) {
  ok(g.indexOf(rule) > 0, 'حد مشترك مذكور: ' + rule);
}
ok(g.indexOf('QUALITY_STANDARDS.md') > 0, 'الحوكمة بتحيل على سجل المعايير');
ok(q.indexOf('CODE-RULES.md') > 0, 'المعايير بتحيل على قواعد الكود');
ok(g.indexOf('أسئلة لمحمد') > 0, 'فيه مسار تصعيد واضح');
console.log(fails ? '\nFAILED 264/292 — ' + fails + '/' + checks : '\nOK 264/292 — ' + checks + '/' + checks + ' فحص: المعايير والحوكمة موجودين ومربوطين بالواقع');
process.exit(fails ? 1 : 0);
