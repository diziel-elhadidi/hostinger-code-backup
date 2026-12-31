'use strict';
// perms-coverage.test.js — بوابة الـCI لبند «الصلاحيات مقفولة افتراضيًا»
//
// القاعدة: كل مسار API في كود السيرفر لازم يكون **معلن** في perms.js،
// أو موجود في perms.baseline.json (المسارات القديمة قبل البوابة).
// مسار جديد مش معلن ومش في الـbaseline ⇒ الاختبار يفشل ⇒ البناء يفشل.
//
// التشغيل: node test/perms-coverage.test.js
// إعادة توليد الـbaseline بعد مراجعة الفروق: node test/perms-coverage.test.js --record
const fs = require('node:fs');
const path = require('node:path');
const P = require('../routeperms');

const ROOT = path.join(__dirname, '..');
const BASELINE = path.join(ROOT, 'perms.baseline.json');
const SKIP = ['test', 'public', 'ops-tools', 'docs', '.github', 'app-private', 'migrations', 'node_modules', '.git'];
const ROUTE = /['"](\/api\/[A-Za-z0-9_\-/.:]*)['"]/g;

function walk(dir, out) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP.includes(e.name)) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else if (e.name.endsWith('.js') && !e.name.endsWith('.test.js')) out.push(p);
  }
  return out;
}

function routesInCode() {
  const set = new Set();
  for (const file of walk(ROOT, [])) {
    let src = '';
    try { src = fs.readFileSync(file, 'utf8'); } catch { continue; }
    let m;
    ROUTE.lastIndex = 0;
    while ((m = ROUTE.exec(src))) {
      const r = m[1].replace(/\/+$/, '');
      if (r && r !== '/api') set.add(r);
    }
  }
  return set;
}

function main() {
  const code = [...routesInCode()].sort();
  const record = process.argv.includes('--record');
  const baseline = fs.existsSync(BASELINE) ? JSON.parse(fs.readFileSync(BASELINE, 'utf8')) : { routes: [] };
  const known = new Set([...(baseline.routes || []), ...Object.keys(P.REGISTRY), ...P.PUBLIC]);

  if (record) {
    fs.writeFileSync(BASELINE, JSON.stringify({ generated_at: new Date().toISOString(), note: 'مسارات موجودة قبل بوابة الصلاحيات — تقلّل بالمراجعة، متزيدش.', routes: code }, null, 2) + '\n');
    console.log('baseline written: ' + code.length + ' routes');
    return 0;
  }

  const unmapped = code.filter((r) => !known.has(r));
  const stale = [...known].filter((r) => !code.includes(r) && !P.PUBLIC.includes(r));

  console.log('routes in code: ' + code.length);
  console.log('declared in perms.js: ' + Object.keys(P.REGISTRY).length);
  console.log('baseline (pre-gate): ' + (baseline.routes || []).length);
  console.log('UNMAPPED (new, undeclared): ' + unmapped.length);
  if (unmapped.length) {
    console.log('\nمسارات جديدة من غير إعلان صلاحية:');
    for (const r of unmapped.slice(0, 40)) console.log('  ' + r);
    console.log('\nالحل: ضيفها في perms.js بالصلاحية الصح، أو اكتب صف في الشيت لو محتاجة قرار.');
    return 1;
  }
  if (stale.length) console.log('\nتنبيه (مش فشل): ' + stale.length + ' مسار معلن/مسجل مش موجود في الكود — راجعه وامسحه.');
  console.log('\nOK: كل مسار جديد معلن.');
  return 0;
}

process.exit(main());
