'use strict';
// scripts/deploy-depcheck.js — فحص تبعيات النشر: كل require نسبي في ملفات السيرفر لازم يكون موجود في شجرة النشر.
//   node scripts/deploy-depcheck.js --tree=/path/to/deployed/tree
// بيرجع 1 لو فيه ناقص (النشر لازم يفشل ويترجع).
const fs = require('node:fs');
const path = require('node:path');

function reqsOf(file) {
  const out = [];
  let s = '';
  try { s = fs.readFileSync(file, 'utf8'); } catch (e) { return out; }
  const re = /require\(\s*['"](\.\.?\/[^'"]+)['"]\s*\)/g;
  let m;
  while ((m = re.exec(s))) out.push(m[1]);
  return out;
}

function existsIn(tree, fromDir, spec) {
  const base = path.resolve(fromDir, spec);
  const cands = [base, base + '.js', base + '.json', base + '.cjs', base + '.node', path.join(base, 'index.js'), path.join(base, 'index.json')];
  return cands.some((c) => { try { return fs.existsSync(c) && fs.statSync(c).isFile(); } catch (e) { return false; } });
}

function check(tree, files) {
  const missing = [];
  for (const rel of files) {
    const f = path.join(tree, rel);
    if (!fs.existsSync(f)) { missing.push({ file: rel, spec: '(الملف نفسه مش موجود)' }); continue; }
    for (const spec of reqsOf(f)) {
      if (!existsIn(tree, path.dirname(f), spec)) missing.push({ file: rel, spec: spec });
    }
  }
  return missing;
}

module.exports = { check, reqsOf };

if (require.main === module) {
  const argv = process.argv.slice(2);
  const tArg = argv.find((a) => a.startsWith('--tree='));
  const tree = tArg ? tArg.slice(7) : process.cwd();
  // 2026-12-19 (طلب main): البوابة تفحص كل ملفات الجذر، مش سبعة مسمّين — عشان require('./x') ناقص ميتكررش
  const roots = fs.readdirSync(tree).filter((f) => f.endsWith('.js') && fs.statSync(path.join(tree, f)).isFile());
  for (const d of ['monitor', 'scripts']) { try { if (fs.statSync(path.join(tree, d, 'index.js')).isFile()) roots.push(d + '/index.js'); } catch (e) {} }
  const missing = check(tree, roots);
  console.log(JSON.stringify({ tree: tree, files_checked: roots.length, missing: missing.length, detail: missing.slice(0, 40) }, null, 1));
  process.exit(missing.length ? 1 : 0);
}
