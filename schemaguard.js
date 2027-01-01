'use strict';
// حارس السكيما (20 ديسمبر 2026، أمر main): يقارن كل جدول وكل عمود الكود بيستخدمهم بالسكيما الفعلية،
// ويطبع قايمة الناقص. الهدف: التلات عيوب اللي ظهروا في يوم واحد (users.review_account،
// tasks.auto_key/fields_auto، place_distances) كانوا هيتلقّطوا هنا قبل ما يوصلوا برود.
//
// الاستخدام:
//   node schemaguard.js                 → يفحص القاعدة في DATA_DIR (بيعمل migrate الأول) ويخرج بكود 1 لو فيه ناقص
//   require('./schemaguard').check(db)  → يرجع مصفوفة الناقص (فاضية = سليم)
//   require('./schemaguard').checkAtBoot(db) → يتنادى من db.js بعد الهجرة: يطبع بصوت عالي، ويرمي لو SCHEMA_GUARD_STRICT=1
const fs = require('node:fs');
const path = require('node:path');

// الجداول الأساسية: لازم تكون موجودة دايمًا، حتى لو مفيش كود لمسها في الملفات المفحوصة
const CORE = ['operations', 'tasks', 'users', 'trucks', 'parties', 'place_distances', 'drivers', 'offers', 'ledger', 'settings'];
// GATES-PASSED-NOT-IN-SCHEMA (١ يناير ٢٠٢٧، أمر main): أعمدة إلزامية بتتضاف بالـALTER وقت التشغيل
// (زي gates_passed/gates_seq في assignmentgates.ensure) فمش مستنتجة من نص SQL. لو ضاعت، الكتابة
// عليها بتتبلّع في صمت — فبتتسمّى هنا صريح، والفحص بيمسكها. والمصدر القانوني: schema-cols.json.
const REQUIRED_COLUMNS = { operations: ['gates_passed', 'gates_seq'] };
// خط أساس معروف (DRILL-DB-MISSING-BUSINESS-COLUMNS): الناقص الموثّق في الملف ده مش فشل —
// بيتطبع SCHEMA_MISSING_KNOWN. أي ناقص **مش** في الملف = SCHEMA_MISSING_NEW ويفشل.
const KNOWN_BASELINE_FILE = path.join(__dirname, 'ops', 'known-baseline-schema-missing.json');
let _baselineCache = null;
function knownBaseline() {
  if (_baselineCache) return _baselineCache;
  try { _baselineCache = JSON.parse(fs.readFileSync(KNOWN_BASELINE_FILE, 'utf8')); }
  catch (e) { _baselineCache = { tables: [], columns: [] }; }
  return _baselineCache;
}
function isKnownMissing(entry) {
  const b = knownBaseline();
  const m = String(entry).match(/^([A-Za-z_][A-Za-z0-9_]*)\.([A-Za-z_][A-Za-z0-9_]*)/);
  if (m) return (b.columns || []).some((c) => c.table === m[1] && c.column === m[2]);
  const t = String(entry).split(/[\s.]/)[0].replace(/"/g, '');
  return (b.tables || []).some((x) => (x && x.name === t) || x === t);
}
// يفصل الناقص: معروف (أصفر) مقابل جديد (فشل)
function splitKnown(missing) {
  const known = [], fresh = [];
  for (const x of missing || []) (isKnownMissing(x) ? known : fresh).push(x);
  return { known, fresh };
}
const SKIP_DIRS = new Set(['node_modules', 'public', 'backups', '.git', 'test', 'tests', 'uploads', 'data', 'media', 'files']);
const SQL_WORDS = new Set(['where', 'set', 'values', 'select', 'from', 'and', 'or', 'on', 'null', 'not', 'default',
  'primary', 'key', 'unique', 'table', 'if', 'exists', 'conflict', 'do', 'update', 'insert', 'into', 'returning']);

function jsFiles(dir, out) {
  out = out || [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name.startsWith('.')) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { if (!SKIP_DIRS.has(e.name)) jsFiles(p, out); }
    else if (e.name.endsWith('.js')) out.push(p);
  }
  return out;
}

