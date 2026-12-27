'use strict';
// ============================================================================
// WP-09 (ترقية) — قاعدة قديمة ناقصة الـ٦١ جدول: البوت لازم يرجّعها لنفس سكيما البوت النظيف،
// ومايمسحش اللي موجود. **التيست الأصلي (wp09-trip-assignment) ما اتلمسش.**
//
//   node test/wp09-upgrade-from-old.test.js
//
// الطريقة: بوت نظيف في مجلد عشوائي → نمسح الـ٦١ جدول اللي schemaboot بيعملها (يعني قاعدة
// من إصدار قديم) → بوت تاني في نفس المجلد → لازم الـ٦١ ترجع، والمجموع يساوي البوت النظيف بالاسم،
// والصفوف القديمة تفضل موجودة، وتتعمل نسخة before-upgrade.
// ============================================================================
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const MARK = 'WP09_UPG_JSON ';
const ROOT = path.join(__dirname, '..');

// ---------- وضع الولد ----------
if (process.env.WP09_DIR) {
  const c = require('./_wp09-common');
  const DIR = process.env.WP09_DIR;
  const mode = process.env.WP09_MODE || 'fresh';
  const out = { mode, dir: DIR };
  if (mode === 'stage1') {
    const boot1 = c.bootIn(DIR);                       // بوت نظيف
    out.boot = boot1.count;
    const D = require(path.join(ROOT, 'db'));
    D.db.prepare("INSERT INTO parties (code, name, type, status) VALUES ('CL-OLD', 'عميل قديم', 'عميل مباشر', 'نشط')").run();
    D.db.exec('PRAGMA foreign_keys=OFF');
    for (const t of c.SCHEMABOOT61) D.db.exec('DROP TABLE IF EXISTS "' + t + '"');   // نشيل اللي إصدار قديم مايعرفهوش
    out.afterDrop = D.db.prepare("select count(*) as n from sqlite_master where type='table' and name not like 'sqlite_%'").get().n;
    out.dropped = c.SCHEMABOOT61.filter((t) => !D.db.prepare("select 1 from sqlite_master where type='table' and name=?").get(t)).length;
  } else {
    const boot2 = c.bootIn(DIR);                       // بوت على القاعدة الناقصة = الترقية
    out.count = boot2.count;
    out.tables = boot2.tables;
    try {
      const D = require(path.join(ROOT, 'db'));
      const p = D.db.prepare("select name from parties where code='CL-OLD'").get();
      out.sentinel = p ? p.name : null;
    } catch (e) { out.sentinel = 'ERR ' + e.message; }
    const bk = path.join(DIR, 'backups');
    out.backups = fs.existsSync(bk) ? fs.readdirSync(bk).filter((f) => f.startsWith('before-upgrade-')) : [];
  }
  process.stdout.write(MARK + JSON.stringify(out) + '\n');
  process.exit(0);
}

// ---------- الأب ----------
const T = { pass: 0, fail: [] };
const ok = (name, cond, extra) => { if (cond) { T.pass++; console.log('✓ ' + name); } else { T.fail.push(name); console.log('✗ ' + name + (extra ? ' :: ' + extra : '')); } };
const C = require('./_wp09-common');

function run(mode, dir) {
  const r = spawnSync(process.execPath, [__filename], { encoding: 'utf8', timeout: 300000, env: Object.assign({}, process.env, { WP09_DIR: dir, WP09_MODE: mode }) });
  const line = (r.stdout || '').split('\n').filter((l) => l.startsWith(MARK)).pop();
  if (!line) return { error: 'مفيش سطر نتيجة (exit=' + r.status + ') ' + String(r.stderr || '').slice(-400) };
  return JSON.parse(line.slice(MARK.length));
}

const made = [];
const mk = (p) => { const d = fs.mkdtempSync(path.join(os.tmpdir(), p)); made.push(d); return d; };
const upgDir = mk('wp09-upg-');
const freshDir = mk('wp09-fresh-');

const s1 = run('stage1', upgDir);
const s2 = run('stage2', upgDir);
const fr = run('fresh', freshDir);

ok('البوت الأول (نظيف) عمل القاعدة', !s1.error && s1.boot > 500, s1.error || ('boot=' + s1.boot));
ok('مسحنا الـ٦١ جدول = قاعدة قديمة', !s1.error && s1.dropped === 61, 'dropped=' + (s1 && s1.dropped));
ok('القاعدة القديمة بقت أقل بـ٦١', !s1.error && s1.boot - s1.afterDrop === 61, (s1 && s1.boot) + ' → ' + (s1 && s1.afterDrop));
ok('البوت على القاعدة القديمة نجح (الترقية)', !s2.error && s2.count > 500, s2.error || ('count=' + s2.count));

const miss = C.SCHEMABOOT61.filter((t) => !(s2.tables || []).includes(t));
ok('الـ٦١ جدول رجعوا كلهم بعد الترقية', miss.length === 0, 'ناقص ' + miss.length + ': ' + miss.slice(0, 5).join(','));
ok('سكيما بعد الترقية = سكيما البوت النظيف بالاسم', (s2.tables || []).join(',') === (fr.tables || []).join(','), 'upg=' + (s2.count || 0) + ' fresh=' + (fr.count || 0));
ok('صف قديم في parties فضل موجود', s2.sentinel === 'عميل قديم', String(s2.sentinel));
ok('نسخة before-upgrade اتعملت قبل الترقية', (s2.backups || []).length >= 1, JSON.stringify(s2.backups || []));

for (const d of made) { try { fs.rmSync(d, { recursive: true, force: true }); } catch (e) {} }
ok('المجلدات المؤقتة اتمسحت', made.every((d) => !fs.existsSync(d)), made.filter((d) => fs.existsSync(d)).join(','));

console.log('\n' + (T.fail.length ? ('FAILED — ✓' + T.pass + ' ✗' + T.fail.length) : ('PASSED — ✓' + T.pass + ' ✗0')));
process.exit(T.fail.length ? 1 : 0);
