'use strict';
// ORDER-REVIEW-HIDES-PAYMENT — مغطّى بتيست TRIP-01 المشترك؛ الغلاف بيتأكد من سطور الدفع في المراجعة (وحدة الحساب + السعر + طريقة الدفع).
const { spawnSync } = require('node:child_process');
const path = require('node:path');
const N = require('./_named')('ORDER-REVIEW-HIDES-PAYMENT');
const p = spawnSync(process.execPath, [path.join(__dirname, 'trip01-new-order.test.js')], { cwd: path.join(__dirname, '..'), encoding: 'utf8', timeout: 180000, maxBuffer: 32e6 });
const lines = ((p.stdout || '') + '\n' + (p.stderr || '')).split('\n').map((l) => l.trim());
const need = ['مراجعة الطلب بتعرض وحدة الحساب', 'مراجعة الطلب بتعرض سعر الوحدة', 'مراجعة الطلب بتعرض طريقة الدفع'];
const got = need.filter((m) => lines.some((l) => l.startsWith('✓') && l.includes(m)));
N.ok(got.length === need.length, 'التلاتة بتوع الدفع ظاهرين في المراجعة (وحدة + سعر + طريقة)', got.join(' · '));
N.ok(p.status === 0, 'التيست المشترك أخضر', 'exit=' + p.status);
N.done();
