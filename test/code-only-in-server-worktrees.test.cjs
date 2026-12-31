'use strict';
// test/code-only-in-server-worktrees.test.cjs — CODE-ONLY-IN-SERVER-WORKTREES.
// الحادثة: ٨ موديولات وشاشتين و٦ تيستات كانوا موجودين في شجرة على السيرفر بس، مش في جيت.
// المطلوب: الريبو مكتفي بذاته — كل حاجة السيرفر بيعملها موجودة في الشجرة، مفيش ملف بيتحمّل من برّه جيت.
const fs = require('node:fs');
const path = require('node:path');

let pass = 0, fail = 0;
const skip = (m) => { console.log('skip ' + m); };
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('ok ' + l); } };
const ROOT = path.join(__dirname, '..');

function resolves(rel) {
  const base = path.join(ROOT, rel);
  return [base, base + '.js', base + '.cjs', base + '.json', path.join(base, 'index.js')].some((p) => { try { return fs.existsSync(p) && fs.statSync(p).isFile(); } catch (e) { return false; } });
}

// ١) كل require محلي في server.js لازم يكون له ملف في الشجرة
const server = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
const reqs = new Set();
for (const m of server.matchAll(/require\(\s*['"]\.\/([^'"]+)['"]\s*\)/g)) reqs.add(m[1]);
const missing = [...reqs].filter((r) => !resolves(r));
ok(reqs.size > 100, 'عدد الموديولات اللي السيرفر بيحمّلها معقول', reqs.size);
ok(missing.length === 0, 'مفيش موديول بينادي عليه السيرفر وناقص من جيت', missing);

// ٢) كل ملف js في الجذر بيتحمّل من مكان، ومفيش ملف بيشاور على مسار مش موجود
const files = fs.readdirSync(ROOT).filter((f) => f.endsWith('.js'));
let brokenRefs = [];
for (const f of files) {
  const src = fs.readFileSync(path.join(ROOT, f), 'utf8');
  for (const m of src.matchAll(/require\(\s*['"]\.\/([^'"]+)['"]\s*\)/g)) if (!resolves(m[1])) brokenRefs.push(f + ' -> ' + m[1]);
}
ok(brokenRefs.length === 0, 'مفيش ملف في الشجرة بينادي على ملف مش موجود (الشجرة مكتفية بذاتها)', brokenRefs.slice(0, 5));

// ٣) الشاشات: كل ملف في public لازم يكون متتبَّع في جيت (مش موجود على السيرفر بس)
const pub = path.join(ROOT, 'public');
const tracked = (() => { try { return new Set(require('node:child_process').execSync('git ls-files public', { cwd: ROOT }).toString().split('\n').filter(Boolean)); } catch (e) { return null; } })();
if (tracked) {
  const onDisk = [];
  const walk = (d) => { for (const x of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, x.name); if (x.isDirectory()) walk(p); else onDisk.push(path.relative(ROOT, p)); } };
  try { walk(pub); } catch (e) {}
  const untracked = onDisk.filter((p) => !tracked.has(p));
  ok(untracked.length === 0, 'كل ملفات الشاشات متتبَّعة في جيت (مفيش شاشة على السيرفر بس)', untracked.slice(0, 5));
} else {
  skip('git مش متاح هنا — فحص الشاشات اتخطى بمصدره (مش نجاح)');
}

// ٤) التيستات المذكورة في الشيت/التقارير موجودة فعلًا
const names = ['uj-ar-04.test.cjs', 'uj-mt-02.test.cjs', 'uj-rp-2-deficit-ratio.test.cjs', 'uj-rp-9-monthly-report.test.cjs', 'uj-vr-02-invite-code.test.cjs', 'uj-driver-09-mandatory-photos.test.cjs'];
const lost = names.filter((n) => !fs.existsSync(path.join(ROOT, 'test', n)));
ok(lost.length === 0, 'التيستات المسمّاة موجودة في الشجرة', lost);

console.log('\n' + pass + ' ok · ' + fail + ' bad');
process.exit(fail ? 1 : 0);