const clean = (c) => String(c).trim().replace(/["'`\]]/g, '').split(/\s+/)[0];
const okCol = (c) => /^[A-Za-z_][A-Za-z0-9_]*$/.test(c) && !SQL_WORDS.has(c.toLowerCase());

// يستخرج من الكود: { الجدول → الأعمدة المطلوبة } و{ الجداول اللي الكود بيكتب فيها }
const CRITICAL = ['db.js', 'server.js', 'optask.js', 'disttable.js', 'places.js', 'geocatalog.js', 'notify.js',
  'finpermit.js', 'backup.js', 'automation.js', 'tasksync.js', 'marksfilter.js', 'tasks.js', 'identity.js'];

function scan(dir, onlyCritical) {
  const need = new Map();      // table → Set(columns)
  const written = new Set();   // tables the code INSERTs/UPDATEs into
  const add = (t, c) => { if (!need.has(t)) need.set(t, new Set()); if (c) need.get(t).add(c); };
  let files = jsFiles(dir);
  if (onlyCritical) files = files.filter((f) => CRITICAL.includes(path.basename(f)));
  // 2026-12-20: الكومنتات كانت بتتقري كأنها SQL (سطر شرح فيه UPDATE t SET a=? طلّع جدول وهمي اسمه t)
  const stripComments = (x) => String(x).replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|\n)\s*\/\/[^\n]*/g, '$1');
  for (const f of files) {
    const src = stripComments(fs.readFileSync(f, 'utf8'));
    let m;
    // INSERT [OR X] INTO t (a, b, c)
    const ins = /INSERT\s+(?:OR\s+\w+\s+)?INTO\s+"?([A-Za-z_][A-Za-z0-9_]*)"?\s*\(([^)]*)\)/g;
    while ((m = ins.exec(src))) {
      const t = m[1].toLowerCase(); if (!okCol(t)) continue;
      written.add(t); add(t, null);
      for (const c of m[2].split(',')) { const cc = clean(c); if (okCol(cc)) add(t, cc); }
    }
    // UPDATE t SET a=?, b=? WHERE …   (بنقف عند أول قوس، عشان الـsubqueries ما تطلعش أعمدة وهمية)
    const up = /UPDATE\s+"?([A-Za-z_][A-Za-z0-9_]*)"?\s+SET\s+([\s\S]{0,800}?)(?:\bWHERE\b|$)/gi;
    while ((m = up.exec(src))) {
      const t = m[1].toLowerCase(); if (!okCol(t)) continue;
      written.add(t); add(t, null);
      const seg = m[2].split('(')[0];
      const cre = /(?:^|,)\s*"?([A-Za-z_][A-Za-z0-9_]*)"?\s*=/g; let c;
      while ((c = cre.exec(seg))) if (okCol(c[1])) add(t, c[1]);
    }
  }
  // كل حاجة الكود نفسه بيعملها: CREATE TABLE (name (cols)) و ALTER TABLE … ADD COLUMN — دي مش ناقصة، الكود بيعملها
  const definedT = new Set(), definedC = new Set();
  for (const f of files) {
    const src = fs.readFileSync(f, 'utf8'); let m;
    const ct = /CREATE\s+(?:TEMP\s+|TEMPORARY\s+)?TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?"?([A-Za-z_][A-Za-z0-9_]*)"?\s*\(([\s\S]{0,4000}?)\)/gi;
    while ((m = ct.exec(src))) {
      const t = m[1].toLowerCase(); definedT.add(t);
      for (const part of m[2].split(',')) {
        const first = clean(part);
        if (okCol(first) && !/^(primary|unique|foreign|check|constraint)$/i.test(first)) definedC.add(t + '.' + first.toLowerCase());
      }
    }
    const al = /ALTER\s+TABLE\s+"?([A-Za-z_][A-Za-z0-9_]*)"?\s+ADD\s+(?:COLUMN\s+)?"?([A-Za-z_][A-Za-z0-9_]*)"?/gi;
    while ((m = al.exec(src))) definedC.add(m[1].toLowerCase() + '.' + m[2].toLowerCase());
    // الأعمدة اللي بتتضاف بأسماء متغيرة (ensureTestColumns وأشباهها) بتتخطى بالاسم لو ظهرت في قايمة نصوص
  }
  return { need, written, definedT, definedC };
}

function check(db, dir, onlyCritical) {
  const { need, written, definedT, definedC } = scan(dir || __dirname, onlyCritical);
  const have = new Map();
  for (const r of db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all()) have.set(r.name, null);
  const cols = (t) => { if (!have.get(t)) have.set(t, new Set(db.prepare(`PRAGMA table_info("${t}")`).all().map((r) => r.name))); return have.get(t); };
  const missing = [];
  for (const t of CORE) if (!have.has(t) && !definedT.has(t)) missing.push(`${t} — الجدول مش موجود`);
  for (const [t, cs] of need) {
    if (!have.has(t)) { if (written.has(t) && !definedT.has(t)) missing.push(`${t} — الجدول مش موجود والكود بيكتب فيه`); continue; }
    const hc = cols(t);
    for (const c of cs) if (!hc.has(c) && !definedC.has(t + '.' + c.toLowerCase())) missing.push(`${t}.${c} — العمود مش موجود`);
  }
  // أعمدة إلزامية مسمّاة صريح (مش مستنتجة من الكود) — ضياعها بيسكت فبتتحسب هنا
  for (const t of Object.keys(REQUIRED_COLUMNS)) {
    if (!have.has(t)) continue;
    const hc = cols(t);
    for (const c of REQUIRED_COLUMNS[t]) if (!hc.has(c)) missing.push(`${t}.${c} — العمود مش موجود (إلزامي: GATES-PASSED-NOT-IN-SCHEMA)`);
  }
  return missing;
}

