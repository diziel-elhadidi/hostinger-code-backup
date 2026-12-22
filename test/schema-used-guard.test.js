'use strict';
// test/schema-used-guard.test.js — 2026-12-22 (طلب main): الحارس في الاتجاه اللي كان أعمى.
//
// schema-build-guard.test.js بيسأل: «كل CREATE TABLE في الكود اتعمل بعد الإقلاع؟» — ده اتجاه التعريف.
// العيب اللي حصل (fin_audit) كان في الاتجاه التاني: جدول **بيتستخدم** في الكود ومش متعرّف في أي مسار،
// فبيبقى موجود على برود بس، وأي استرجاع من صفر بيطلع بلا الجدول ده من غير ما حد يعرف.
//
// التيست ده بيقفل الاتجاه التاني:
//   مستخدم في الكود  −  (مبني بعد الإقلاع ∪ متعرّف بـCREATE TABLE/VIEW في أي ملف)  =  لازم يبقى فاضي
// أي جدول جديد يدخل الفرق ده = فشل بالاسم. العيوب المعروفة مسجّلة بالاسم والسبب في KNOWN_GAPS.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const BASE = path.join(ROOT, '..', 'dz-tmp');
fs.mkdirSync(BASE, { recursive: true });

// ── العيوب المعروفة: مستخدمة في الكود، ومفيش تعريف في أي مسار، ومش موجودة على برود.
//     وجودها هنا مش تصريح إنها سليمة — دي قايمة عيوب مسجّلة، وأي اسم جديد بيفشل التيست.
const KNOWN_GAPS = {
  v_fin_by_currency: 'fxcenter.js:21 بيقرا منها من غير حراسة · مفيش CREATE VIEW في أي مسار · مش موجودة على برود',
  v_ledger_unified: 'fxcenter.js:47,57,58 بيقرا منها من غير حراسة · مفيش CREATE VIEW في أي مسار · مش موجودة على برود',
};
// مش جداول أصلًا — أسماء بتظهر من SQL شرعي أو من نص:
//   _trm              جدول مؤقت بيتعمل في نفس الاتصال (marksfilter.js)
//   rewards_old_uniq  اسم مؤقت في ترحيل (ALTER TABLE rewards RENAME TO …) — referral.js:115
//   main              اسم السكيما (main.table)
//   the               كلمة إنجليزية جوه نص فيه SQL
const NOT_TABLES = new Set(['_trm', 'rewards_old_uniq', 'main', 'the']);

// اتجاه تالت: جدول **متعرّف** في موديول، والموديول ده مش متحمّل من أي مكان في التطبيق،
// والجدول بيتقرا من ملف تاني. يعني التعريف موجود على الورق وبس — والجدول مش هيتعمل أبدًا.
// العيب ده بالظبط حال credit_notes: creditnotes.js مالوش أي require، وcompute.js/journal.js بيقرا منه
// جوه try/catch، فالإشعارات الدائنة بتتخطى في صمت. مسجّل هنا لحد ما يتحل.
const KNOWN_UNLOADED = {
  credit_notes: 'creditnotes.js مش متحمّل من أي مكان · compute.js:168 وjournal.js:172 بيقراوا منه · مش موجود على برود',
};

const SKIP_DIRS = new Set(['node_modules', '.git', 'test', 'docs', 'public', 'private', 'tmp', 'ops-data', 'dz-tmp']);
const KW = new Set(['select', 'where', 'set', 'values', 'dual', 'if', 'not', 'exists', 'table', 'into', 'from', 'as', 'on', 'using', 'order', 'group', 'limit', 'join', 'left', 'inner', 'outer', 'cross', 'natural', 'index', 'trigger', 'view', 'temp', 'temporary', 'unique', 'null', 'true', 'false', 'default', 'row', 'rows', 'only', 'each', 'cast', 'case', 'when', 'then', 'else', 'end', 'and', 'or', 'in', 'is', 'like', 'glob', 'between', 'collate', 'conflict', 'abort', 'fail', 'ignore', 'replace', 'rollback', 'with', 'recursive', 'union', 'all', 'distinct', 'having', 'offset', 'asc', 'desc', 'by', 'excluded']);

function codeFiles() {
  const out = [];
  (function walk(d) {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      if (e.name.startsWith('.')) continue;
      const p = path.join(d, e.name);
      if (e.isDirectory()) { if (!SKIP_DIRS.has(e.name)) walk(p); continue; }
      if (/\.(js|cjs|mjs)$/.test(e.name) && !/\.min\.js$/.test(e.name)) out.push(p);
    }
  })(ROOT);
  return out;
}

