'use strict';
// test/schema-columns-guard.test.js — ٢٢ ديسمبر ٢٠٢٦ (قرار main): حارس الأعمدة.
//
// schema-used-guard بيغطي الجداول. الأعمدة كانت مش مغطاة، و١٩ عمود طلعوا مستخدمين في الكود
// ومش في مسار البناء (٥ منهم موجودين على برود بس → بيضيعوا في أي استرجاع من صفر).
//
// الطريقة: SQLite بيفحص أسماء الأعمدة وقت prepare. فبناخد كل نص SQL ثابت في الكود، نمرّره على
// prepare على قاعدة مبنية من الصفر، ونشيل أي عمود بيرجع "no such column" ونعيد الفحص — لحد ما
// الجملة تعدّي أو يبان خطأ تاني. اللي يفضل ناقص = عيب حقيقي.
//
// النصوص المبنية بـ${} مستثناة (مش قابلة للتحقق)، والنصوص المقطوعة (SELECT بلا FROM) مستثناة كمان.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const BASE = path.join(ROOT, '..', 'dz-tmp');
fs.mkdirSync(BASE, { recursive: true });

// أعمدة معروفة ومقبولة مؤقتًا (فاضية دلوقتي — الـ١٩ اتقفلوا في schemafix.js).
const KNOWN_MISSING = {
  // مش قابلة للإضافة بـALTER: الموديول معرّف الجدول بـid INTEGER PRIMARY KEY AUTOINCREMENT،
  // والجدول الموجود على برود بشكل أقدم. محتاج إعادة بناء جدول — قرار، مش ALTER.
  id: 'owner_recovery_requests.id — مفتاح أساسي، ALTER مش بيعمله (ownerrecovery.js:97,169)',
  // الموديول بيعمل ALTER/PRAGMA بنفسه قبل الاستخدام، فالفحص بيشوفها ناقصة وقت الـprepare بس:
  agreed: 'taskplan.js:23 بيعمل ALTER TABLE task ADD COLUMN agreed قبل الاستخدام',
  purged: 'imgretain.js:58 بيعمل ALTER TABLE trip_chat_files ADD COLUMN purged قبل الاستخدام',
  trailer_plate: 'db.js:352 بيتأكد بـPRAGMA table_info(trucks) قبل الاستخدام',
  trailer_exp: 'db.js:352 بيتأكد بـPRAGMA table_info(trucks) قبل الاستخدام',
  requester_party: 'orgteam.js:171 بيعمل ALTER TABLE offers ADD COLUMN requester_party قبل الاستخدام',
  // سكربتات سيد/ديبق مش كود تطبيق:
  is_test: 'scripts/seed-demo-4.js:96 — سكربت سيد',
  plate: 'scripts/seed-demo-4.js:26 — سكربت سيد',
  x27portalx27: 'q12.js:3 — سكربت ديبيق، والاسم أثر تهريب \x27 مش عمود',
};

const SKIP_DIRS = new Set(['node_modules', '.git', 'test', 'docs', 'public', 'private', 'tmp', 'ops-data', 'dz-tmp', 'app-private']);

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

function lits(src) {
  const out = [];
  let i = 0, line = 1;
  while (i < src.length) {
    const c = src[i];
    if (c === '\n') { line++; i++; continue; }
    if (c === '/' && src[i + 1] === '/') { while (i < src.length && src[i] !== '\n') i++; continue; }
    if (c === '/' && src[i + 1] === '*') { const e = src.indexOf('*/', i + 2); const seg = src.slice(i, e < 0 ? src.length : e); line += (seg.match(/\n/g) || []).length; i = e < 0 ? src.length : e + 2; continue; }
    if (c === '"' || c === "'" || c === '`') {
      const q = c; let j = i + 1; let buf = ''; const startLine = line;
      while (j < src.length) {
        const d = src[j];
        if (d === '\\') { buf += src[j + 1] || ''; j += 2; continue; }
        if (d === q) break;
        if (q !== '`' && d === '\n') break;
        if (d === '\n') line++;
        buf += d; j++;
      }
      out.push({ text: buf, line: startLine }); i = j + 1; continue;
    }
    i++;
  }
  return out;
}

