'use strict';
// ============================================================================
// test/monitor-require-paths-1226.test.js — صنف العيب اللي اتكشف في بوّابة النشر:
//   require('./db') جوّه مجلد فرعي (monitor/) بيحل لـ<المجلد>/db.js اللي مش موجود
//   ⇒ MODULE_NOT_FOUND. في monitor/alert.js كان جوّه try/catch، فالاستثناء اتبلع
//   وإعداد alert_remind_minutes ما اتقراش أبدًا (فشل صامت).
// الفحص: كل require('./…') في monitor/ لازم يتحل لملف موجود على الديسك،
//        والموديول بيحمّل، والافتراضي ٦٠ دقيقة زي ما هو.
//        + السكربتات اللي كانت بتشاور على './db' برضه (scripts/).
//   node test/monitor-require-paths-1226.test.js
// ============================================================================
process.env.DATA_DIR = process.env.DATA_DIR || require('./_drill').mk('mreq-');
process.env.NODE_ENV = 'test';
const fs = require('node:fs');
const path = require('node:path');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('✓ ' + l); } };

const ROOT = path.join(__dirname, '..');
const DIRS = ['monitor'];

const resolves = (dir, target) => {
  const p = path.join(ROOT, dir, target);
  return fs.existsSync(p) || fs.existsSync(p + '.js') || fs.existsSync(p + '.json') || fs.existsSync(path.join(p, 'index.js'));
};

const broken = [];
for (const d of DIRS) {
  const abs = path.join(ROOT, d);
  if (!fs.existsSync(abs)) continue;
  for (const f of fs.readdirSync(abs).filter((n) => n.endsWith('.js'))) {
    const src = fs.readFileSync(path.join(abs, f), 'utf8');
    const re = /require\(\s*['"]\.\/([^'"]+)['"]\s*\)/g;
    let m;
    while ((m = re.exec(src)) !== null) {
      if (!resolves(d, m[1])) broken.push(d + '/' + f + ' → ./' + m[1]);
    }
  }
}
ok(broken.length === 0, 'كل require(./…) في monitor/ بيحل لملف موجود', broken.slice(0, 8));

// العيب الأصلي بعينه — السطر اللي كان بيتبلع في try/catch
const alertSrc = fs.readFileSync(path.join(ROOT, 'monitor', 'alert.js'), 'utf8');
ok(!/require\(\s*['"]\.\/db['"]\s*\)/.test(alertSrc), 'monitor/alert.js مش بينادي ./db (الصح ../db)', alertSrc.match(/require\([^)]*db[^)]*\)/g));

for (const f of ['scripts/gpsretention.js', 'scripts/seed-map-demo.js']) {
  const p = path.join(ROOT, f);
  if (!fs.existsSync(p)) continue;
  const src = fs.readFileSync(p, 'utf8');
  ok(!/require\(\s*['"]\.\/db['"]\s*\)/.test(src), f + ' مش بينادي ./db (الصح ../db)', src.match(/require\([^)]*db[^)]*\)/g));
}

const A = require('../monitor/alert');
ok(A && typeof A === 'object', 'monitor/alert.js بيحمّل من غير استثناء', A && Object.keys(A));
ok(A.DEFAULT_REMIND_MIN === 60, 'DEFAULT_REMIND_MIN = ٦٠ دقيقة (زي القرار)', A.DEFAULT_REMIND_MIN);

console.log('\nMONITOR-REQUIRE-PATHS: ' + (fail ? 'FAILED ' + fail : 'ALL PASS ' + pass));
process.exit(fail ? 1 : 0);
