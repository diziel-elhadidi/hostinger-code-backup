#!/usr/bin/env node
// ============================================================================
// tools/verify-items.mjs — الحكم الميكانيكي: أب × إصلاح لكل بند.
//   مدخل TSV: row · code · test_path · fix_commit
//   مخرج TSV: نفس الصفوف + verdict · parent ok/fail · fix ok/fail · sha256 للأبو والإصلاح
//             + سطر ملخص CLOSED/OPEN/NEEDS_DIFFERENT/NO_TEST
//   القواعد: الإصلاح فشل ⇒ OPEN · الأب فشل والإصلاح نجح ⇒ CLOSED · الاتنين نجحوا ⇒ NEEDS_DIFFERENT
//            مسار التيست فاضي/مش موجود ⇒ OPEN — مفيش تيست (من غير تشغيل)
//            كوميت الإصلاح فاضي ⇒ تشغيل على HEAD بس: عدّى ⇒ NEEDS_DIFFERENT، فشل ⇒ OPEN
//   الدرس المحفوظ: عند الرجوع للأب **بنشيل الملفات اللي الإصلاح ضافها** (diff-filter=A)
//   مش المعدّلة بس، وإلا الحكم يطلع غلط (حصل في ٦ بنود).
// ============================================================================
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync, execFileSync } from 'node:child_process';

const ROOT = process.cwd();
const COUNTER = path.join(ROOT, 'tools', 'test-verdict.mjs');
const OUTDIR = process.env.VERIFY_OUTDIR || '/tmp/verify-items';
const args = process.argv.slice(2);
const inFile = args[0];
const outFile = args[1] || path.join(OUTDIR, 'verdict.tsv');
const only = args.includes('--only') ? args[args.indexOf('--only') + 1] : null;
const limit = args.includes('--limit') ? Number(args[args.indexOf('--limit') + 1]) : 0;
const useCounter = !args.includes('--no-counter');
if (!inFile) { console.error('usage: node tools/verify-items.mjs <items.tsv> [out.tsv] [--only CODE] [--limit N] [--no-counter]'); process.exit(2); }
fs.mkdirSync(OUTDIR, { recursive: true });

const ENV = Object.assign({}, process.env, { GITHUB_WORKSPACE: '/workspace', RUNNER_TEMP: '/tmp' });
const git = (a) => { try { return execFileSync('git', a, { cwd: ROOT, encoding: 'utf8' }); } catch (e) { return ''; } };
const files = (c, f) => git(['show', `--diff-filter=${f}`, '--name-only', '--format=', c]).split('\n').map((s) => s.trim()).filter((s) => s && !s.startsWith('test/'));
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');

function runRaw(t) {
  const r = spawnSync('node', [t], { cwd: ROOT, encoding: 'utf8', timeout: 240000, env: ENV });
  const raw = String(r.stdout || '') + String(r.stderr || '');
  const m = raw.match(/النتيجة:\s*نجح\s*(\d+)\s*·\s*فشل\s*(\d+)/);
  const ok = m ? +m[1] : 0, fail = m ? +m[2] : (r.status === 0 ? 0 : 1);
  return { ok, fail, sha: sha(raw), summary: m ? m[0] : '(مفيش ملخص)' };
}
function runCounter(t) {
  if (!useCounter || !fs.existsSync(COUNTER)) return '';
  const r = spawnSync('node', [COUNTER, t], { cwd: ROOT, encoding: 'utf8', timeout: 240000, env: ENV });
  const line = String(r.stdout || '').split('\n').find((l) => l.includes('\t') && l.includes(t));
  if (!line) return '';
  const c = line.split('\t');
  return `${c[7]}(${c[2]}/${c[3]})`;
}

const rows = [];
for (const l of fs.readFileSync(inFile, 'utf8').split('\n')) {
  const c = l.split('\t').map((x) => (x || '').trim());
  if (c.length < 4) continue;
  if (/^(row|رقم)/.test(c[0])) continue;
  rows.push({ row: c[0], code: c[1], test: c[2], fix: c[3] });
}
const out = [['row', 'code', 'test', 'fix', 'verdict', 'parent_ok', 'parent_fail', 'fix_ok', 'fix_fail', 'parent_sha256', 'fix_sha256', 'counter'].join('\t')];
let PROVEN = 0, NEEDS_FIX = 0, NEEDS_PROOF = 0, NOTEST = 0, done = 0;

