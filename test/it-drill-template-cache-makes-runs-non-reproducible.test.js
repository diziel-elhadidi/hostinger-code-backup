'use strict';
// DRILL-TEMPLATE-CACHE-MAKES-RUNS-NON-REPRODUCIBLE — قالب الدريل بيتخزن لو عمره أقل من ساعة
// (test/_drillseed.js MAX_TEMPLATE_AGE_MS = 60 دقيقة)، فأرقام التيست مش قابلة للتكرار
// ومقارنة رانين مختلفين مش صالحة.
// السلوك المقاس: ensureTemplate مرتين ورا بعض — التاني لازم يبني قالب جديد (reused=false).
// حماية: لو القالب أقدم من ٤٠ دقيقة، إعادة بنائه بتلمس حالة مشتركة مع وكلاء تانيين ⇒ SKIP مش قياس.
const fs = require('node:fs');
const path = require('node:path');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' :: ' + String(x).slice(0, 300) : '')); } };

const seed = require('./_drillseed');
const ageSec = (() => { try { return (Date.now() - fs.statSync(seed.TEMPLATE).mtimeMs) / 1000; } catch (e) { return -1; } })();
if (ageSec < 0) { console.log('SKIP: مفيش قالب دريل موجود — إعادة بنائه بتلمس حالة مشتركة'); process.exit(2); }
if (ageSec > 2400) { console.log('SKIP: القالب عمره ' + Math.round(ageSec / 60) + ' دقيقة — إعادة بنائه بتلمس حالة مشتركة مع وكلاء تانيين'); process.exit(2); }

const a = seed.ensureTemplate({});
const b = seed.ensureTemplate({});
ok(!!a.template, 'DRILL-TEMPLATE-CACHE · القالب اتبني/اتلقى في أول نداء', JSON.stringify({ reused: a.reused, tables: a.tables }));
ok(b && b.reused === false, 'DRILL-TEMPLATE-CACHE-MAKES-RUNS-NON-REPRODUCIBLE · النداء التاني بيبني قالب جديد (مش بيعيد استخدام كاش الساعة)', JSON.stringify({ reused: b && b.reused, tables: b && b.tables }));
console.log('\n' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
