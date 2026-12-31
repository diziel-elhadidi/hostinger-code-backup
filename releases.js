'use strict';
// releases.js — سجل الإصدارات (بند UJ-IT-7 «النشر والتحديثات»).
//
// الفجوة اللي الملف ده بيسدّها (نص البند في ops/journeys/journeys.json):
//   «مفيش مسار نشر موثق ولا سجل إصدارات» · والشرط اللي بيمنع الإقفال: «الإنتاج يختلف عن التيست».
//
// القاعدة الحاكمة: مفيش «تقريبًا» ومفيش رقم مخزّن.
//   - كل نشرة = صف واحد يتكتب وقت النشر (OP-01 في «قواعد العمل»).
//   - حكم المطابقة إما same أو differs أو unknown — وكل واحدة بسببها مكتوب.
//   - اللي شغّال دلوقتي بيتقرا من <DATA_DIR>/deployed.json لحظة العرض (نفس مصدر شريط الحالة).
//
// التخزين: <DATA_DIR>/releases.jsonl — سطر JSON لكل نشرة.
// ليه ملف مش جدول؟ برود وتيست كل واحد بقاعدة لوحده، فالسجل بتاع كل بيئة لازم يعيش في
// بياناتها هي (زي deployed.json و startup.log)، ومحدش يقرا سجل التانية من غير ما يقيسها.
// الحكم على التطابق بيتسجل وقت النشر من ops/parity-check.sh، والسجل بيعرضه زي ما اتقاس.
const fs = require('node:fs');
const path = require('node:path');
const D = require('./db');

const ENVS = ['prod', 'test'];
const RESULTS = ['ok', 'failed', 'rolled_back'];
const MAX_ROWS = 2000;          // سقف الملف — الأقدم بيتشال، والسجل مش أرشيف
const SHA_RE = /^[0-9a-f]{7,40}$/i;

const file = () => path.join(D.DATA_DIR, 'releases.jsonl');
const sha7 = (s) => { const v = String(s == null ? '' : s).trim().toLowerCase(); return SHA_RE.test(v) ? v.slice(0, 7) : null; };
const norm = (s) => String(s == null ? '' : s).trim();

function readAll() {
  let raw = '';
  try { raw = fs.readFileSync(file(), 'utf8'); } catch (e) { return { rows: [], bad: 0, missing: true }; }
  const rows = []; let bad = 0;
  for (const line of raw.split('\n')) {
    const t = line.trim();
    if (!t) continue;
    let o = null;
    try { o = JSON.parse(t); } catch (e) { bad++; continue; }
    if (!o || typeof o !== 'object' || !o.env || !o.commit) { bad++; continue; }
    rows.push(o);
  }
  return { rows, bad, missing: false };
}

function list(opt) {
  const o = opt || {};
  const env = norm(o.env).toLowerCase();
  const limit = Math.max(1, Math.min(500, Number(o.limit) || 50));
  const all = readAll();
  let rows = all.rows;
  if (env) rows = rows.filter((r) => r.env === env);
  rows = rows.slice().sort((a, b) => String(b.deployed_at || '').localeCompare(String(a.deployed_at || '')));
  return { rows: rows.slice(0, limit), total: rows.length, bad_lines: all.bad, missing: all.missing };
}

function latest(env) {
  const r = list({ env, limit: 1 });
  return r.rows[0] || null;
}

