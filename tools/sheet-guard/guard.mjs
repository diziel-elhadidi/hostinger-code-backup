#!/usr/bin/env node
// tools/sheet-guard/guard.mjs — حارس الشيت (بند UJ-CI-03)
//
// ليه الحارس ده موجود:
//   كان في صفوف في الشيت مكتوب عليها «مقفول» أو «على برود» والدليل بتاعها كلام
//   زي «الصفحة بتفتح» أو اسم ملف كود — مش أمر اشتغل وطلع نتيجة. الحارس ده بيمنع
//   إن صف يوصل لحالة متقدمة من غير تيست مسمّى موجود في الشجرة وبيعدّي فعلًا.
//
// القواعد:
//   ١) الحالة لازم تكون من القايمة السبعة في config.json. أي قيمة تانية = فشل.
//   ٢) «مقفول» / «على برود» / «مرفوع على فرع»:
//        - عمود «الدليل» لازم يسمّي ملف تيست (test/*.test.js · *.test.cjs · *.check.cjs · *.test.sh)
//          موجود في الشجرة. اسم بلا مسار بيتحل على أساس اسم الملف (basename) لو فريد
//          وبس لو الخلية فيها كلمة دالة على تيست (تيست/فحص/حارس/test/spec).
//        - التيست ده لازم يعدّي (وضع --run-tests). فشل/خطأ/حجب = فشل الصف.
//   ٣) «مستبعد» / «موقوف»: لازم سبب مكتوب في عمود الملاحظات (أو «آخر حركة» لو
//        مفيش عمود ملاحظات) بطول >= minReasonChars.
//
// التشغيل:
//   node tools/sheet-guard/guard.mjs                       # من الشيت بمفتاح SHEET_API_KEY
//   node tools/sheet-guard/guard.mjs --from-json snap.json  # من لقطة محفوظة (بلا شبكة)
//   node tools/sheet-guard/guard.mjs --run-tests            # بيشغّل التيستات المذكورة
//   node tools/sheet-guard/guard.mjs --strict               # يفشل البناء (افتراضيًا تحذيري)
//
// الخروج: 0 تحذيري (افتراضي) · 1 لو --strict وفيه فشل · 2 خطأ استخدام/إعداد.
'use strict';

import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import sa from './sa.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const CFG_PATH = path.join(HERE, 'config.json');

const REASON_LABEL = {
  status_unknown: 'حالة مش من القايمة السبعة',
  status_empty: 'صف بلا حالة',
  no_evidence: 'مفيش دليل',
  no_test_ref: 'الدليل بلا تيست',
  test_missing: 'التيست المذكور مش موجود',
  test_failed: 'التيست فاشل',
  test_error: 'التيست مشتغلش',
  test_skipped: 'التيست محجوب (SKIP)',
  test_unverified: 'التيست مااتشغّلش (ميزانية/وضع سريع)',
  reason_missing: 'مستبعد/موقوف بلا سبب مكتوب',
  duplicate_id: 'معرّف مكرر'
};

// ---------- أدوات ----------
function parseArgs(argv) {
  const o = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) { o._.push(a); continue; }
    let k = a.slice(2);
    let v = true;
    if (k.startsWith('no-')) { k = k.slice(3); v = false; }
    else {
      const next = argv[i + 1];
      if (next !== undefined && !next.startsWith('--')) { v = next; i++; }
    }
    if (k === 'header' && o.header !== undefined) {
      o.header = [].concat(o.header, v);
    } else o[k] = v;
  }
  return o;
}

const AR = parseArgs(process.argv.slice(2));

