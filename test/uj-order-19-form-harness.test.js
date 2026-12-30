// ITEM: UJ-ORDER-19
'use strict';
// test/uj-order-19-form-harness.test.js — UJ-ORDER-19-FORM-HARNESS
//
// البند: «الفورم requestForm بيرسم div.err لوحده رغم إن panes=[paneA] — محتاج تتبع paneA وقت الرسم».
// العيب: سطر الرسم كان panes[step - 1]، وpanes فيها شاشة واحدة (paneA — الشاشة التانية اتفضّت).
// فأي خطوة فوق ١ ترجّع undefined ⇒ العنصر بيتشال بالـfilter ⇒ الشاشة تختفي وميفضلش غير div.err.
//
// الإصلاح: activePane(step) بترجّع الشاشة الواحدة دايمًا.
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
const src = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');

let fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else console.log('✓ ' + l); };

ok(!/waOrdBtn\(\), panes\[step - 1\]/.test(src), '١) سطر الرسم مابقاش يستخدم panes[step-1]');
ok(/waOrdBtn\(\), activePane\(step\)/.test(src), '٢) سطر الرسم بيستخدم activePane(step)');

const m = src.match(/const activePane = \(step\) => panes\[[^\n]*;/);
ok(!!m, '٣) دالة activePane موجودة');
let activePane = null;
try {
  const panes = ['PANE_A'];
  activePane = new Function('panes', m[0].replace('const activePane =', 'return'))(panes);
} catch (e) { activePane = null; }
ok(typeof activePane === 'function', '٤) الدالة بتتحلل وتشتغل');
if (typeof activePane === 'function') {
  ok(activePane(1) === 'PANE_A', '٥) الخطوة ١ بترسم الشاشة', String(activePane(1)));
  ok(activePane(2) === 'PANE_A', '٦) الخطوة ٢ بترسم الشاشة (كانت undefined)', String(activePane(2)));
  ok(activePane(3) === 'PANE_A', '٧) الخطوة ٣ بترسم الشاشة (كانت undefined)', String(activePane(3)));
  ok(activePane(0) === 'PANE_A' && activePane(99) === 'PANE_A', '٨) خطوة صفر أو أكبر من العدد مابتكسرش الرسم');
}

try { new Function(src); ok(true, '٩) public/app.js بيتحلل بدون أخطاء'); }
catch (e) { ok(false, '٩) خطأ تحليل', e.message); }

console.log(fail ? '\nFAILED: ' + fail : '\nPASSED');
process.exit(fail ? 1 : 0);
