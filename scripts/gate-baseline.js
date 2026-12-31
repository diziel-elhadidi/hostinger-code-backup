#!/usr/bin/env node
'use strict';
// gate-baseline.js — قرار بوابة الرفعة مقابل البيزلاين.
// قرار محمد 2026-12-22: البوابة تمنع «الفشل الجديد»، مش الفشل الموجود على برود.
// البيزلاين: ops/baseline/prod-<sha>.txt — سطر لكل ملف فاشل على الكود اللي على برود،
// وأول سطر فيه: # baseline_sha=<sha>.
// القاعدة (fail closed): مفيش بيزلاين، أو فاضي، أو sha مش مطابق = رفض. وملف فاشل مش في
// البيزلاين = رفض. وعدد الفاشل لازم يقلّ عن البيزلاين، مش يساويه.
const fs = require('node:fs');

const TEST_FILE_RE = /\.(test|check)\.(js|cjs)$/;

function parseBaseline(text) {
  const out = { sha: null, files: [], badLines: 0 };
  for (const raw of String(text == null ? '' : text).split('\n')) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith('#')) {
      const m = /^#\s*baseline_sha\s*=\s*([0-9a-f]{7,40})\s*$/i.exec(line);
      if (m) out.sha = m[1].toLowerCase();
      continue;
    }
    if (!TEST_FILE_RE.test(line)) { out.badLines++; continue; }
    out.files.push(line);
  }
  out.files = Array.from(new Set(out.files)).sort();
  return out;
}

// سطور جدول run-all: `OK    uj-x.test.js ✓3 ✗0` · `FAIL  y.test.cjs ✓1 ✗2` · `SKIP  z.test.js ✓0 ✗0`
function parseRows(logText) {
  const rows = [];
  for (const raw of String(logText == null ? '' : logText).split('\n')) {
    const line = raw.trim();
    const m = /^(OK|FAIL|SKIP)\s+(\S+\.(?:test|check)\.(?:js|cjs))(\s|$)/.exec(line);
    if (m) rows.push({ status: m[1], file: m[2] });
  }
  return rows;
}

function shaMatches(a, b) {
  const x = String(a || '').toLowerCase(); const y = String(b || '').toLowerCase();
  if (!x || !y) return false;
  if (!/^[0-9a-f]{7,40}$/.test(x) || !/^[0-9a-f]{7,40}$/.test(y)) return false;
  const n = Math.min(x.length, y.length, 12);
  return x.slice(0, n) === y.slice(0, n);
}

// القرار. بيرجّع كائن مفصّل؛ مابيرميش.
function decide(opts) {
  const o = opts || {};
  const baselineText = o.baselineText;
  const logText = o.logText;
  const expectSha = o.expectSha || null;

  const base = parseBaseline(baselineText);
  const rows = parseRows(logText);
  const failed = rows.filter((r) => r.status === 'FAIL').map((r) => r.file).sort();
  const okFiles = new Set(rows.filter((r) => r.status === 'OK').map((r) => r.file));
  const skipped = rows.filter((r) => r.status === 'SKIP').map((r) => r.file);

  const res = {
    ok: false, reason: '', detail: '',
    baseline_sha: base.sha, baseline_files: base.files.length, baseline_bad_lines: base.badLines,
    candidate_failed: failed.length, candidate_ok: okFiles.size, candidate_skipped: skipped.length,
    new_failures: [], fixed: [], still_failing: [],
  };

  if (baselineText == null || String(baselineText).trim() === '') {
    res.reason = 'baseline_missing'; res.detail = 'ملف البيزلاين مش موجود أو فاضي'; return res;
  }
  if (base.files.length === 0) {
    res.reason = 'baseline_empty'; res.detail = 'ملف البيزلاين مفيهوش ولا اسم ملف فاشل'; return res;
  }
  if (!base.sha) {
    res.reason = 'baseline_no_sha'; res.detail = 'ملف البيزلاين مفيهوش سطر # baseline_sha=<sha>'; return res;
  }
  if (!expectSha) {
    res.reason = 'no_expected_sha'; res.detail = 'مش قادر أحدد الكوميت اللي على برود (هيلث مش متاح) — رفض'; return res;
  }
  if (!shaMatches(base.sha, expectSha)) {
    res.reason = 'baseline_sha_mismatch';
    res.detail = 'بيزلاين ' + base.sha + ' مش مطابق للكوميت اللي على برود ' + expectSha;
    return res;
  }
  if (rows.length === 0) {
    res.reason = 'no_rows'; res.detail = 'مفيش صفوف نتائج في لوج السويب — صفر فحص مش دليل'; return res;
  }

  const baseSet = new Set(base.files);
  const failSet = new Set(failed);
  res.new_failures = failed.filter((f) => !baseSet.has(f));
  res.fixed = base.files.filter((f) => okFiles.has(f));
  res.still_failing = base.files.filter((f) => failSet.has(f));

  if (res.new_failures.length) {
    res.reason = 'new_failures';
    res.detail = 'فيه ' + res.new_failures.length + ' ملف فاشل مش في البيزلاين';
    return res;
  }
  if (res.candidate_failed >= res.baseline_files) {
    res.reason = 'not_lower';
    res.detail = 'عدد الفاشل ' + res.candidate_failed + ' مش أقل من البيزلاين ' + res.baseline_files;
    return res;
  }
  res.ok = true; res.reason = 'pass';
  res.detail = 'مفيش فشل جديد، والعدد نزل من ' + res.baseline_files + ' لـ' + res.candidate_failed;
  return res;
}