function norm(s) {
  return String(s ?? '')
    .replace(/\u0640/g, '')
    .replace(/[\u200e\u200f\u202a-\u202e]/g, '')
    .replace(/[–—−]/g, '-')
    .replace(/\u00a0/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function loadConfig() {
  const cfg = JSON.parse(fs.readFileSync(CFG_PATH, 'utf8'));
  cfg._allowed = new Set(cfg.allowedStatuses.map(norm));
  cfg._aliases = new Map(Object.entries(cfg.statusAliases || {}).map(([k, v]) => [norm(k), norm(v)]));
  cfg._proof = new Set((cfg.proofStatuses || []).map(norm));
  cfg._reason = new Set((cfg.reasonStatuses || []).map(norm));
  cfg._testRe = new RegExp(cfg.testFilePattern || '\\.(test|check)\\.(mjs|js|cjs)$');
  return cfg;
}

function normalizeStatus(raw, cfg) {
  const s = norm(raw);
  if (!s) return '';
  const alias = cfg._aliases.get(s);
  return alias || s;
}

// ---------- قراءة الشيت ----------
function mapHeaders(headerCells, cfg) {
  const H = headerCells.map(norm);
  const idx = {};
  for (const [field, candidates] of Object.entries(cfg.columnHeaders)) {
    for (const cand of candidates) {
      const i = H.findIndex((h) => h === norm(cand));
      if (i >= 0) { idx[field] = i; break; }
    }
    if (idx[field] === undefined) {
      for (const cand of candidates) {
        const i = H.findIndex((h) => h.includes(norm(cand)));
        if (i >= 0) { idx[field] = i; break; }
      }
    }
  }
  const missing = ['name', 'status', 'evidence'].filter((f) => idx[f] === undefined);
  if (missing.length) {
    throw new Error('أعمدة ناقصة في الترويسة: ' + missing.join(', ') + ' — الترويسة المقروءة: ' + H.join(' | '));
  }
  // عمود الملاحظات: أول عمود فيه «ملاحظ» أو «سبب»، وإلا «آخر حركة»
  let notes = -1;
  for (const cand of cfg.notesHeaderCandidates || []) {
    const i = H.findIndex((h) => h.includes(norm(cand)));
    if (i >= 0) { notes = i; break; }
  }
  idx.notes = notes >= 0 ? notes : idx.lastMove;
  idx.notesSource = notes >= 0 ? 'notes' : (idx.lastMove !== undefined ? 'lastMove' : 'none');
  return idx;
}

// 2026-12-27 (أمر الأب): صف الهيدر بيتلقّط بالمسح مش بالموضع الثابت.
// تاب «بنود الكود» صفّه الأول سطر أزرار، والرد {tabs} بيبدأ بالهيدر من غير سطر أزرار.
// القاعدة: أول ١٠ صفوف — الصف اللي فيه أكبر عدد من أعمدة الكونفيج هو الهيدر؛ أقل من ٣ يبقى headerRow زي ما هو.
function findHeaderRow(matrix, cfg) {
  const want = [];
  for (const k of Object.keys(cfg.columnHeaders || {})) { for (const v of (cfg.columnHeaders[k] || [])) want.push(norm(v)); }
  const limit = Math.min(matrix.length, 10);
  let best = -1, bestScore = 0;
  for (let i = 0; i < limit; i++) {
    const cells = (matrix[i] || []).map(norm);
    let score = 0;
    for (const w of want) { if (w && cells.indexOf(w) >= 0) score++; }
    if (score > bestScore) { bestScore = score; best = i; }
  }
  if (best >= 0 && bestScore >= 3) return best;
  return (cfg.headerRow || 1) - 1;
}
function rowsFromMatrix(matrix, cfg) {
  if (!matrix || !matrix.length) throw new Error('التاب فاضي');
  const hdr = findHeaderRow(matrix, cfg);
  const idx = mapHeaders(matrix[hdr] || matrix[0], cfg);
  const start = hdr + 1;
  const rows = [];
  for (let r = start; r < matrix.length; r++) {
    const cells = matrix[r] || [];
    const get = (f) => (idx[f] === undefined ? '' : (cells[idx[f]] ?? ''));
    const id = norm(get('id'));
    const name = norm(get('name'));
    if (!id && !name) continue; // صف فاضي
    rows.push({
      sheetRow: r + 1,
      id,
      name,
      status: norm(get('status')),
      statusRaw: String(get('status') ?? '').trim(),
      evidence: (function () {
        const parts = [];
        const primary = String(get('evidence') ?? '').trim();
        if (primary) parts.push(primary);
        for (const L of (cfg.evidenceColumns || [])) {
          const i = colLetterToIndex(L);
          if (i === idx.evidence) continue;
          const v = String((cells[i] ?? '')).trim();
          if (v && parts.indexOf(v) < 0) parts.push(v);
        }
        return parts.join(' · ');
      })(),
      notes: String(get('notes') ?? '').trim(),
      notesSource: idx.notesSource,
      section: norm(get('section')),
      ownerSection: norm(get('ownerSection')),
      owner: norm(get('owner'))
    });
  }
  return { rows, idx };
}

// لقطة منسّقة ({rows:[{id,name,status,evidence,...}]}) → مصفوفة بترويسة زي الشيت
function rowsToMatrix(rows) {
  const header = ['القسم', 'البند', 'المعرّف', 'الدليل', 'القسم المسؤول', 'الحالة التنفيذية', 'الوكيل المسؤول', 'آخر حركة'];
  const matrix = [header];
  for (const r of rows) {
    matrix.push([
      r.section ?? '', r.name ?? '', r.id ?? '', r.evidence ?? '',
      r.ownerSection ?? '', r.status ?? '', r.owner ?? '',
      r.notes ?? r.lastMove ?? ''
    ]);
  }
  return matrix;
}

// 2026-12-27 (أمر main): الشيت-إكسبورت بقى يرجّع {generated_at, today, tabs:{<تاب>:{title, fields:[{k,l}], rows:[[...]]}}}
// العقد القديم {values} و{rows} لسه مقبول زي ما هو — ده توسيع للعقد، مش تعطيل للحارس.
// لو التاب المطلوب مش موجود، الخطأ بيقول التابات اللي رجعت فعلاً — عشان الرفض يبقى قابل للتشخيص.
function matrixFromTabs(obj, opts, cfg, srcPrefix) {
  if (!obj || !obj.tabs || typeof obj.tabs !== 'object') return null;
  const want = String(opts.tab || (cfg && cfg.tab) || 'operations');
  const t = obj.tabs[want];
  if (!t || !Array.isArray(t.rows)) {
    const have = Object.keys(obj.tabs).join(', ');
    throw new Error('الرد فيه tabs بس مفيهوش تاب «' + want + '» بـrows — التابات اللي رجعت: ' + have);
  }
  const header = Array.isArray(t.fields) && t.fields.length ? t.fields.map((f) => f.l || f.k) : null;
  const body = t.rows.map((r) => (Array.isArray(r) ? r : (t.fields || []).map((f) => (r && r[f.k] != null ? r[f.k] : ''))));
  return { matrix: header ? [header].concat(body) : body, source: srcPrefix + ':tabs:' + want };
}

function parseCsv(text) {
  const out = [];
  let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') {
        if (text[i + 1] === '"') { cell += '"'; i++; } else { q = false; }
      } else cell += c;
    } else if (c === '"') q = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n') { row.push(cell); out.push(row); row = []; cell = ''; }
    else if (c === '\r') { /* skip */ }
    else cell += c;
  }
  if (cell.length || row.length) { row.push(cell); out.push(row); }
  return out;
}

