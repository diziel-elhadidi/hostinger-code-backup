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

// الحماية = فحص pragma_table_info (أو pragma_table_xinfo) قريب قبل الـALTER
const GUARD = /pragma[ _]+table_(info|xinfo)\s*\(\s*['"]?([a-z0-9_]+)['"]?\s*\)/i;   // الشكلين: PRAGMA table_info(x) و pragma_table_info('x')

function scan(opts) {
  const o = opts || {};
  const root = o.root || ROOT;
  const list = files(root, '', []);
  const bad = [], good = [];
  for (const rel of list) {
    let src = '';
    try { src = fs.readFileSync(path.join(root, rel), 'utf8'); } catch (e) { continue; }
    const lines = src.split('\n');
    for (let i = 0; i < lines.length; i++) {
      const m = lines[i].match(/ALTER\s+TABLE\s+["'`]?([a-z0-9_]+)["'`]?\s+ADD\s+COLUMN/i);
      if (!m) continue;
      const table = m[1];
      // نافذة الحماية: ٦٠ سطر قبل، أو نفس السطر
      const from = Math.max(0, i - 60);
      const win = lines.slice(from, i + 1).join('\n');
      const gm = win.match(GUARD);
      const setGuard = /!\s*\w*\.?has\(\s*c\s*\)|!\s*cols\.has\(/.test(win);   // نمط Set مبني من PRAGMA قبلها
      const guarded = (!!gm && (gm[2] ? gm[2].toLowerCase() === table.toLowerCase() : true)) || (setGuard && /pragma[ _]+table_(info|xinfo)/i.test(win));
      // لو الـALTER جوه try/catch بيسكت: آمن عند الإعادة (SQLite بيرمي duplicate column والـcatch بيبلعه)
      const local = lines.slice(i, Math.min(lines.length, i + 3)).join('\n');
      const inTry = /try\s*\{/.test(lines[i]) || /try\s*\{/.test(local);
      const catchPart = (local.match(/catch\s*\([^)]*\)\s*\{([^}]*)\}/) || [])[1] || '';
      const noisy = /console\.(error|warn|log)|audit\(|procsafe\.note|appendFileSync/.test(catchPart);
      const level = guarded ? 'guarded' : (inTry && !noisy ? 'silent-catch' : (inTry && noisy ? 'noisy-catch' : 'unguarded'));
      const rec = { file: rel, line: i + 1, table, level, guarded: level === 'guarded' };
      if (level === 'guarded' || level === 'silent-catch') good.push(rec); else bad.push(rec);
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