function work(it) {
  const t = it.test;
  if (!t || !fs.existsSync(path.join(ROOT, t))) return { verdict: 'NEEDS_PROOF', rec: [it.row, it.code, t || '-', it.fix, 'NEEDS_PROOF', '', '', '', '', '', '', 'no test'] };
  const dir = path.join(OUTDIR, 'it-' + String(it.row).replace(/[^\w-]/g, '_'));
  fs.mkdirSync(dir, { recursive: true });
  const added = it.fix ? files(it.fix, 'A') : [];
  const modified = it.fix ? files(it.fix, 'M') : [];
  const stash = [];
  const takeOut = () => { for (const f of added) { const p = path.join(ROOT, f); if (!fs.existsSync(p)) continue; const b = path.join(dir, f.replace(/[\/]/g, '_')); try { fs.copyFileSync(p, b); fs.unlinkSync(p); stash.push([f, b]); } catch (e) { console.error('take ' + f + ': ' + e.message); } } };
  const putBack = () => { for (const [f, b] of stash.splice(0)) { try { fs.mkdirSync(path.dirname(path.join(ROOT, f)), { recursive: true }); fs.copyFileSync(b, path.join(ROOT, f)); } catch (e) { console.error('back ' + f + ': ' + e.message); } } };
  const setFix = () => { if (modified.length) git(['checkout', 'HEAD', '--', ...modified]); putBack(); };
  const setParent = () => { if (modified.length) git(['checkout', `${it.fix}^`, '--', ...modified]); takeOut(); };

  setFix();
  const fx = runRaw(t); const fc = runCounter(t);
  let px = { ok: 0, fail: 0, sha: '' }, pc = '';
  if (it.fix) { setParent(); px = runRaw(t); pc = runCounter(t); }
  setFix();
  const fixOk = fx.fail === 0 && fx.ok > 0;
  let verdict;
  if (!it.fix) verdict = fixOk ? 'NEEDS_PROOF' : 'NEEDS_FIX';
  else if (!fixOk) verdict = 'NEEDS_FIX';
  else if (px.fail === 0 && px.ok > 0) verdict = 'NEEDS_PROOF';
  else verdict = 'PROVEN';
  return { verdict, rec: [it.row, it.code, t, it.fix || '-', verdict, px.ok, px.fail, fx.ok, fx.fail, px.sha, fx.sha, (fc && pc) ? `${fc}/${pc}` : (fc || '')] };
}

for (const it of rows) {
  if (only && it.code !== only) continue;
  if (limit && done >= limit) break;
  done++;
  let res;
  try { res = work(it); } catch (e) { res = { verdict: 'NEEDS_FIX', rec: [it.row, it.code, it.test || '-', it.fix || '-', 'NEEDS_FIX', '', '', '', '', '', '', 'ERR ' + String(e.message).slice(0, 60)] }; }
  finally { git(['checkout', 'HEAD', '--', '.']); }   // تنظيف مضمون بعد كل بند (حتى لو رمى)
  if (res.verdict === 'PROVEN') PROVEN++;
  else if (res.verdict === 'NEEDS_FIX') NEEDS_FIX++;
  else if (res.verdict === 'NEEDS_PROOF') NEEDS_PROOF++;
  if (String(res.rec[11] || '') === 'no test') NOTEST++;
  out.push(res.rec.join('\t'));
  console.error(`${it.code} → ${res.verdict} (أب ${res.rec[5]}/${res.rec[6]} · إصلاح ${res.rec[7]}/${res.rec[8]})`);
}
out.push(`NOT_CODE=0 PROVEN=${PROVEN} NEEDS_PROOF=${NEEDS_PROOF} NEEDS_FIX=${NEEDS_FIX} NOT_BUILT=0 NO_TEST=${NOTEST}`);
fs.mkdirSync(path.dirname(outFile), { recursive: true });
fs.writeFileSync(outFile, out.join('\n') + '\n');
console.log(out[out.length - 1]);