// append: بترفض الصف الغلط بصوت عالي — مش بتخمّن ومش بتصلّح
function append(row) {
  const r = row || {};
  const env = norm(r.env).toLowerCase();
  if (ENVS.indexOf(env) < 0) return { ok: false, why: 'env لازم يكون prod أو test' };
  const commit = norm(r.commit).toLowerCase();
  if (!SHA_RE.test(commit)) return { ok: false, why: 'commit لازم يكون sha من ٧ لـ٤٠ حرف hex' };
  const base = norm(r.base).toLowerCase();
  if (base && !SHA_RE.test(base)) return { ok: false, why: 'base لازم يكون sha أو فاضي' };
  const result = norm(r.result).toLowerCase() || 'ok';
  if (RESULTS.indexOf(result) < 0) return { ok: false, why: 'result لازم ok أو failed أو rolled_back' };
  const deployedAt = norm(r.deployed_at) || new Date().toISOString();
  if (Number.isNaN(Date.parse(deployedAt))) return { ok: false, why: 'deployed_at مش تاريخ' };
  const filesN = r.files == null || r.files === '' ? null : Number(r.files);
  if (filesN != null && (!Number.isFinite(filesN) || filesN < 0)) return { ok: false, why: 'files لازم رقم موجب' };
  const parityIn = r.parity && typeof r.parity === 'object' ? r.parity : null;
  if (parityIn && ['same', 'differs', 'unknown'].indexOf(norm(parityIn.verdict).toLowerCase()) < 0) {
    return { ok: false, why: 'parity.verdict لازم same أو differs أو unknown' };
  }

  const cur = readAll();
  const dup = cur.rows.find((x) => x.env === env && sha7(x.commit) === sha7(commit) && String(x.deployed_at) === deployedAt);
  if (dup) return { ok: true, duplicate: true, row: dup };

  const out = {
    env,
    commit,
    base: base || null,
    branch: norm(r.branch) || null,
    files: filesN,
    gates: norm(r.gates) || null,
    approved_by: norm(r.approved_by) || null,
    result,
    parity: parityIn ? {
      verdict: norm(parityIn.verdict).toLowerCase(),
      prod: sha7(parityIn.prod),
      test: sha7(parityIn.test),
      release: sha7(parityIn.release),
      note: norm(parityIn.note) || null,
    } : null,
    note: norm(r.note) || null,
    by: norm(r.by) || null,
    deployed_at: deployedAt,
    recorded_at: new Date().toISOString(),
  };

  const f = file();
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.appendFileSync(f, JSON.stringify(out) + '\n');
  // سقف الملف: إعادة كتابة بالآخر MAX_ROWS بس (الكتابة ذرّية عبر ملف مؤقت)
  if (cur.rows.length + 1 > MAX_ROWS) {
    const keep = cur.rows.concat([out]).slice(-MAX_ROWS);
    const tmp = f + '.tmp';
    fs.writeFileSync(tmp, keep.map((x) => JSON.stringify(x)).join('\n') + '\n');
    fs.renameSync(tmp, f);
  }
  return { ok: true, row: out, total: cur.rows.length + 1 };
}

// parity: دالة صافية — بتقارن الكوميتات اللي اتقالت، ومابتقرأش حاجة من عندها
function parity(input) {
  const i = input || {};
  const p = sha7(i.prod), t = sha7(i.test), r = sha7(i.release);
  if (!p || !t) {
    return { verdict: 'unknown', why: 'محتاج كوميت برود وكوميت التيست عشان يتحكم', prod: p, test: t, release: r };
  }
  const same = p === t;
  return {
    verdict: same ? 'same' : 'differs',
    why: same ? null : 'برود على كوميت والتيست على كوميت تاني',
    prod: p,
    test: t,
    release: r,
    prod_vs_release: r ? (p === r ? 'same' : 'differs') : 'unknown',
    test_vs_release: r ? (t === r ? 'same' : 'differs') : 'unknown',
  };
}

// strip: اللي الشاشة بتعرضه — كله محسوب لحظة الطلب
function strip(opt) {
  const o = opt || {};
  const env = norm(o.env).toLowerCase() || norm(process.env.DZ_ENV).toLowerCase() || null;
  const rows = list({ env: env || '', limit: o.limit });
  const last = rows.rows[0] || null;

  let live = null;
  try {
    const dp = require('./deployed').read(D);
    live = { commit: dp.commit || null, at: dp.at || null, live: !!dp.live, files: (dp.files || []).length, why: dp.why || null };
  } catch (e) {
    live = { commit: null, at: null, live: false, files: 0, why: 'مقدرتش أقرا deployed.json: ' + String((e && e.message) || e).slice(0, 120) };
  }

  // انحراف: الشجرة الحية على كوميت مش هو آخر كوميت مسجّل ⇒ فيه نشرة مش متسجلة
  let drift = { drifted: null, why: null };
  if (!live.commit) drift = { drifted: null, why: 'كوميت الشجرة الحية مش متاح' };
  else if (!last) drift = { drifted: null, why: 'مفيش نشرة مسجّلة للبيئة دي' };
  else if (sha7(live.commit) !== sha7(last.commit)) drift = { drifted: true, why: 'الشجرة الحية على ' + sha7(live.commit) + ' وآخر نشرة مسجّلة على ' + sha7(last.commit) };
  else drift = { drifted: false, why: null };

  return {
    at: new Date().toISOString(),
    env,
    live,
    latest: last,
    drift,
    parity: last && last.parity ? last.parity : { verdict: 'unknown', why: 'مفيش حكم مطابقة مسجّل مع آخر نشرة' },
    count: rows.total,
    bad_lines: rows.bad_lines,
    rows: rows.rows,
  };
}

module.exports = { ENVS, RESULTS, MAX_ROWS, file, sha7, readAll, append, list, latest, parity, strip };