function headerList(opts) {
  const raw = opts.header;
  if (!raw) return [];
  return Array.isArray(raw) ? raw : [raw];
}

async function loadMatrix(opts, cfg) {
  if (opts['from-json']) {
    const raw = JSON.parse(fs.readFileSync(String(opts['from-json']), 'utf8'));
    if (Array.isArray(raw)) return { matrix: raw, source: 'json:' + opts['from-json'] };
    if (Array.isArray(raw.values)) return { matrix: raw.values, source: 'json:' + opts['from-json'] };
    if (Array.isArray(raw.rows)) {
      return { matrix: rowsToMatrix(raw.rows), source: 'json:' + opts['from-json'] };
    }
    const tabsJson = matrixFromTabs(raw, opts, cfg, 'json:' + opts['from-json']);
    if (tabsJson) return tabsJson;
    throw new Error('ملف JSON مش مفهوم: لازم {values:[[...]]} أو {rows:[...]} أو {tabs:{<تاب>:{rows:[[...]]}}}');
  }

  if (opts.url) {
    const headers = {};
    for (const h of headerList(opts)) {
      const i = h.indexOf(':');
      if (i > 0) headers[h.slice(0, i).trim()] = h.slice(i + 1).trim();
    }
    const res = await fetch(String(opts.url), { headers });
    if (!res.ok) throw new Error('فشل تحميل ' + opts.url + ' — HTTP ' + res.status);
    const text = await res.text();
    const trimmed = text.trimStart();
    if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
      const j = JSON.parse(text);
      if (Array.isArray(j.values)) return { matrix: j.values, source: 'url' };
      if (Array.isArray(j.rows)) return { matrix: rowsToMatrix(j.rows), source: 'url' };
      const tabsUrl = matrixFromTabs(j, opts, cfg, 'url');
      if (tabsUrl) return tabsUrl;
      throw new Error('رد الـURL مش فيه values ولا rows ولا tabs');
    }
    return { matrix: parseCsv(text), source: 'url' };
  }

  // 2026-12-27 (أمر الأب 272979515): قراءة الشيت بمفتاح service account (JWT RS256) بدل API key.
  if (opts['service-account']) {
    const saSheet = opts['sheet-id'] || cfg.spreadsheetId;
    const saTab = opts.tab || cfg.tab;
    const saRange = opts.range || "'" + saTab + "'!A1:AB5000";
    const out = await sa.readValues({ keyPath: String(opts['service-account']), spreadsheetId: saSheet, range: saRange });
    return { matrix: out.values, source: 'service-account:' + saRange };
  }

  const key = opts['api-key'] || process.env.SHEET_API_KEY || process.env.GOOGLE_SHEETS_API_KEY || process.env.SHEETS_API_KEY;
  if (!key) {
    throw new Error('مفيش مفتاح للشيت: حط SHEET_API_KEY (أو --api-key)، أو استخدم --from-json / --url');
  }
  const sheetId = opts['sheet-id'] || cfg.spreadsheetId;
  const tab = opts.tab || cfg.tab;
  const range = opts.range || `'${tab}'!A1:AB5000`;
  const url = 'https://sheets.googleapis.com/v4/spreadsheets/' + encodeURIComponent(sheetId) +
    '/values/' + encodeURIComponent(range) +
    '?key=' + encodeURIComponent(key) + '&valueRenderOption=FORMATTED_VALUE&majorDimension=ROWS';
  const res = await fetch(url);
  const body = await res.text();
  if (!res.ok) {
    throw new Error('قراءة الشيت فشلت — HTTP ' + res.status + ': ' + body.slice(0, 300) +
      ' (لو الشيت خاص، المفتاح لوحده مش كفاية — لازم الشيت يكون متشارك للقراءة، أو نمر عبر /api/sheet-key)');
  }
  const j = JSON.parse(body);
  return { matrix: j.values || [], source: 'api' };
}

