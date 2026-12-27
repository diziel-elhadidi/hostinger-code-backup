#!/usr/bin/env node
// tools/test-verdict.mjs — العدّاد الرسمي الوحيد لتيستات الديزل (قاعدة محمد ١، ٢٧ ديسمبر ٢٠٢٦).
// المصدر: نتيجة منظمة — exit code + signal + سطر الملخص — مش بحث في نص المخرجات.
// مدموج: منطق النشر (ملخص منظم + تطابق نجاح+فشل=الإجمالي) + منطق التيست (إشارة القتل · exit 2 بلا SKIP · استثناء غير ملتقط = FAIL).
//   node tools/test-verdict.mjs test/foo.test.js [...] [--timeout 90] [--cwd DIR]
// عقد البيئة (أمر main ٢٧ ديسمبر ٢٠٢٦) — كل وكيل بيشغّل بنفس الإعداد بالحرف، وإلا الأرقام مش بتتقارن:
//   GITHUB_WORKSPACE=/workspace RUNNER_TEMP=/tmp
//   DZ_ENVGUARD_CI=1 — بس على رنر CI حقيقي (كود تحت /home/runner/work/). العدّاد مايظبطهوش لوحده لأنه
//   بيطلب استثناء CI من envguard.js:173 اللي بيرفضه بره مسار الرنر، والملفات اللي بتعدّي بالمسار العادي
//   (كود وبيانات جوه test.diziel.app) بتقع بسببه — مقاس: paysched-total-base-1225 (exit 1 مع المتغير، 0 بدونه).
// العدّاد بيظبط GITHUB_WORKSPACE وRUNNER_TEMP لو ناقصين، وبيحذّر لو DZ_ENVGUARD_CI مش ١.
'use strict';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { createRequire } from 'node:module';
import { rmSync as _rm } from 'node:fs';
// عزل الحالة (أمر main ٢٧ ديسمبر ٢٠٢٦): كل ملف بياخد دريل نضيف كـDATA_DIR — نفس قاعدة run-all.js —
// عشان ملف بيسيب أثر (زي uj-haz-02) مايلوّثش اللي بعده. مفيش .drill مشترك.
const _req = createRequire(import.meta.url);
const _drill = (() => { try { return _req(path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'test', '_drill.js')); } catch (e) { return null; } })();
export function freshDataDir(tag) { try { return _drill ? _drill.mk(tag || 'tv') : null; } catch (e) { return null; } }

// ENV-CONTRACT — الأرقام بتتقارن بين وكلاء، فالبيئة بتتظبط هنا مرة واحدة بدل ما كل وكيل يفتكر واحد منهم.
export const ENV_CONTRACT = Object.freeze({ GITHUB_WORKSPACE: '/workspace', RUNNER_TEMP: '/tmp' });
export const ENV_DEFAULTED = [];
for (const k of Object.keys(ENV_CONTRACT)) {
  if (!String(process.env[k] || '').trim()) { process.env[k] = ENV_CONTRACT[k]; ENV_DEFAULTED.push(k); }
}
export const ENV_COMPARABLE = String(process.env.DZ_ENVGUARD_CI || '').trim() === '1';
// تحذير المقارنة بيطلع بس لما الحارس يمنع ملف فعلًا — مش لمجرد إن المتغير مش متظبط (تظبيطه هو اللي بيكسر بره الرنر).
export const GUARD_MARKERS = [/ENV GUARD[^\n]*allowed=false/, /استثناء CI اتطلب بره الـrunner/, /ENV GUARD:/];
export function guardBlocked(out) { const s = String(out || ''); return GUARD_MARKERS.some((re) => re.test(s)); }

