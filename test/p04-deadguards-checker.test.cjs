'use strict';
// P04 · DEAD-GUARDS — فاحص الحراس الميتين + خط الأساس.
// الفحص الحقيقي: الفاحص نفسه بيتشغّل على مجلد فيكستشر (موديول حارس فيه دالة ميتة + دالة موصولة،
// وموديول تاني بينادي الموصولة، وتعليق/نص فيه اسم الدالة الميتة عشان نتأكد إن المُحلّل بيتخطاهم)،
// وبعدين على المستودع نفسه مقابل خط الأساس.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const DG = require('../deadguards.js');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('  FAIL ' + l + (x ? '  [' + x + ']' : '')); } else { pass++; console.log('  ok   ' + l + (x ? '  [' + x + ']' : '')); } };

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dg-'));
const W = (p, t) => { fs.mkdirSync(path.dirname(path.join(dir, p)), { recursive: true }); fs.writeFileSync(path.join(dir, p), t); };

W('licguard.js', [
  "'use strict';",
  "function deadGate(code) { return !!code; }",           // ميتة: صفر نداء
  "function liveGate(code) { return !!code; }",           // موصولة من الموديول التاني
  "const NOTE = 'deadGate(code) مكتوبة في نص — مش نداء';", // نص فيه الاسم: لازم مايتحسبش
  "// deadGate(code) في تعليق كمان — مش نداء",
  "module.exports = { deadGate, liveGate, NOTE };",
].join('\n'));
W('usegate.js', [
  "'use strict';",
  "const G = require('./licguard');",
  "module.exports = { run: (c) => G.liveGate(c) };",
].join('\n'));

const res = DG.scan(dir);
const names = res.dead.map((x) => x.file + '#' + x.name);
console.log('  (الميت اللي اتكشف: ' + JSON.stringify(names) + ')');
ok(names.includes('licguard.js#deadGate'), 'الفاحص كشف الحارس الميت', JSON.stringify(names));
ok(!names.includes('licguard.js#liveGate'), 'الحارس الموصول من موديول تاني مااتعلّمش ميت', JSON.stringify(names));
ok(!names.includes('licguard.js#NOTE'), 'التصدير الثابت مش حارس ومش داخل الحساب', JSON.stringify(names));
ok(res.dead.every((x) => x.name !== 'deadGate' || x.guardFile === true), 'الحارس الميت متعلّم كملف بوابة', JSON.stringify(res.dead));

// المُحلّل بيتخطى النصوص والتعليقات فعلًا
const stripped = DG.strip("a('b(c)'); // d(e)\n/* f(g) */ h(i);");
ok(!/b\(/.test(stripped) && !/d\(/.test(stripped) && !/f\(/.test(stripped) && /h\(/.test(stripped), 'المُحلّل شال النصوص والتعليقات وساب الكود', JSON.stringify(stripped));

// خط الأساس: ميت جديد في ملف حارس ⇒ الفحص بيفشل
const bfile = path.join(dir, 'base.json');
DG.saveBaseline(bfile, { dead: [] });
const base0 = DG.loadBaseline(bfile);
const cmp0 = DG.compare(res, base0);
ok(cmp0.added_guards.length === 1 && cmp0.added_guards[0].name === 'deadGate', 'خط أساس فاضي ⇒ الحارس الميت الجديد بيفشل الفحص', JSON.stringify(cmp0.added_guards));
DG.saveBaseline(bfile, res);
const cmp1 = DG.compare(res, DG.loadBaseline(bfile));
ok(cmp1.added_guards.length === 0, 'بعد تسجيله في خط الأساس ⇒ مفيش جديد', JSON.stringify(cmp1.added_guards));

// المستودع نفسه: خط الأساس موجود، ومفيش حارس ميت جديد
const repo = DG.scan(path.join(__dirname, '..'));
const repoCmp = DG.compare(repo, DG.loadBaseline(DG.BASELINE_FILE));
console.log('  (المستودع: scanned=' + repo.scanned + ' dead=' + repoCmp.total_dead + ' baseline=' + repoCmp.total_baseline + ' new_guards=' + repoCmp.added_guards.length + ')');
ok(fs.existsSync(DG.BASELINE_FILE), 'خط أساس المستودع موجود', DG.BASELINE_FILE);
ok(repoCmp.added_guards.length === 0, 'مفيش حارس ميت جديد في المستودع', JSON.stringify(repoCmp.added_guards));

fs.rmSync(dir, { recursive: true, force: true });
console.log('\n' + (fail ? 'FAIL' : 'OK') + ' p04-deadguards — ' + pass + ' ناجح، ' + fail + ' فاشل');
if (!pass) { console.log('صفر فحوص = دليل باطل'); process.exit(2); }
process.exit(fail ? 1 : 0);
