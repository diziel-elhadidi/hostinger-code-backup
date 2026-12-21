'use strict';
// ============================================================================
// oneoff-guard.js — يمنع سكربتات لمرة واحدة من الوصول لمجلد التشغيل الحقيقي
//   ليه: النشر = git checkout للشجرة كلها في مجلد اللايف (ops-tools/deploy.sh:94)،
//   فأي ملف .js في الجذر بيوصل للسيرفر. فيه ٢٩ سكربت لمرة واحدة (t_* · fix-* · seed-* ·
//   test-data-*) في الجذر، ١٤ منهم فيهم DELETE أو DROP على جداول حقيقية.
//   الاستخدام:
//     node ops/oneoff-guard.js            → يطبع الموجود ويخرج 1 لو فيه أي واحد
//     node ops/oneoff-guard.js --list     → يطبع بس، خروج 0
//   الهدف: يتنادى من ops-tools/deploy.sh قبل الـcheckout (وكيل النشر يوصّله).
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
const RE = /^(t_|fix-|seed-|test-data|debug-|tmp-)[\w.-]*\.js$/;
const DESTRUCTIVE = /DELETE\s+FROM|DROP\s+TABLE|DROP\s+INDEX|TRUNCATE|UPDATE\s+["']?\w+["']?\s+SET/i;

function scan() {
  const out = [];
  for (const f of fs.readdirSync(ROOT)) {
    if (!RE.test(f)) continue;
    const p = path.join(ROOT, f);
    let st; try { st = fs.statSync(p); } catch (e) { continue; }
    if (!st.isFile()) continue;
    let sql = '';
    try {
      const src = fs.readFileSync(p, 'utf8');
      sql = (src.match(DESTRUCTIVE) || [''])[0];
    } catch (e) { }
    out.push({ file: f, kb: Math.round(st.size / 1024), destructive: !!sql, hit: sql });
  }
  return out;
}

const rows = scan();
const listOnly = process.argv.includes('--list');
const bad = rows.filter((r) => r.destructive);

console.log('سكربتات لمرة واحدة في جذر النشر: ' + rows.length + ' · فيهم كتابة مدمّرة: ' + bad.length);
for (const r of rows) console.log((r.destructive ? '  ✗ ' : '  · ') + r.file + ' (' + r.kb + 'KB)' + (r.destructive ? ' — ' + r.hit : ''));
if (!rows.length) console.log('  (مفيش)');
if (listOnly) process.exit(0);
if (rows.length) {
  console.log('\nفشل: سكربتات لمرة واحدة لازم تخرج من الجذر قبل النشر (شوف ops/ONEOFF-PLAN.md).');
  process.exit(1);
}
console.log('\nتمام: مفيش سكربتات لمرة واحدة في الجذر.');
process.exit(0);