const stripAnsi = (s) => String(s).replace(/\x1b\[[0-9;]*m/g, '');

export function parseSummary(out) {
  const lines = stripAnsi(out).split('\n').map((l) => l.trim()).filter(Boolean);
  for (let i = lines.length - 1; i >= 0 && i >= lines.length - 40; i--) {
    const raw = lines[i];
    let m = raw.match(/^(PASSED|FAILED)\s*[—\-:]*\s*✓\s*(\d+)\s*✗\s*(\d+)/);
    if (m) return { kind: m[1] === 'PASSED' ? 'PASS' : 'FAIL', ok: +m[2], fail: +m[3], total: +m[2] + +m[3], raw };
    m = raw.match(/^(PASSED|FAILED)\s+\S+\s*[—\-:]*\s*(\d+)\s*\/\s*(\d+)/);
    if (m) { const bad = +m[2], tot = +m[3]; return { kind: m[1] === 'PASSED' ? 'PASS' : 'FAIL', ok: tot - bad, fail: bad, total: tot, raw }; }
    m = raw.match(/نجح\s*(\d+)\s*[·,]\s*فشل\s*(\d+)/);
    if (m) return { kind: +m[2] === 0 ? 'PASS' : 'FAIL', ok: +m[1], fail: +m[2], total: +m[1] + +m[2], raw };
    m = raw.match(/النتيجة:\s*(\d+)\s*✓\s*\/\s*(\d+)\s*✗/);
    if (m) return { kind: +m[2] === 0 ? 'PASS' : 'FAIL', ok: +m[1], fail: +m[2], total: +m[1] + +m[2], raw };
    m = raw.match(/^(\d+)\s*✓\s*\/\s*(\d+)\s*✗/);
    if (m) return { kind: +m[2] === 0 ? 'PASS' : 'FAIL', ok: +m[1], fail: +m[2], total: +m[1] + +m[2], raw };
    m = raw.match(/^(\d+)\s*✓\s*(\d+)\s*✗/);
    if (m) return { kind: +m[2] === 0 ? 'PASS' : 'FAIL', ok: +m[1], fail: +m[2], total: +m[1] + +m[2], raw };
    m = raw.match(/^(\d+)\s*\/\s*(\d+)\s+ok\b/i);
    if (m) return { kind: +m[1] === +m[2] ? 'PASS' : 'FAIL', ok: +m[1], fail: +m[2] - +m[1], total: +m[2], raw };
    m = raw.match(/^OK\s+(\d+)\s*\/\s*(\d+)\s*$/);
    if (m) return { kind: +m[1] === +m[2] ? 'PASS' : 'FAIL', ok: +m[1], fail: +m[2] - +m[1], total: +m[2], raw };
    m = raw.match(/^(PASSED|FAILED)\s*—\s*$/);
    if (m) return { kind: m[1] === 'PASSED' ? 'PASS' : 'FAIL', ok: null, fail: null, total: null, raw };
    m = raw.match(/^(OK)\s+\S+\s*[—\-:]*\s*(\d+)\s*\/\s*(\d+)/);
    if (m) return { kind: +m[2] === +m[3] ? 'PASS' : 'FAIL', ok: +m[2], fail: +m[3] - +m[2], total: +m[3], raw };
    if (/^ALL PASS\b/.test(raw)) return { kind: 'PASS', ok: null, fail: 0, total: null, raw };
    if (/^ALL OK\b/.test(raw) || /^OK\b/.test(raw)) return { kind: 'PASS', ok: null, fail: 0, total: null, raw };
    if (/^(SKIPPED|SKIP)\b/.test(raw)) return { kind: 'SKIP', ok: 0, fail: 0, total: null, raw };
  }
  return null;
}

export function countChecks(out) {
  return stripAnsi(out).split('\n').filter((l) => /^\s*(✓|✗|ok\b|not ok\b|x\s|PASS\b|FAIL\b)/.test(l)).length;
}

export function verdictFrom(file, status, signal, out) {
  const sum = parseSummary(out);
  const killed = !!(signal) || status === null || status === undefined;
  const exit = killed ? 'TIMEOUT' : String(status);
  let ok = sum && sum.ok != null ? sum.ok : '';
  let fail = sum && sum.fail != null ? sum.fail : '';
  let total = sum && sum.total != null ? sum.total : '';
  let crash = 0, skip = 0, verdict;
  const checks = countChecks(out);
  if (killed) { crash = 1; verdict = 'CRASH'; }
  else if (status === 2 && (/^\s*SKIP\b/m.test(out) || (sum && sum.kind === 'SKIP'))) { skip = 1; verdict = 'SKIP'; }
  // قاعدة محمد: FAIL يغلب SKIP — سطر SKIP في ملف خرج بكود فشل مايقلبش الحكم SKIP
  else if (sum && sum.kind === 'SKIP' && (status === 0 || status === 2)) { skip = 1; verdict = 'SKIP'; }
  else if (status === 2) { crash = 1; verdict = 'CRASH'; }
  else if (sum) {
    const badTotal = total !== '' && ok !== '' && (+ok + +fail) !== +total;
    if (badTotal) verdict = 'INVALID';
    else if (status === 0 && sum.kind === 'FAIL') verdict = 'INVALID';
    else if (status !== 0 && sum.kind === 'PASS') verdict = 'INVALID';
    else verdict = sum.kind === 'SKIP' ? ((status === 0 || status === 2) ? 'SKIP' : 'FAIL') : sum.kind;
  }
  else if (status === 0) {
    if (total === '') total = checks;
    verdict = checks > 0 ? 'PASS-BY-EXIT' : 'EMPTY-PASS';
  }
  else verdict = 'FAIL';
  const raw = (sum ? sum.raw : '').replace(/\t/g, ' ').slice(0, 200);
  // الحارس «منع» الملف بس لو الملف فشل/انهار وفيه أثر رفض — مش لما التيست نفسه بيعرض رسالة الحارس وهو ناجح.
  const guard = (verdict === 'FAIL' || verdict === 'CRASH') && guardBlocked(out) ? 1 : 0;
  return { file, exit, ok, fail, crash, skip, total, verdict, raw, signal: signal || '', guard };
}

export const HEADER = ['file', 'exit', 'ok', 'fail', 'crash', 'skip', 'total', 'verdict', 'raw_summary', 'signal'].join('\t');

export function tsvRow(v) {
  return [v.file, v.exit, v.ok, v.fail, v.crash, v.skip, v.total, v.verdict, v.raw, v.signal].join('\t');
}

export function runFile(file, opts) {
  const o = opts || {};
  // دريل نضيف لكل ملف: الحالة اللي بيسيبها ملف مابتوصّلش للي بعده.
  const own = !o.dataDir;
  const dir = o.dataDir || freshDataDir('tv');
  const env = Object.assign({}, process.env);
  if (dir) env.DATA_DIR = dir;
  let r;
  try {
    r = spawnSync(process.execPath, [file], {
      cwd: o.cwd || process.cwd(),
      encoding: 'utf8',
      timeout: o.timeout || 90000,
      maxBuffer: 64 * 1024 * 1024,
      env,
    });
  } finally {
    if (own && dir && String(process.env.TV_KEEP_DATA_DIR || '') !== '1') { try { _rm(dir, { recursive: true, force: true }); } catch (e) { } }
  }
  const out = stripAnsi((r.stdout || '') + '\n' + (r.stderr || ''));
  const v = verdictFrom(file, r.status, r.signal, out);
  if (dir) v.data_dir = dir;
  return v;
}

import { readFileSync } from 'node:fs';

const argv = process.argv.slice(2);
const files = argv.filter((a) => !a.startsWith('--') && /\.(m?js|cjs|sh)$/.test(a));
const opt = (name, dflt) => { const i = argv.indexOf('--' + name); return i >= 0 && argv[i + 1] ? argv[i + 1] : dflt; };
const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname);

