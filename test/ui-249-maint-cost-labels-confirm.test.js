'use strict';
// test/ui-249-maint-cost-labels-confirm.test.js — UI-249
// العيب: خانات قطع الغيار/المصنعية/مصاريف أخرى في أمر الصيانة كان عندها placeholder بس (بيختفي أول ما تكتب)،
// والاعتماد كان بضغطة واحدة من غير ما يعرض الإجمالي اللي بيتعتمد.
const fs = require('node:fs'), path = require('node:path');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
const i = SRC.indexOf("if (canWrite && (status === 'مفتوح' || status === 'قيد التنفيذ')) {");
const j = SRC.indexOf("if (canWrite && MAINT_ORDER_OPEN.indexOf(status)", i);
const block = i > 0 && j > i ? SRC.slice(i, j) : '';
ok(block.length > 100, 'خانات التكلفة موجودة');
ok(/'aria-label': lbl/.test(block), 'الخانات بقت لها aria-label من الليبل');
for (const k of ['قطع الغيار', 'المصنعية', 'مصاريف أخرى']) ok(new RegExp("costIn\\('" + k + "'").test(block), 'خانة «' + k + '» مبنية بليبل ظاهر');
ok(/h\('span', \{ class: 'muted' \}, lbl\)/.test(block), 'الليبل ظاهر تحت/فوق الخانة مش placeholder بس');
ok(/askConfirm\(/.test(block), 'التقديم للاعتماد بيسأل تأكيد');
ok(/الإجمالي/.test(block), 'التأكيد بيعرض الإجمالي');
ok(/parts_cost/.test(block) && /labor_cost/.test(block) && /other_cost/.test(block), 'الإجمالي محسوب من التلاتة');
const iAppr = block.indexOf("move(r.code, 'approve'");
const apprLine = iAppr > 0 ? block.slice(block.lastIndexOf("h('button'", iAppr), iAppr + 60) : '';
ok(/askConfirm\(/.test(apprLine), 'اعتماد التكلفة بيسأل تأكيد');
ok(/total_cost|الإجمالي/.test(apprLine), 'اعتماد التكلفة بيعرض الإجمالي');
console.log('\nui-249: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