// حروف النص بس — الكلام العربي في التعليقات مش SQL
function stringLiterals(src) {
  const out = [];
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (c === '/' && src[i + 1] === '/') { while (i < src.length && src[i] !== '\n') i++; continue; }
    if (c === '/' && src[i + 1] === '*') { const e = src.indexOf('*/', i + 2); i = e < 0 ? src.length : e + 2; continue; }
    if (c === '"' || c === "'" || c === '`') {
      const q = c; let j = i + 1; let buf = '';
      while (j < src.length) {
        const d = src[j];
        if (d === '\\') { buf += src[j + 1] || ''; j += 2; continue; }
        if (d === q) break;
        if (q !== '`' && d === '\n') break;
        buf += d; j++;
      }
      out.push(buf); i = j + 1; continue;
    }
    i++;
  }
  return out;
}

function usedTables(files) {
  const used = new Map();
  const add = (n, f) => {
    const k = String(n || '').toLowerCase();
    if (!/^[a-z_][a-z0-9_]*$/.test(k) || KW.has(k) || k.startsWith('sqlite_') || k.startsWith('pragma_') || k.length < 3) return;
    if (!used.has(k)) used.set(k, new Set());
    used.get(k).add(path.relative(ROOT, f));
  };
  const SQLISH = /\b(SELECT|INSERT|UPDATE|DELETE|REPLACE)\b/i;
  const RES = [
    /\bFROM\s+["'`]?([a-z_][a-z0-9_]*)/gi,
    /\bJOIN\s+["'`]?([a-z_][a-z0-9_]*)/gi,
    /\bINSERT\s+(?:OR\s+\w+\s+)?INTO\s+["'`]?([a-z_][a-z0-9_]*)/gi,
    /\bREPLACE\s+INTO\s+["'`]?([a-z_][a-z0-9_]*)/gi,
    /\bUPDATE\s+(?:OR\s+\w+\s+)?["'`]?([a-z_][a-z0-9_]*)\s+SET\b/gi,
    /\bDELETE\s+FROM\s+["'`]?([a-z_][a-z0-9_]*)/gi,
  ];
  for (const f of files) {
    const src = fs.readFileSync(f, 'utf8');
    for (const lit of stringLiterals(src)) {
      if (!SQLISH.test(lit)) continue;
      const cte = new Set();
      const cre = /(?:WITH|,)\s+([a-z_][a-z0-9_]*)\s+AS\s*\(/gi; let cm;
      while ((cm = cre.exec(lit))) cte.add(cm[1].toLowerCase());
      const local = new Set();
      for (const re of RES) { re.lastIndex = 0; let m; while ((m = re.exec(lit))) local.add(m[1].toLowerCase()); }
      for (const t of local) if (!cte.has(t)) add(t, f);
    }
    for (const re of [/\.insert\(\s*['"`]([a-z_][a-z0-9_]*)['"`]/g, /\bfrom\(\s*['"`]([a-z_][a-z0-9_]*)['"`]/g, /\btable\s*:\s*['"`]([a-z_][a-z0-9_]*)['"`]/g]) {
      re.lastIndex = 0; let m; while ((m = re.exec(src))) add(m[1], f);
    }
  }
  return used;
}

function definedAnywhere(files) {
  const defs = new Map();
  const RE = [
    /CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?["'`]?([a-z_][a-z0-9_]*)["'`]?/gi,
    /CREATE\s+(?:TEMP\s+|TEMPORARY\s+)?VIEW\s+(?:IF\s+NOT\s+EXISTS\s+)?["'`]?([a-z_][a-z0-9_]*)["'`]?/gi,
  ];
  for (const f of files) {
    const src = fs.readFileSync(f, 'utf8');
    for (const re of RE) { re.lastIndex = 0; let m; while ((m = re.exec(src))) { const k = m[1].toLowerCase(); if (!defs.has(k)) defs.set(k, new Set()); defs.get(k).add(path.relative(ROOT, f)); } }
  }
  return defs;
}

// القاعدة نفسها في دالة نقية عشان تتحاكم على مدخلات مصنوعة كمان
function gaps(usedNames, builtNames, definedNames, known, notTables) {
  const built = new Set(builtNames), def = new Set(definedNames);
  return usedNames.filter((t) => !built.has(t) && !def.has(t) && !(known && known[t]) && !(notTables && notTables.has(t))).sort();
}

// ── ١) القاعدة نفسها: بتفشل على جدول مستخدم ومش متعرّف ────────────────────
test('القاعدة بتلقط جدول مستخدم ومش مبني ومش متعرّف', () => {
  assert.deepStrictEqual(gaps(['a_new_table'], ['other'], ['other2'], {}, new Set()), ['a_new_table']);
  assert.deepStrictEqual(gaps(['built_one'], ['built_one'], [], {}, new Set()), []);
  assert.deepStrictEqual(gaps(['def_one'], [], ['def_one'], {}, new Set()), []);
  assert.deepStrictEqual(gaps(['known_gap'], [], [], { known_gap: 'مسجّل' }, new Set()), []);
  assert.deepStrictEqual(gaps(['_trm'], [], [], {}, new Set(['_trm'])), []);
});

// الجداول والفيوهات اللي بتتبني فعلًا بعد إقلاع قاعدة فاضية (نفس مسار الحارس)
function bootTables() {
  const DIR = fs.mkdtempSync(path.join(BASE, 'dz-used-guard-'));
  fs.writeFileSync(path.join(DIR, '.drill'), '1');
  const HOME_DIR = path.join(DIR, 'home'); fs.mkdirSync(HOME_DIR, { recursive: true });
  const code = "const D=require('./db'); try{require('./schemafix').ensure(D.db);}catch(e){console.error('SFERR '+e.message);}"
    + "const t=D.db.prepare(\"SELECT name FROM sqlite_master WHERE type IN ('table','view') AND name NOT LIKE 'sqlite_%'\").all().map(r=>r.name);"
    + "console.log('T='+JSON.stringify(t));";
  const env = Object.assign({}, process.env, { NODE_ENV: 'test', DATA_DIR: DIR, HOME: HOME_DIR, TMPDIR: BASE, BOOTFP_STORE: path.join(HOME_DIR, '.dz-security', 'bootfp.json') });
  delete env.DZ_SRC_DB;
  const r = spawnSync(process.execPath, ['-e', code], { cwd: ROOT, env, encoding: 'utf8', timeout: 180000 });
  const out = JSON.parse((String(r.stdout || '').match(/T=(\[.*\])/) || [, '[]'])[1]);
  try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) { }
  return out;
}

// ── ٢) الجرد الحقيقي ───────────────────────────────────────────────────────
test('مفيش جدول مستخدم في الكود ومش متعرّف في أي مسار (غير العيوب المسجّلة)', () => {
  const files = codeFiles();
  const used = usedTables(files);
  const defs = definedAnywhere(files);

  const built = bootTables();
  assert.ok(built.length > 400, 'القاعدة الفاضية ما اتبنتش (' + built.length + ' جدول)');

  const found = gaps([...used.keys()], built, [...defs.keys()], KNOWN_GAPS, NOT_TABLES);
  console.log('ملفات: ' + files.length + ' · جداول مستخدمة: ' + used.size + ' · بتتبني بعد الإقلاع: ' + built.length + ' · متعرّفة في الكود: ' + defs.size);
  console.log('عيوب معروفة مسجّلة: ' + Object.keys(KNOWN_GAPS).join(', '));
  if (found.length) {
    console.log('جداول مستخدمة ومش متعرّفة في أي مسار:');
    for (const t of found) console.log('  ' + t + ' ← ' + [...(used.get(t) || [])].slice(0, 3).join(', '));
  }
  assert.deepStrictEqual(found, [], 'جداول مستخدمة في الكود ومفيش لها CREATE في أي مسار — أي استرجاع من صفر هيبقى ناقصها');
});

// ── ٣) جدول متعرّف في موديول مش متحمّل، ومستخدم من برّه ────────────────────
test('مفيش جدول متعرّف في موديول مش متحمّل ومستخدم من ملف تاني (غير المسجّل)', () => {
  const files = codeFiles();
  const defs = definedAnywhere(files);
  const all = files.map((f) => fs.readFileSync(f, 'utf8')).join('\n');
  const used = usedTables(files);
  const built = new Set(bootTables());
  const loaded = (file) => {
    const base = path.basename(file).replace(/\.(js|cjs|mjs)$/, '').replace(/[-.]/g, '\\$&');
    return new RegExp("require\\(\\s*['\"][^'\"]*" + base + "['\"]\\s*\\)").test(all);
  };
  const bad = [];
  for (const [t, fileSet] of defs) {
    if (KNOWN_UNLOADED[t] || NOT_TABLES.has(t)) continue;
    if (built.has(t)) continue;                              // بيتعمل بعد الإقلاع → مش عيب
    const filesArr = [...fileSet];
    if (filesArr.some((f) => loaded(f))) continue;          // فيه تعريف في موديول متحمّل → تمام
    const elsewhere = [...(used.get(t) || [])].filter((f) => !fileSet.has(f));
    if (elsewhere.length) bad.push(t + ' ← ' + filesArr.join('+') + ' · مستخدم في ' + elsewhere.slice(0, 2).join(', '));
  }
  console.log('جداول معرّفة في موديولات مش متحمّلة ومستخدمة من برّه: ' + (bad.length ? bad.join(' | ') : 'مفيش'));
  console.log('مسجّل من العيوب دي: ' + Object.keys(KNOWN_UNLOADED).join(', '));
  assert.deepStrictEqual(bad, [], 'جدول متعرّف في موديول مش متحمّل — التعريف موجود والجدول عمره ما هيتعمل');
});
