'use strict';
// ============================================================================
// TRUCK-UNIT-BLOCKED-SCOPE — حارس منع العربية المحجوبة كان بيقع في catch
// ----------------------------------------------------------------------------
// العيب: في apiInner (مسار تعديل/إنشاء النقلة) سطر التدقيق كان بيستخدم `existing`، وهو باراميتر
//   لدالة prepare بس — مش في سكوب apiInner ⇒ ReferenceError جوه try ⇒ الـcatch بيبلعه ⇒
//   الحارس `truck_unit_blocked` مابيتنفّذش ومابيتسجلش. الإصلاح: (out.code || '') زي التعليق.
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
let PASS = 0; const FAILS = [];
const ok = (c, l, x) => { if (c) { PASS++; console.log('✓ ' + l); } else { FAILS.push(l); console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
const src = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');

console.log('\n=== ١) سطر الحارس في apiInner مابيستخدمش existing');
const lines = src.split('\n');
const hits = lines.filter((l) => l.includes('truck_unit_blocked'));
ok(hits.length >= 1, 'سطر truck_unit_blocked موجود', hits.length);
ok(!hits.some((l) => /existing \? existing\.code/.test(l)), 'مفيش existing ? existing.code في سطر الحارس', hits.map((l) => l.slice(0, 90)));
ok(hits.some((l) => /\(out\.code \|\| ''\)/.test(l)), 'بيستخدم (out.code || "")');

console.log('\n=== ٢) الحارس نفسه لسه بيتنفّذ (المنطق ما اتلمسش)');
ok(/require\('\.\/truckunit'\)\.decide\(String\(out\.truck\)/.test(src), 'decide لسه بيتنادى على نوع العربية');
ok(/_tu\.action === 'block'/.test(src), 'شرط المنع لسه موجود');

console.log('\n=== ٣) باقي الملف زي ما هو (existing في prepare شرعي)');
const prepUses = lines.filter((l) => /\bexisting\b/.test(l) && /prepare|head_plate|owner_gate_violation/.test(l));
ok(prepUses.length >= 1, 'استخدامات existing التانية في prepare ما اتلمستش', prepUses.length);

console.log('\nالنتيجة: نجح ' + PASS + ' · فشل ' + FAILS.length);
process.exit(FAILS.length ? 1 : 0);
