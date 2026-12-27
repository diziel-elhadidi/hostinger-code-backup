'use strict';
// tools/verify-counter.cjs — العدّاد الوحيد المعتمد (قواعد محمد ٢٧ ديسمبر ٩:٥٧ص)
// القاعدة ١: العدّاد بيعدّ من نتيجة التيست المنظمة: exit code (+ سطر SKIP الصريح)، مش من نص علامات النجاح والفشل.
// السبب: التيست ممكن يطبع صفر فشل وهو ناجح، أو يطبع نجاح كتير وهو كراش — النص مش دليل.
// التصنيف: 0 = PASS · 1 = FAIL · 2 مع سطر SKIP = SKIP · أي حاجة تانية = CRASH (وبيتحسب فشل).
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

function classify(code, out, signal) {
  if (code === 0) return 'PASS';
  if (code === 1) return 'FAIL';                       // فشل عادي، وكمان استثناء غير ملتقط (Node بيخرج ١)
  if (code === 2 && /^\s*SKIP/m.test(String(out || ''))) return 'SKIP';
  if (code === null || code === undefined || signal) return 'CRASH';   // إشارة قتل/تايم أوت
  return 'CRASH';
}

function runOne(file, opts) {
  const dd = fs.mkdtempSync(path.join(os.tmpdir(), 'dz-count-'));
  const r = spawnSync(process.execPath, [file], {
    cwd: (opts && opts.cwd) || process.cwd(),
    encoding: 'utf8',
    timeout: (opts && opts.timeout) || 180000,
    env: Object.assign({}, process.env, { DATA_DIR: dd }),
  });
  try { fs.rmSync(dd, { recursive: true, force: true }); } catch (e) { }
  const out = String((r.stdout || '') + (r.stderr || ''));
  const code = (r.status === null) ? null : r.status;
  return { file, exit: code, signal: r.signal || null, verdict: classify(code, out, r.signal), out };
}

function runSet(files, opts) { return files.map((f) => { const x = runOne(f, opts); delete x.out; return x; }); }

function compare(a, b) {
  const m = new Map(b.map((x) => [x.file, x.verdict]));
  const diffs = a.filter((x) => m.get(x.file) !== x.verdict).map((x) => ({ file: x.file, run1: x.verdict, run2: m.get(x.file) }));
  return { identical: diffs.length === 0, diffs };
}

function summarize(rows) {
  const c = { PASS: 0, FAIL: 0, SKIP: 0, CRASH: 0 };
  for (const r of rows) c[r.verdict]++;
  return { files: rows.length, pass: c.PASS, fail: c.FAIL + c.CRASH, skip: c.SKIP, crashed: c.CRASH };
}

module.exports = { classify, runOne, runSet, compare, summarize };

if (require.main === module) {
  const args = process.argv.slice(2);
  const twice = args.includes('--twice');
  const files = args.filter((a) => !a.startsWith('--'));
  const r1 = runSet(files);
  const out = { runs: twice ? 2 : 1, run1: r1, summary1: summarize(r1) };
  if (twice) { const r2 = runSet(files); out.run2 = r2; out.summary2 = summarize(r2); out.same = compare(r1, r2); }
  console.log(JSON.stringify(out, null, 2));
  const bad = out.summary1.fail > 0 || (out.same && !out.same.identical);
  process.exit(bad ? 1 : 0);
}