function guardWarn(rows) {
  const g = rows.filter((r) => r.guard);
  if (g.length) console.error('WARN NOT_COMPARABLE — env guard refused ' + g.length + ' file(s): ' + g.map((r) => r.file).join(', ') + ' — those verdicts measure the guard, not the code.');
}
function totalsLine(rows) {
  const c = {};
  for (const r of rows) c[r.verdict] = (c[r.verdict] || 0) + 1;
  return 'TOTALS pass=' + (c.PASS || 0) + ' pass_by_exit=' + (c['PASS-BY-EXIT'] || 0) + ' fail=' + (c.FAIL || 0)
    + ' crash=' + (c.CRASH || 0) + ' skip=' + (c.SKIP || 0) + ' invalid=' + (c.INVALID || 0) + ' empty_pass=' + (c['EMPTY-PASS'] || 0) + ' env_guard=' + (rows.some((r) => r.guard) ? 'blocked' : (ENV_COMPARABLE ? 'ci' : 'normal'));
}

if (isMain) {
  if (argv.includes('--classify-stdin')) {
    const lines = readFileSync(0, 'utf8').split('\n').filter((l) => l.trim());
    const rows = lines.map((l) => { const o = JSON.parse(l); return verdictFrom(o.file, o.exit, o.signal || null, o.stdout || ''); });
    console.log(HEADER);
    for (const r of rows) console.log(tsvRow(r));
    guardWarn(rows);
    console.error(totalsLine(rows));
    process.exit(0);
  }
  if (!files.length) { console.error('usage: node tools/test-verdict.mjs <testfile> [...] [--timeout 90] [--cwd DIR] | --classify-stdin' + '  (env: GITHUB_WORKSPACE=/workspace RUNNER_TEMP=/tmp DZ_ENVGUARD_CI=1)'); process.exit(2); }
  const cwd = path.resolve(opt('cwd', process.cwd()));
  const timeout = Number(opt('timeout', 90)) * 1000;
  const rows = files.map((f) => runFile(f, { cwd, timeout }));
  console.log(HEADER);
  for (const r of rows) console.log(tsvRow(r));
  guardWarn(rows);
  console.error(totalsLine(rows));
  process.exit(0);
}
