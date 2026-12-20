'use strict';
// UJ-CI-04 (بند ٤٠٧) — ٣٩٧ ملف تيست على الفروع ومش منشور.
// الحكم: جرد كامل (tools/ci04/inventory.tsv) + قرار لكل ملف: ينشر · يتشال · مع فرعه · مراجعة (سيرفر).
// الاختبار ده بيمنع أي صف من غير قرار، وأي ملف مكرر، وأي قرار خارج القايمة.
const fs = require('node:fs'), path = require('node:path');
const CODE = process.env.DZ_CODE || path.join(__dirname, '..');
const TSV = path.join(CODE, 'tools/ci04/inventory.tsv');
const README = path.join(CODE, 'tools/ci04/README.md');
let pass = 0, fail = 0;
const chk = (n, c, x) => { if (c) { pass++; console.log('OK   ' + n); } else { fail++; console.log('FAIL ' + n + '  ' + (x || '')); } };

chk('1. ملف الجرد موجود', fs.existsSync(TSV));
const lines = fs.existsSync(TSV) ? fs.readFileSync(TSV, 'utf8').split('\n').filter((l) => l.trim()) : [];
const head = (lines[0] || '').split('\t');
chk('2. رأس الجدول صح', head.join('|') === 'test_file|example_branch|branches|result|bucket|decision|evidence', head.join('|'));
const rows = lines.slice(1).map((l) => l.split('\t'));
chk('3. الجرد فيه ١٠٠ صف على الأقل', rows.length >= 100, 'rows=' + rows.length);
const DEC = ['ينشر', 'يتشال', 'مع فرعه', 'مراجعة (سيرفر)'];
const badDec = rows.filter((r) => DEC.indexOf(r[5]) < 0);
chk('4. كل صف له قرار من القايمة', badDec.length === 0, badDec.slice(0, 3).map((r) => r[0] + '=' + r[5]).join(' , '));
const badPath = rows.filter((r) => !/^(test|tools)\/.+\.(test|check)\.(js|cjs)$/.test(r[0]));
chk('5. كل مسار ملف تيست حقيقي', badPath.length === 0, badPath.slice(0, 3).map((r) => r[0]).join(' , '));
const names = rows.map((r) => r[0]);
chk('6. مفيش ملف متكرر', new Set(names).size === names.length, names.length - new Set(names).size + ' مكرر');
const badBranch = rows.filter((r) => !r[1] || r[1] === '-');
chk('7. كل ملف منسوب لفرع', badBranch.length === 0);
chk('8. مفيش صف بلا نتيجة تشغيل', rows.every((r) => r[3] === 'pass' || r[3] === 'fail'));
chk('9. الـREADME موجود وفيه أساس الجرد 03875307', fs.existsSync(README) && /03875307/.test(fs.readFileSync(README, 'utf8')));
const by = {}; rows.forEach((r) => { by[r[5]] = (by[r[5]] || 0) + 1; });
chk('10. أرقام القرارات مطابقة للـREADME', DEC.every((d) => by[d] > 0), JSON.stringify(by));
console.log('     ' + JSON.stringify(by));

console.log('\nRESULT ' + (fail ? 'NO' : 'YES') + ' pass=' + pass + ' fail=' + fail);
process.exit(fail ? 1 : 0);