// ---------- فهرس الشجرة ----------
function buildIndex(repo, cfg) {
  const files = new Set();
  const tests = [];
  const skip = new Set(cfg.skipDirs || []);
  const walk = (dir) => {
    let ents;
    try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of ents) {
      if (e.name.startsWith('.') && e.name !== '.well-known') {
        if (e.isDirectory()) continue;
      }
      const full = path.join(dir, e.name);
      if (e.isDirectory()) {
        if (skip.has(e.name)) continue;
        walk(full);
      } else if (e.isFile()) {
        const rel = path.relative(repo, full).split(path.sep).join('/');
        files.add(rel);
        if (cfg._testRe.test(rel)) tests.push(rel);
      }
    }
  };
  walk(repo);
  const byBase = new Map();
  for (const t of tests) {
    const b = path.basename(t);
    if (!byBase.has(b)) byBase.set(b, []);
    byBase.get(b).push(t);
  }
  return { files, tests, byBase };
}

// ---------- استخراج مراجع التيستات من الدليل ----------
const EXPLICIT_RE = /([A-Za-z0-9_][A-Za-z0-9_.\/-]*\.(?:test|check)\.(?:mjs|js|cjs|sh))/g;
const TOKEN_RE = /[A-Za-z][A-Za-z0-9_.-]{2,}/g;

