'use strict';
// ops/migrations-audit.js — كل ALTER بيتشغل مرة واحدة وبأمان لو اتعاد (٢٢ ديسمبر).
//
// القاعدة (من notify.js / INFRA-MIGRATE-NOTIF): قبل أي `ALTER TABLE … ADD COLUMN`
// لازم فحص `pragma_table_info` — وإلا التشغيل التاني بيرمي «duplicate column name»
// وبيزحم اللوج وبيوقف أي سكربت بعده.
//
// السكربت ده بيقرأ الشجرة (قراءة بس) ويطلّع كل ALTER بلا فحص، مع الملف والسطر.
//   node ops/migrations-audit.js [--json]
// الخروج: 0 كلهم محميين · 1 فيه واحد بلا حماية.
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const SKIP = new Set(['node_modules', '.git', 'public', 'test', 'data', 'incoming', 'backups-protected', 'backups-archive', 'uploads', 'files', 'docs']);

function files(dir, rel, out) {
  let items = [];
  try { items = fs.readdirSync(dir, { withFileTypes: true }); } catch (e) { return out; }
  for (const it of items) {
    const r = rel ? rel + '/' + it.name : it.name;
    if (it.isDirectory()) { if (!SKIP.has(it.name)) files(path.join(dir, it.name), r, out); continue; }
    if (/\.(js|cjs)$/.test(it.name)) out.push(r);
  }
  return out;
}

// الحماية = فحص pragma_table_info (أو pragma_table_xinfo) قبل الـALTER — بأي من الأشكال الأربعة:
//   ١) نفس السطر:        if (!db.prepare('PRAGMA table_info(drivers)')...) db.exec('ALTER ...')
//   ٢) هيلبر بجدول حرفي: if (!cols('documents').includes(c)) ... ALTER TABLE documents ...
//   ٣) Set مبني قبلها:   const lc = new Set(...pragma_table_info('login_otp')...); if (!lc.has('csalt')) ALTER TABLE login_otp ...
//   ٤) try/catch بيسكت:  try { ALTER } catch (e) { } — SQLite بيرمي duplicate column والـcatch بيبلعه
// (التصحيح ٢٥ ديسمبر ٢٠٢٦: الفحص القديم كان بياخد أول pragma في النافذة بس ويقارنه بالجدول،
//  فكان بيعلّم كود محمي كخطر — ٢٨ بند طلعوا كلهم محميين. الشكل (٢) و(٣) مكانوش متعرّفين خالص.)
const GUARD = /pragma[ _]+table_(info|xinfo)\s*\(\s*['"]?([a-z0-9_]+)['"]?\s*\)/gi;
const GUARD_CALL = /pragma[ _]+table_(info|xinfo)\s*\(/i;
const HELPER_DEF = /(?:function\s+([A-Za-z_$][\w$]*)\s*\(|(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:function\b|\())/;

function helpersIn(lines) {
  const names = new Set();
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(HELPER_DEF);
    if (!m) continue;
    const name = m[1] || m[2];
    if (!name) continue;
    const body = lines.slice(i, Math.min(lines.length, i + 12)).join('\n');
    if (GUARD_CALL.test(body)) names.add(name);
  }
  return names;
}

function setVars(lines) {
  const map = new Map();
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(/(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*new\s+Set\s*\(/);
    if (!m) continue;
    const body = lines.slice(i, Math.min(lines.length, i + 6)).join('\n');
    const tables = new Set();
    for (const g of body.matchAll(GUARD)) tables.add(g[2].toLowerCase());
    if (tables.size) map.set(m[1], tables);
  }
  return map;
}

function guardFor(win, table, helpers, sets) {
  const T = table.toLowerCase();
  for (const g of win.matchAll(GUARD)) if (g[2].toLowerCase() === T) return 'pragma';
  for (const name of helpers) {
    const re = new RegExp('\\b' + name.replace(/[$]/g, '\\$') + '\\s*\\(\\s*[\'"]' + T + '[\'"]', 'i');
    if (re.test(win)) return 'helper:' + name;
  }
  for (const [v, tables] of sets) {
    if (!tables.has(T)) continue;
    if (new RegExp('\\b' + v.replace(/[$]/g, '\\$') + '\\s*\\.\\s*has\\s*\\(').test(win)) return 'set:' + v;
  }
  return null;
}

function scan(opts) {
  const o = opts || {};
  const root = o.root || ROOT;
  const list = files(root, '', []);
  const bad = [], good = [];
  for (const rel of list) {
    let src = '';
    try { src = fs.readFileSync(path.join(root, rel), 'utf8'); } catch (e) { continue; }
    const lines = src.split('\n');
    const helpers = helpersIn(lines);
    const sets = setVars(lines);
    for (let i = 0; i < lines.length; i++) {
      const m = lines[i].match(/ALTER\s+TABLE\s+["'`]?([a-z0-9_]+)["'`]?\s+ADD\s+COLUMN/i);
      if (!m) continue;
      const table = m[1];
      const from = Math.max(0, i - 60);
      const win = lines.slice(from, i + 1).join('\n');
      const by = guardFor(win, table, helpers, sets);
      const local = lines.slice(i, Math.min(lines.length, i + 3)).join('\n');
      const inTry = /try\s*\{/.test(lines[i]) || /try\s*\{/.test(local);
      const catchPart = (local.match(/catch\s*\([^)]*\)\s*\{([^}]*)\}/) || [])[1] || '';
      const noisy = /console\.(error|warn|log)|audit\(|procsafe\.note|appendFileSync/.test(catchPart);
      const level = by ? 'guarded' : (inTry && !noisy ? 'silent-catch' : (inTry && noisy ? 'noisy-catch' : 'unguarded'));
      const rec = { file: rel, line: i + 1, table, level, guarded: level === 'guarded', by: by || (inTry ? 'try-catch' : null) };
      if (level === 'unguarded') bad.push(rec); else good.push(rec);
    }
  }
  return { scanned: list.length, alters: good.length + bad.length, safe: good, unsafe: bad };
}

if (require.main === module) {
  const r = scan();
  if (process.argv.indexOf('--json') > 0) { console.log(JSON.stringify(r, null, 2)); process.exit(r.unsafe.length ? 1 : 0); }
  console.log('ملفات مفحوصة: ' + r.scanned + ' · ALTER ADD COLUMN: ' + r.alters + ' (آمن ' + r.safe.length + ' · خطر ' + r.unsafe.length + ')');
  for (const u of r.unsafe) console.log('  ✗ ' + u.file + ':' + u.line + ' — ' + u.table + ' [' + u.level + ']');
  process.exit(r.unsafe.length ? 1 : 0);
}

module.exports = { scan };
