// 62-verify-plan4.js — يتحقق من التوزيع على نسخة من القاعدة (مش على القاعدة الحية).
// التشغيل:  DATA_DIR=/path/to/copy node 62-verify-plan4.js
const path = require('path');
const P = require(path.join(__dirname, 'plan4.js'));
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('PASS ' + m); } else { fail++; console.log('FAIL ' + m); } };

const rows = P.reassign({});
ok(rows.length > 0, 'بنود اتوزعت: ' + rows.length);
ok(rows.every(r => r.p4 === null || [1, 2, 3, 4].includes(r.p4)), 'كل مرحلة رقم من ١ إلى ٤ أو غير مصنَّف');
ok(rows.every(r => r.why && r.why.length > 3), 'كل بند ليه سبب توزيع مكتوب');

const o = P.overview();
const sum = o.phases.reduce((a, p) => a + p.total, 0) + o.unclassified.total;
ok(sum === o.total_items, 'مجموع المراحل = كل البنود (' + sum + '/' + o.total_items + ')');
ok(o.phases.every(p => p.pct >= 0 && p.pct <= 100), 'النسب بين ٠ و١٠٠');
ok(o.phases.every(p => p.done <= p.total), 'المخلص ≤ الإجمالي في كل مرحلة');

// بند واحد مايتكررش في مرحلتين
const seen = new Set(), dup = [];
for (const p of o.phases) for (const it of p.items) { if (seen.has(it.id)) dup.push(it.id); seen.add(it.id); }
ok(dup.length === 0, 'لا يوجد بند متكرر في مرحلتين');

console.log('\nالتوزيع: ' + o.phases.map(p => 'م' + p.n + '=' + p.total + ' (' + p.pct + '%)').join(' · ') + ' · غير مصنّف=' + o.unclassified.total);
console.log('النتيجة: ' + pass + ' ناجح / ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