function extractRefs(evidence, index, cfg) {
  const ev = String(evidence || '');
  const explicit = new Set();
  let m;
  EXPLICIT_RE.lastIndex = 0;
  while ((m = EXPLICIT_RE.exec(ev)) !== null) explicit.add(m[1].replace(/^\.\//, ''));

  const hasCue = (cfg.testCueWords || []).some((w) => ev.toLowerCase().includes(String(w).toLowerCase()));
  const bare = new Set();
  if (hasCue) {
    TOKEN_RE.lastIndex = 0;
    let t;
    while ((t = TOKEN_RE.exec(ev)) !== null) {
      const tok = t[0];
      for (const ext of ['.test.js', '.test.cjs', '.check.cjs', '.test.mjs', '.test.sh']) {
        const base = tok + ext;
        if (index.byBase.has(base) && index.byBase.get(base).length === 1) bare.add(index.byBase.get(base)[0]);
      }
    }
  }

  const resolved = new Map(); // rel -> raw
  const missing = [];
  for (const raw of explicit) {
    const hit = resolvePath(raw, index);
    if (hit) resolved.set(hit, raw);
    else missing.push(raw);
  }
  for (const rel of bare) if (!resolved.has(rel)) resolved.set(rel, path.basename(rel));

  return { resolved: [...resolved.keys()], missing, hasCue };
}

function resolvePath(raw, index) {
  const p = raw.replace(/^\.\//, '');
  if (index.files.has(p)) return p;
  // لاحقة: الدليل ساعات بيكتب test/x.test.js وساعات x.test.js
  const matches = [...index.files].filter((f) => f === p || f.endsWith('/' + p));
  if (matches.length === 1) return matches[0];
  if (matches.length > 1) {
    const pref = matches.find((f) => f.startsWith('test/'));
    if (pref) return pref;
  }
  return null;
}

// ---------- تشغيل التيستات ----------
function loadCache(file) {
  if (!file) return { files: {} };
  try { return JSON.parse(fs.readFileSync(String(file), 'utf8')); } catch { return { files: {} }; }
}
function saveCache(file, cache) {
  if (!file) return;
  try { fs.writeFileSync(String(file), JSON.stringify(cache, null, 1)); } catch { /* لا شيء */ }
}

function runOne(repo, rel, timeoutSec) {
  const t0 = Date.now();
  const isSh = /\.sh$/.test(rel);
  // ٢٢ ديسمبر ٢٠٢٦ (أمر main): "node" بالاسم بيفشل لو اللي شغّلنا ماعندوش node على الـPATH
  // (run-all بيتشغّل بمسار مطلق). العملية الابنة كانت بتموت قبل ما تطبع، فالحارس كان
  // بيصنّف تيست ناجح على إنه فاشل. process.execPath هو نفس المفسّر اللي بيشغّلنا — مضمون.
  const cmd = isSh ? 'bash' : process.execPath;
  const r = spawnSync(cmd, [rel], {
    cwd: repo,
    timeout: Math.max(5, timeoutSec) * 1000,
    encoding: 'utf8',
    maxBuffer: 16 * 1024 * 1024,
    env: {
      ...process.env,
      NODE_ENV: process.env.NODE_ENV || 'test',
      DZ_ENVGUARD_CI: process.env.DZ_ENVGUARD_CI || '1'
    }
  });
  const out = ((r.stdout || '') + '\n' + (r.stderr || ''));
  const ms = Date.now() - t0;
  const timedOut = !!(r.error && (r.error.code === 'ETIMEDOUT' || /timed?\s*out/i.test(String(r.error.message || ''))));
  const skipped = /^SKIP/m.test(out);
  const failMark = /^✗|^FAIL /m.test(out);
  let status = 'pass';
  if (timedOut) status = 'error';
  else if (r.status !== 0 || failMark) status = 'fail';
  else if (skipped) status = 'skip';
  const firstLine = out.split('\n').map((l) => l.trim()).filter((l) => /^(✗|FAIL|Error|SKIP|Cannot find|ENOENT)/.test(l))[0] || '';
  return { status, rc: r.status, ms, timedOut, line: firstLine.slice(0, 300) };
}

// 2026-12-27 (اتجاه محمد عبر الأب): الحارس بيمنع ادعاء الإنجاز، مش بيصحح مفردات الشيت.
// الصف اللي حالته مش من القايمة السبعة ومش بيدعي إنجاز = صف مفتوح: بيعدي وبيتحسب في open_skipped.
// أي قيمة شكلها ادعاء (مقفول / على برود / مرفوع على فرع) ومش من القايمة = فشل زي الأول.
function isProofClaim(raw) {
  const t = String(raw || "");
  return /مقفول|مقفل|برود|منشور|اتصلح/.test(t);
}

// 2026-12-27 (أمر-٤٩٠): «على برود» مايتعدّش مقفول. الدليل لازم يسمّي كوميت، والكوميت لازم يكون
// جوه الـsha اللي على برود (git merge-base --is-ancestor) — مش بس مكتوب.
function extractSha(text) {
  const cands = String(text || "").match(/\b[0-9a-fA-F]{7,40}\b/g) || [];
  for (const c of cands) {
    const low = c.toLowerCase();
    if (/^[0-9a-f]{7,40}$/.test(low) && /[a-f]/.test(low)) return low;
  }
  return null;
}
// 2026-12-27 (أمر الأب): أرقام زي 20261220 مش كوميتات — الكوميت لازم hex فيه حرف a-f وطوله ٧–٤٠.
function colLetterToIndex(letter) {
  let n = 0;
  for (const ch of String(letter || "").toUpperCase()) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}
function shaInProd(sha, ctx) {
  const repo = (ctx && ctx.gitRepo) || process.env.GATE_REPO || (ctx && ctx.repo) || null;
  const prod = (ctx && ctx.prodSha) || process.env.GATE_PROD_SHA || null;
  if (!repo || !prod) return { ok: false, why: "مفيش repo أو prod-sha للتحقق من الكوميت" };
  try {
    const r = spawnSync("git", ["-C", repo, "merge-base", "--is-ancestor", sha, prod], { encoding: "utf8", timeout: 20000 });
    if (r.status === 0) return { ok: true };
    if (r.status === 1) return { ok: false, why: "الكوميت " + sha + " مش جوه برود " + prod };
    return { ok: false, why: "git merge-base فشل: " + String((r.stderr || r.error || "").slice(0, 120)) };
  } catch (e) { return { ok: false, why: "git merge-base فشل: " + e.message }; }
}

// ---------- الفحص ----------
function evaluate(rows, index, cfg, ctx) {
  const seen = new Map();
  const out = [];
  for (const row of rows) {
    const st = normalizeStatus(row.status, cfg);
    const rec = { ...row, statusNorm: st, reasons: [], tests: [], verdict: 'n/a' };

    if (!st) {
      rec.reasons.push({ code: 'status_empty', detail: 'خلية الحالة فاضية' });
    } else if (!cfg._allowed.has(st)) {
      if (isProofClaim(row.status)) {
        rec.reasons.push({ code: 'status_unknown', detail: 'ادعاء إنجاز بحالة مش من القايمة: ' + row.status });
      } else {
        rec.openSkipped = true;
      }
    }

    if (row.id) {
      if (seen.has(row.id)) rec.reasons.push({ code: 'duplicate_id', detail: 'مكرر مع صف ' + seen.get(row.id) });
      else seen.set(row.id, row.sheetRow);
    }

    if (cfg._proof.has(st) && st === "على برود") {
      const evB = String(row.evidence || "").trim();
      if (!evB) {
        rec.reasons.push({ code: "no_evidence", detail: "عمود الدليل فاضي" });
      } else {
        const sha = extractSha(evB);
        if (!sha) {
          rec.reasons.push({ code: "no_commit_ref", detail: "صف «على برود» بلا كوميت في الدليل" });
        } else {
          const chk = shaInProd(sha, ctx);
          if (!chk.ok) rec.reasons.push({ code: "commit_not_in_prod", detail: chk.why });
          else { rec.tests = []; rec.onProdSha = sha; }
        }
      }
    } else if (cfg._proof.has(st)) {
      const ev = String(row.evidence || '').trim();
      if (!ev) {
        rec.reasons.push({ code: 'no_evidence', detail: 'عمود الدليل فاضي' });
      } else {
        const refs = extractRefs(ev, index, cfg);
        rec.tests = refs.resolved;
        if (!refs.resolved.length && refs.missing.length) {
          rec.reasons.push({ code: 'test_missing', detail: refs.missing.join(' · ') });
        } else if (!refs.resolved.length) {
          rec.reasons.push({ code: 'no_test_ref', detail: 'الدليل بيسمّي كود/كلام مش ملف تيست' });
        } else if (refs.missing.length) {
          rec.reasons.push({ code: 'test_missing', detail: refs.missing.join(' · ') });
        }
        if (refs.resolved.length && ctx.runTests) {
          const bad = [];
          const unver = [];
          const skipped = [];
          for (const t of refs.resolved) {
            const res = ctx.results.get(t);
            if (!res) { unver.push(t); continue; }
            if (res.status === 'fail') bad.push(t + ' (فشل)');
            else if (res.status === 'error') bad.push(t + ' (مشتغلش' + (res.timedOut ? '/مهلة' : '') + ')');
            else if (res.status === 'skip') skipped.push(t);
          }
          if (bad.length) rec.reasons.push({ code: 'test_failed', detail: bad.join(' · ') });
          if (skipped.length) rec.reasons.push({ code: 'test_skipped', detail: skipped.join(' · ') });
          if (unver.length) rec.reasons.push({ code: 'test_unverified', detail: unver.join(' · ') });
        } else if (refs.resolved.length && !ctx.runTests) {
          rec.reasons.push({ code: 'test_unverified', detail: 'وضع سريع: التيست موجود ومااتشغّلش' });
        }
      }
    }

    if (cfg._reason.has(st)) {
      const note = String(row.notes || '').trim();
      if (note.length < (cfg.minReasonChars || 10)) {
        rec.reasons.push({
          code: 'reason_missing',
          detail: 'عمود ' + (row.notesSource === 'lastMove' ? '«آخر حركة»' : 'الملاحظات') + ' فاضي/أقصر من ' + (cfg.minReasonChars || 10) + ' حرف'
        });
      }
    }

    const hard = rec.reasons.filter((r) => r.code !== 'test_unverified');
    if (hard.length) rec.verdict = 'fail';
    else if (rec.reasons.length) rec.verdict = 'unverified';
    else if (cfg._proof.has(st) || cfg._reason.has(st)) rec.verdict = 'pass';
    out.push(rec);
  }
  return out;
}

function collectTests(records) {
  const set = new Set();
  for (const r of records) for (const t of r.tests) set.add(t);
  return [...set].sort();
}

function printReport(rep, opts) {
  const L = [];
  const push = (s = '') => L.push(s);
  const c = rep.counts;
  push('== حارس الشيت — «' + rep.sheet.tab + '» ==');
  push('المصدر: ' + rep.source + ' · الشجرة: ' + rep.repo);
  push('صفوف: ' + c.rows + ' · بحالة متقدمة (لازم دليل): ' + c.proofRows + ' · مستبعد/موقوف: ' + c.reasonRows);
  push('التيستات: ' + (rep.tests.ran ? ('اتشغلت ' + rep.tests.ran + ' · فشلت ' + rep.tests.failed + ' · محجوبة ' + rep.tests.skipped) : 'مااتشغّلتش (وضع سريع)'));
  push('النتيجة: عدّى ' + c.pass + ' · فشل ' + c.fail + ' · مااتحققش ' + c.unverified + ' · مش خاضع للفحص (شغال/لم يبدأ): ' + c.notChecked);
  if (Object.keys(c.byReason).length) {
    push('');
    push('فشل حسب السبب:');
    for (const [code, n] of Object.entries(c.byReason).sort((a, b) => b[1] - a[1])) {
      push('  ' + (REASON_LABEL[code] || code) + ' (' + code + '): ' + n);
    }
  }
  const fails = rep.failures;
  if (fails.length) {
    const cap = Number(opts['max-print'] || 60);
    push('');
    push('الصفوف الفاشلة (' + fails.length + ')' + (fails.length > cap ? ' — أول ' + cap : '') + ':');
    for (const f of fails.slice(0, cap)) {
      push('  صف ' + f.sheetRow + ' · ' + (f.id || '(بلا معرّف)') + ' · ' + (f.status || '(بلا حالة)') +
        ' · ' + f.reasons.map((r) => (REASON_LABEL[r.code] || r.code)).join(' + ') + ' · ' + f.name);
    }
    if (fails.length > cap) push('  … و' + (fails.length - cap) + ' صف كمان (التفاصيل في تقرير JSON)');
  }
  const text = L.join('\n');
  console.log(text);
  if (process.env.GITHUB_ACTIONS || opts.github) {
    console.log('::warning title=حارس الشيت::عدّى ' + c.pass + ' · فشل ' + c.fail +
      (c.fail ? ' — أول سبب: ' + (REASON_LABEL[Object.keys(c.byReason)[0]] || '') : ''));
    for (const f of fails.slice(0, 20)) {
      console.log('::warning::صف ' + f.sheetRow + ' ' + (f.id || '') + ' — ' + f.reasons.map((r) => REASON_LABEL[r.code] || r.code).join(' + '));
    }
  }
  return text;
}

async function main() {
  const cfg = loadConfig();
  const repo = path.resolve(String(AR.repo || process.cwd()));
  const { matrix, source } = await loadMatrix(AR, cfg);
  const { rows } = rowsFromMatrix(matrix, cfg);

  const index = buildIndex(repo, cfg);
  // 2026-12-27 (أمر-٤٩٨): لو --prod-sha وGATE_PROD_SHA مش موجودين، نقرا الـsha المنشور من ملف النسخة
  // (~/domains/dashboard.diziel.app/hbuilds/.deployed_sha). السبب: تشغيل يدوي بلا --prod-sha كان
  // بيفشل كل صفوف «على برود» بـcommit_not_in_prod (٢٠٥ فشل وهمي بدل ٤٥).
  function prodShaFromFile() {
    const f = process.env.PROD_SHA_FILE || (process.env.HOME ? process.env.HOME + '/domains/dashboard.diziel.app/hbuilds/.deployed_sha' : '');
    if (!f) return null;
    try { const v = fs.readFileSync(f, 'utf8').trim().split(/\s+/)[0]; return /^[0-9a-f]{7,40}$/.test(v) ? v : null; } catch { return null; }
  }
  const prodShaOpt = AR['prod-sha'] || process.env.GATE_PROD_SHA || null;
  const prodShaFile = prodShaOpt ? null : prodShaFromFile();
  const ctx = { runTests: !!AR['run-tests'], results: new Map(), repo: AR.repo || process.env.GATE_REPO || null, gitRepo: AR['git-repo'] || process.env.GATE_REPO || null, prodSha: prodShaOpt || prodShaFile || null };
  if (!ctx.prodSha) console.error('WARN: مفيش prod-sha — لا --prod-sha ولا GATE_PROD_SHA ولا ملف .deployed_sha. كل صفوف «على برود» هتفشل commit_not_in_prod.');
  else if (prodShaFile) console.error('NOTE: prod-sha مقروء من .deployed_sha = ' + prodShaFile.slice(0, 10));

  let prelim = evaluate(rows, index, cfg, ctx);

  let testStats = { ran: 0, failed: 0, skipped: 0, unverified: 0 };
  if (ctx.runTests) {
    const wanted = collectTests(prelim);
    const cache = loadCache(AR['test-cache']);
    const budget = Number(AR.budget || 900) * 1000;
    const perTest = Number(AR['test-timeout'] || 120);
    const t0 = Date.now();
    for (const rel of wanted) {
      const cached = cache.files && cache.files[rel];
      if (cached && (cached.status === 'pass' || cached.status === 'fail')) {
        ctx.results.set(rel, cached);
        continue;
      }
      if (Date.now() - t0 > budget) { testStats.unverified++; continue; }
      const res = runOne(repo, rel, perTest);
      if (AR.verbose) console.error('[test] ' + rel + ' → ' + res.status + ' (' + res.ms + 'ms)' + (res.line ? ' · ' + res.line : ''));
      ctx.results.set(rel, res);
      cache.files = cache.files || {};
      cache.files[rel] = res;
      saveCache(AR['test-cache'], cache);
    }
    for (const rel of wanted) {
      const r = ctx.results.get(rel);
      if (!r) { testStats.unverified++; continue; }
      testStats.ran++;
      if (r.status === 'fail' || r.status === 'error') testStats.failed++;
      if (r.status === 'skip') testStats.skipped++;
    }
    prelim = evaluate(rows, index, cfg, ctx);
  }

  const failures = prelim.filter((r) => r.verdict === 'fail');
  const byReason = {};
  for (const f of failures) for (const r of f.reasons) byReason[r.code] = (byReason[r.code] || 0) + 1;

  const rep = {
    generated_at: new Date().toISOString(),
    sheet: { id: AR['sheet-id'] || cfg.spreadsheetId, tab: AR.tab || cfg.tab, gid: cfg.gid },
    source,
    repo,
    counts: {
      rows: prelim.length,
      proofRows: prelim.filter((r) => cfg._proof.has(r.statusNorm)).length,
      reasonRows: prelim.filter((r) => cfg._reason.has(r.statusNorm)).length,
      pass: prelim.filter((r) => r.verdict === 'pass').length,
      fail: failures.length,
      unverified: prelim.filter((r) => r.verdict === 'unverified').length,
      notChecked: prelim.filter((r) => r.verdict === 'n/a').length,
      byReason,
      openSkipped: prelim.filter((r) => r.openSkipped).length
    },
    tests: testStats,
    statusCounts: prelim.reduce((a, r) => { a[r.statusNorm || '(بلا حالة)'] = (a[r.statusNorm || '(بلا حالة)'] || 0) + 1; return a; }, {}),
    failures: failures.map((f) => ({ sheetRow: f.sheetRow, id: f.id, name: f.name, status: f.statusNorm, statusRaw: f.statusRaw || '', sha: extractSha(f.evidence), reasons: f.reasons, tests: f.tests, evidence: String(f.evidence || '').slice(0, 800) })),
    passes: prelim.filter((r) => r.verdict === 'pass').map((r) => ({ sheetRow: r.sheetRow, id: r.id, name: r.name, status: r.statusNorm, tests: r.tests })),
    unverified: prelim.filter((r) => r.verdict === 'unverified').map((r) => ({ sheetRow: r.sheetRow, id: r.id, name: r.name, status: r.statusNorm, reasons: r.reasons, tests: r.tests }))
  };

  if (AR.out) fs.writeFileSync(String(AR.out), JSON.stringify(rep, null, 1));
  if (AR.json) console.log(JSON.stringify(rep, null, 1));
  else printReport(rep, AR);

  if (AR.strict && failures.length) process.exit(1);
  process.exit(0);
}

main().catch((e) => {
  console.error('حارس الشيت وقع: ' + (e && e.message ? e.message : e));
  process.exit(2);
});