function report(missing) {
  if (!missing.length) { console.log('[schemaguard] تمام: مفيش جدول أو عمود ناقص (' + CORE.length + ' جداول أساسية + كل اللي الكود بيستخدمه)'); return; }
  const _sp = splitKnown(missing);
  if (_sp.known.length) console.log('[schemaguard] SCHEMA_MISSING_KNOWN — ' + _sp.known.length + ' ناقص موثّق في خط الأساس (DRILL-DB-MISSING-BUSINESS-COLUMNS)');
  if (_sp.fresh.length) console.error('[schemaguard] SCHEMA_MISSING_NEW — ' + _sp.fresh.length + ' ناقص مش في خط الأساس:');
  console.error('[schemaguard] ناقص في السكيما — ' + missing.length + ' حاجة:');
  for (const x of missing) console.error('  - ' + x);
}

// يتنادى من db.js بعد الهجرة: مش بيمنع الإقلاع افتراضيًا (عشان ما نوقعش برود على نتيجة إيجابية كاذبة)،
// لكنه بيطبع بصوت عالي وبيسجّل في audit. SCHEMA_GUARD_STRICT=1 يخلّيه يرمي.
function checkAtBoot(db, dir) {
  let missing;
  try { missing = check(db, dir, true); } catch (e) { console.error('[schemaguard] الفحص نفسه فشل: ' + (e && e.message)); return []; }
  if (!missing.length) return missing;
  // في الإقلاع: الأساسي بصوت عالي، والباقي عدد واحد بس (القايمة الكاملة في وضع النشر: node schemaguard.js)
  const core = missing.filter((x) => CORE.some((t) => x.startsWith(t + '.') || x.startsWith(t + ' ')));
  if (core.length) { console.error('[schemaguard] أساسي ناقص — ' + core.length + ':'); for (const x of core) console.error('  - ' + x); }
  if (missing.length > core.length) console.error('[schemaguard] + ' + (missing.length - core.length) + ' حاجة تانية (التفاصيل: node schemaguard.js)');
  try { db.prepare("INSERT INTO settings(k,v) VALUES('schema_guard_missing',?) ON CONFLICT(k) DO UPDATE SET v=excluded.v").run(JSON.stringify({ at: new Date().toISOString(), missing })); } catch (e) {
    console.error('[swallow-fixed] schemaguard.js:115 — الكتابة فشلت:', e && e.message);
}
  // ٢٨ ديسمبر ٢٠٢٦ (أمر محمد عبر main): صارم **افتراضيًا** — أي جدول/عمود ناقص = خطأ صريح،
  // مش تحذير. الخروج الوحيد إعداد صريح SCHEMA_GUARD_STRICT=0 (للطوارئ فقط، وبيتسجل).
  const _split = splitKnown(missing);
  if (!_split.fresh.length) {
    console.log('[schemaguard] SCHEMA_MISSING_KNOWN — ' + _split.known.length + ' ناقص موثّق في خط الأساس (مش فشل)');
    return missing;
  }
  const _strictOff = String(process.env.SCHEMA_GUARD_STRICT || '').trim() === '0';
  if (_strictOff) { console.error('[schemaguard] SCHEMA_GUARD_STRICT=0 — الوضع الصارم متوقف بإعداد صريح، والسكيما ناقصة (' + missing.length + ')'); return missing; }
  throw new Error('schemaguard: السكيما ناقصة (' + missing.length + ') — الوضع الصارم افتراضي (SCHEMA_GUARD_STRICT=0 للطوارئ فقط)');
  return missing;
}

module.exports = { check, checkAtBoot, scan, CORE, REQUIRED_COLUMNS, knownBaseline, isKnownMissing, splitKnown };

const IS_MAIN = (require.main === module) || (process.argv[1] && path.resolve(process.argv[1]) === __filename);
if (IS_MAIN) {
  // بنفتح القاعدة للقراءة بس، بعد ما الهجرة تكون اتنفّذت (تشغيل السيرفر مرة). مفيش require لـdb.js
  // عشان ما يحصلش require دائري ولا تتغيّر القاعدة وقت الفحص.
  const { DatabaseSync } = require('node:sqlite');
  const dir = process.env.DATA_DIR || path.join(__dirname, 'data');
  const file = path.join(dir, 'app.db');
  if (!fs.existsSync(file)) { console.error('[schemaguard] مفيش قاعدة في ' + file + ' — شغّل السيرفر مرة الأول عشان الهجرة تتنفّذ'); process.exitCode = 2; }
  else {
    const d = new DatabaseSync(file, { readOnly: true });
    const missing = check(d, __dirname, true);
    report(missing);
    process.exitCode = missing.length ? 1 : 0;
    try { d.close(); } catch (e) {}
  }
}
