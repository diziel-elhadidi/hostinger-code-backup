'use strict';
// INFRA-NO-DECL-IN-COMMENT — بوابة تمنع كود مدفون في تعليق //
//   الفئة: دالة بتتشال بالكومنت بدل الحذف، والكود بينادي عليها — `ReferenceError` أو نسخة قديمة
//   بتشتغل من دمج نص-نص. البوابة: ops/comment-decl-gate.js.
//   node test/infra-no-decl-in-comment.test.js
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const G = require('../ops/comment-decl-gate');
let pass = 0, fail = 0;
const ok = (n, c, e) => { if (c) { pass++; console.log('PASS ' + n); } else { fail++; console.log('FAIL ' + n + (e ? ' :: ' + e : '')); } };
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'declcmt-'));
const mk = (name, body) => { const p = path.join(tmp, name); fs.writeFileSync(p, body); return p; };

// ١) كود مدفون فعليًا: التعريف في تعليق والنداء حيّ ⇒ بلاغ
const buried = mk('buried.js', [
  "'use strict';",
  '// function calcFee(x) { return x * 0.03; }',
  'function run() { return calcFee(100); }',
  'module.exports = { run };',
].join('\n'));
let f = G.scan(buried);
ok('كود مدفون: بلاغ واحد', f.length === 1, JSON.stringify(f));
ok('كود مدفون: الاسم والسطرين', f[0] && f[0].id === 'calcFee' && f[0].comment_lines[0] === 2 && f[0].called_at === 3, JSON.stringify(f[0]));

// ٢) مثال استخدام في تعليق (زي ownerconfirm.js): الاسم مش بيتنادى كدالة حيّة ⇒ مفيش بلاغ
const docExample = mk('docexample.js', [
  '// مثال:',
  "//   const gate = require('./ownerconfirm')({ db, audit });",
  '//   const v = gate.evaluate({ amount: 1 });',
  'module.exports = { x: 1 };',
].join('\n'));
ok('مثال توثيق: مفيش بلاغ', G.scan(docExample).length === 0, JSON.stringify(G.scan(docExample)));

// ٣) فيه تعريف حيّ + نسخة قديمة في تعليق ⇒ مفيش بلاغ (التعليق مش المصدر)
const staleCopy = mk('stalecopy.js', [
  '// function calcFee(x) { return x * 0.05; }',
  'function calcFee(x) { return x * 0.03; }',
  'module.exports = { calcFee };',
].join('\n'));
ok('نسخة قديمة في تعليق + تعريف حيّ: مفيش بلاغ', G.scan(staleCopy).length === 0);

// ٤) const في تعليق بيتنادى ⇒ بلاغ
const constBuried = mk('constburied.js', [
  '// const rate = () => 0.03;',
  'function pct() { return rate(); }',
].join('\n'));
ok('const مدفون: بلاغ', G.scan(constBuried).length === 1, JSON.stringify(G.scan(constBuried)));

// ٥) الشجرة الحقيقية نضيفة (البوابة مش بتولّع على الكود الحالي)
const root = path.join(__dirname, '..');
const files = G.walk(root, []);
const real = files.flatMap((x) => { try { return G.scan(x); } catch (e) { return []; } });
ok('الشجرة الحقيقية: صفر بلاغ (' + files.length + ' ملف)', real.length === 0, JSON.stringify(real.slice(0, 3)));

// ٦) البوابة بتخرج بكود فشل لما تلاقي حاجة
const { execFileSync } = require('node:child_process');
let code = 0;
try { execFileSync(process.execPath, [path.join(root, 'ops', 'comment-decl-gate.js'), buried], { stdio: 'pipe' }); } catch (e) { code = e.status; }
ok('خروج 1 على ملف فيه كود مدفون', code === 1, String(code));

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