function reportLines(r) {
  const lines = [];
  lines.push('BASELINE sha=' + (r.baseline_sha || '—') + ' files=' + r.baseline_files);
  lines.push('CANDIDATE failed=' + r.candidate_failed);
  lines.push('NEW=[' + r.new_failures.join(' ') + ']');
  lines.push('FIXED=[' + r.fixed.join(' ') + ']');
  lines.push('DECISION ' + (r.ok ? 'PASS' : 'REFUSE') + ' reason=' + r.reason + ' — ' + r.detail);
  return lines;
}

// سطر الأمر في approved-orders.txt: `149|74ceb19f|2026-12-22|ملاحظة`
function parseOrderLines(text) {
  const out = [];
  for (const raw of String(text == null ? '' : text).split('\n')) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const f = line.split('|');
    if (f.length < 2) continue;
    const n = Number(String(f[0]).trim());
    if (!Number.isInteger(n)) continue;
    out.push({ order: n, sha: String(f[1] || '').trim(), raw: line });
  }
  return out;
}

// 2026-12-22 (main): البوابة القديمة كانت بتقرا رقم الأمر بس ومش بتقرا الـsha، فممكن تنشر
// كوميت غير اللي اتوافق عليه والرقم يبان صح. الشيك ده يقفل الثغرة: سطر الأمر لازم يطابق الكود اللي بيتفحص.
function decideOrder(opts) {
  const o = opts || {};
  const res = { ok: false, reason: '', detail: '', order: o.order == null ? null : String(o.order), order_sha: null, code_sha: String(o.codeSha || ''), line: null };
  if (o.orderText == null) { res.reason = 'order_file_missing'; res.detail = 'ملف الأوامر المعتمدة مش موجود'; return res; }
  if (o.order == null || String(o.order).trim() === '') { res.reason = 'order_missing'; res.detail = 'DEPLOY_ORDER مش متحدد — مفيش أمر يتطابق معاه'; return res; }
  const want = Number(String(o.order).trim());
  if (!Number.isInteger(want)) { res.reason = 'order_missing'; res.detail = 'رقم الأمر مش رقم: ' + o.order; return res; }
  const lines = parseOrderLines(o.orderText);
  const hit = lines.find((l) => l.order === want);
  if (!hit) { res.reason = 'order_not_found'; res.detail = 'أمر-' + want + ' مش في ملف الأوامر المعتمدة'; return res; }
  res.line = hit.raw; res.order_sha = hit.sha;
  if (!/^[0-9a-f]{7,40}$/i.test(hit.sha)) { res.reason = 'order_line_bad'; res.detail = 'الخانة التانية في سطر الأمر مش sha: ' + (hit.sha || '(فاضية)'); return res; }
  if (!res.code_sha) { res.reason = 'no_code_sha'; res.detail = 'مش قادر أقرا كوميت الكود اللي بيتفحص'; return res; }
  if (!shaMatches(hit.sha, res.code_sha)) {
    res.reason = 'order_sha_mismatch';
    res.detail = 'سطر الأمر بيقول ' + hit.sha + ' والكود اللي بيتفحص ' + res.code_sha;
    return res;
  }
  res.ok = true; res.reason = 'pass'; res.detail = 'سطر الأمر مطابق للكود اللي بيتفحص';
  return res;
}

function orderReportLines(r) {
  return [
    'ORDER line=' + (r.line || '—'),
    'CODE_HEAD=' + (r.code_sha || '—'),
    'DECISION ' + (r.ok ? 'PASS' : 'REFUSE') + ' reason=' + r.reason + ' — ' + r.detail,
  ];
}

function readMaybe(p) {
  try { return fs.readFileSync(p, 'utf8'); } catch (e) { return null; }
}

function main(argv) {
  const arg = (name) => {
    const i = argv.indexOf('--' + name);
    return i >= 0 ? argv[i + 1] : null;
  };
  if (argv.includes('--order-check')) {
    const r = decideOrder({
      orderText: arg('order-file') ? readMaybe(arg('order-file')) : null,
      order: arg('order'),
      codeSha: arg('code-sha'),
    });
    if (argv.includes('--json')) console.log(JSON.stringify(r));
    else for (const l of orderReportLines(r)) console.log(l);
    process.exit(r.ok ? 0 : 1);
  }
  const baselinePath = arg('baseline');
  const logPath = arg('log');
  const expectSha = arg('expect-sha');
  const r = decide({
    baselineText: baselinePath ? readMaybe(baselinePath) : null,
    logText: logPath ? readMaybe(logPath) : null,
    expectSha,
  });
  if (argv.includes('--json')) { console.log(JSON.stringify(r)); }
  else { for (const l of reportLines(r)) console.log(l); }
  process.exit(r.ok ? 0 : 1);
}

module.exports = { decide, parseBaseline, parseRows, reportLines, shaMatches, decideOrder, parseOrderLines, orderReportLines };

if (require.main === module) main(process.argv.slice(2));
