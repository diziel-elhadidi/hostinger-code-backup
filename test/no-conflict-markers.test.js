'use strict';
// test/no-conflict-markers.test.js — حارس الشجرة: ممنوع علامات تعارض مرفوعة في أي ملف كود.
// ٢٥ ديسمبر ٢٠٢٦: `release-merge-1225` اترفع بعلامات تعارض جوه server.js وpublic/app.js،
// و`node --check` كان بيفشل — يعني الشجرة مكسورة ولو اندفعت على برود السيرفر يقع.
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
const SELF = path.join(__dirname, 'no-conflict-markers.test.js');
const EXT = new Set(['.js', '.cjs', '.mjs', '.html', '.css', '.json']);
const SKIP_DIRS = new Set(['node_modules', '.git', 'downloads', '.dz-security', 'coverage']);
const MARK = /^(<{7}|={7}|>{7})(\s|$)/;

const hits = [];
const walk = (dir) => {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) { if (!SKIP_DIRS.has(e.name)) walk(full); continue; }
    if (!e.isFile() || !EXT.has(path.extname(e.name))) continue;
    if (full === SELF) continue;                 // التيست نفسه فيه الأنماط كنص
    let txt; try { txt = fs.readFileSync(full, 'utf8'); } catch (x) { continue; }
    if (txt.indexOf('<<<<<<<') < 0 && txt.indexOf('>>>>>>>') < 0) continue;
    txt.split('\n').forEach((line, i) => { if (MARK.test(line)) hits.push(path.relative(ROOT, full) + ':' + (i + 1) + ' — ' + line.slice(0, 40)); });
  }
};
walk(ROOT);

let fail = 0;
if (hits.length) { fail = 1; console.log('✗ علامات تعارض في الكود:'); hits.slice(0, 40).forEach((h) => console.log('   ' + h)); }
else console.log('✓ مفيش أي علامة تعارض في ملفات الكود (' + hits.length + ')');

// فحص إضافي: الملفات اللي وقعت فيها المشكلة لازم تتقرا كـJS سليم
for (const f of ['server.js', 'public/app.js']) {
  const src = fs.readFileSync(path.join(ROOT, f), 'utf8');
  const bad = src.split('\n').some((l) => MARK.test(l));
  if (bad) { fail = 1; console.log('✗ ' + f + ' فيه علامة تعارض'); } else console.log('✓ ' + f + ' نضيف من علامات التعارض');
}

// إعدادات الدفعة: المفاتيح التلاتة لازم تكون في KNOWN بعد الدمج
const srv = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
const known = (srv.match(/const KNOWN = \[([\s\S]*?)\];/) || [, ''])[1];
for (const k of ['credit_gate_off', 'dwell_fee_invoice', 'paper_bol_fee']) {
  const ok = new RegExp("'" + k + "'").test(known);
  if (!ok) fail = 1;
  console.log((ok ? '✓ ' : '✗ ') + 'KNOWN فيه ' + k);
}

console.log(fail ? '\nFAIL' : '\nOK — الشجرة نضيفة');
process.exit(fail);