function sqlStatements() {
  const items = [];
  for (const f of codeFiles()) {
    for (const { text, line } of lits(fs.readFileSync(f, 'utf8'))) {
      const t = text.trim();
      if (!/^(SELECT|INSERT|UPDATE|DELETE|REPLACE|WITH)\b/i.test(t)) continue;
      if (/\$\{/.test(t)) continue;                                    // نص متبنّي
      if (!/\b(FROM|INTO|UPDATE|JOIN)\b/i.test(t)) continue;           // مقطوعة: SELECT بلا جدول
      items.push({ sql: t.replace(/;\s*$/, ''), file: path.relative(ROOT, f), line });
    }
  }
  return items;
}

// القاعدة نفسها في دالة نقية عشان تتحاكم على مدخلات مصنوعة
function missingColumns(prepareFn, sql) {
  let cur = sql, err = null;
  const missing = [];
  for (let k = 0; k < 20; k++) {
    err = null;
    try { prepareFn(cur); } catch (e) { err = String((e && e.message) || e); }
    if (!err) return { missing: missing, err: null };
    const mc = err.match(/no such column:\s*(\S+)/i);
    if (!mc) return { missing: missing, err: err };
    missing.push(mc[1]);
    const before = cur;
    cur = cur.replace(new RegExp('\\b' + mc[1] + '\\b', 'gi'), 'NULL');
    if (cur === before) return { missing: missing, err: err };
  }
  return { missing: missing, err: err };
}

// ── ١) القاعدة نفسها ───────────────────────────────────────────────────────
test('القاعدة بتلقط عمود ناقص وبس', () => {
  const fake = (sql) => { if (/\bghost_col\b/i.test(sql)) throw new Error('no such column: ghost_col'); };
  const a = missingColumns(fake, 'SELECT ghost_col FROM t');
  assert.deepStrictEqual(a.missing, ['ghost_col']);
  const b = missingColumns(fake, 'SELECT ok_col FROM t');
  assert.deepStrictEqual(b.missing, []);
  assert.strictEqual(b.err, null);
});

// ── ٢) الفحص الحقيقي ──────────────────────────────────────────────────────
test('مفيش عمود مستخدم في الكود ومش موجود في قاعدة مبنية من الصفر', () => {
  const DIR = fs.mkdtempSync(path.join(BASE, 'dz-colguard-'));
  fs.writeFileSync(path.join(DIR, '.drill'), '1');
  const HOME_DIR = path.join(DIR, 'home'); fs.mkdirSync(HOME_DIR, { recursive: true });
  const inv = path.join(DIR, 'sql.json');
  const items = sqlStatements();
  fs.writeFileSync(inv, JSON.stringify(items));

  const probe = `
const fs = require('node:fs');
const ROOT = process.env.COL_ROOT;
const D = require(ROOT + '/db');
try { require(ROOT + '/schemafix').ensure(D.db); } catch (e) { console.log('SFERR ' + e.message); }
const items = JSON.parse(fs.readFileSync(process.env.COL_INV, 'utf8'));
const out = [];
for (const it of items) {
  let cur = it.sql, err = null; const missing = [];
  for (let k = 0; k < 20; k++) {
    err = null;
    try { D.db.prepare(cur); } catch (e) { err = String((e && e.message) || e); }
    if (!err) break;
    const mc = err.match(/no such column:\\s*(\\S+)/i);
    if (!mc) break;
    missing.push(mc[1]);
    const before = cur;
    cur = cur.replace(new RegExp('\\\\b' + mc[1] + '\\\\b', 'gi'), 'NULL');
    if (cur === before) break;
  }
  if (missing.length) out.push({ file: it.file, line: it.line, missing: [...new Set(missing)], err: err || '' });
}
console.log('COL_OUT=' + JSON.stringify(out));
`;
  fs.writeFileSync(path.join(DIR, 'probe.js'), probe);
  const env = Object.assign({}, process.env, {
    NODE_ENV: 'test', DATA_DIR: DIR, HOME: HOME_DIR, TMPDIR: BASE,
    BOOTFP_STORE: path.join(HOME_DIR, '.dz-security', 'bootfp.json'),
    COL_ROOT: ROOT, COL_INV: inv,
  });
  delete env.DZ_SRC_DB;
  const r = spawnSync(process.execPath, [path.join(DIR, 'probe.js')], { cwd: ROOT, env, encoding: 'utf8', timeout: 240000 });
  const m = String(r.stdout || '').match(/COL_OUT=(\[.*\])/);
  try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) { }
  assert.ok(m, 'الفحص مارجعش نتيجة: ' + String(r.stderr || '').slice(-400));

  const found = JSON.parse(m[1]);
  const map = new Map();
  for (const x of found) {
    const tbl = (x.sql || (x.file || '')).toString();   // للعرض بس
    for (const col of x.missing) {
      const key = col.toLowerCase();
      if (KNOWN_MISSING[key]) continue;
      if (!map.has(key)) map.set(key, new Set());
      map.get(key).add(x.file + ':' + x.line);
    }
  }
  const rows = [...map.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  console.log('نصوص SQL متحقق منها: ' + items.length + ' · أعمدة ناقصة: ' + rows.length);
  if (rows.length) rows.forEach(([k, refs]) => console.log('  ' + k + ' ← ' + [...refs].slice(0, 4).join(', ')));
  assert.deepStrictEqual(rows.map((x) => x[0]), [], 'أعمدة مستخدمة في الكود ومش موجودة في مسار البناء');
});
