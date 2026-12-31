'use strict';
// P04 · FREE-VAR-500-SWEEP — فحص الأسماء الحرة (اسم مستخدم ومش معرّف في نطاقه) في ملفات السيرفر.
// الهدف: يمنع تكرار نمط ٣ عيوب ٥٠٠ في يوم واحد (nz · exec_code · ensureRecord(c)).
// الفحص الحقيقي: الفاحص نفسه على فيكستشر فيه الحالتين + حالة سليمة (closure على متغير أب)
// لازم ما تتعلّمش، وعلى المستودع نفسه مقابل خط الأساس.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const FV = require('../freevars.js');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('  FAIL ' + l + (x ? '  [' + x + ']' : '')); } else { pass++; console.log('  ok   ' + l + (x ? '  [' + x + ']' : '')); } };

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fv-'));
const W = (p, t) => { fs.mkdirSync(path.dirname(path.join(dir, p)), { recursive: true }); fs.writeFileSync(path.join(dir, p), t); };

W('bad.js', [
  "'use strict';",
  "const D = require('./db');",
  "function create(){",
  "  const code = D.tx(() => { const c = D.insert('x', {}); return c; });",
  "  return ensureRecord(c, {});",          // c برّه النطاق + ensureRecord مش معرّف
  "}",
  "module.exports = { create };",
].join('\n'));
W('good.js', [
  "'use strict';",
  "function outer(){",
  "  const total = 2;",
  "  const f = (n) => n + total;",          // closure على متغير الأب — سليم
  "  return f(1);",
  "}",
  "const helper = (x) => x + 1;",
  "module.exports = { outer: () => helper(outer()) };",
].join('\n'));

const bad = FV.checkFile('bad.js', fs.readFileSync(path.join(dir, 'bad.js'), 'utf8'));
const good = FV.checkFile('good.js', fs.readFileSync(path.join(dir, 'good.js'), 'utf8'));
console.log('  (bad: ' + JSON.stringify(bad) + ')');
console.log('  (good: ' + JSON.stringify(good) + ')');
ok(bad.some((x) => x.name === 'ensureRecord' && x.severity === 'block'), 'نداء دالة مش معرّفة خالص ⇒ مخالفة من نوع block', JSON.stringify(bad.map((x) => x.name + ':' + x.severity)));
ok(bad.some((x) => x.name === 'c'), 'متغير معرّف في دالة تانية ومستخدم برّه نطاقه ⇒ بيتكشف (نمط ensureRecord(c))', JSON.stringify(bad.map((x) => x.name)));
ok(!good.some((x) => x.name === 'total' || x.name === 'helper' || x.name === 'f'), 'closure على متغير الأب ودالة على مستوى الموديول مابيتعلّموش', JSON.stringify(good.map((x) => x.name)));

const repo = FV.scan(path.join(__dirname, '..'));
const base = FV.loadBaseline();
const added = repo.filter((x) => !base.has(x.file + '#' + x.name));
console.log('  (المستودع: total=' + repo.length + ' baseline=' + base.size + ' new=' + added.length + ')');
ok(fs.existsSync(FV.BASELINE), 'خط الأساس موجود', FV.BASELINE);
ok(added.length === 0, 'مفيش اسم حر جديد في المستودع', JSON.stringify(added.slice(0, 5)));

fs.rmSync(dir, { recursive: true, force: true });
console.log('\n' + (fail ? 'FAIL' : 'OK') + ' p04-freevars — ' + pass + ' ناجح، ' + fail + ' فاشل');
if (!pass) { console.log('صفر فحوص = دليل باطل'); process.exit(2); }
process.exit(fail ? 1 : 0);
