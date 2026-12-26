'use strict';
// ============================================================================
// BACKUP-PERMS — فحص صلاحيات ملفات النسخ: بيقيس فعلًا وبيقول شاف كام ملف
//   العيب: الفحص كان بيطبع سطر OK واحد من غير ✓/✗ (العدّاد الرسمي كان بيقراه 0/0)،
//   وما كانش بيثبت إنه شاف أي ملف — قاعدة فاضية = نجاح أعمى.
//   التيست بيشغّل سكربت الفحص الحقيقي (test/backup-perms.test.js) على مجلد فيه
//   ملف .db مقروء لغير المالك ⇒ لازم يفشل بسطر ✗، وعلى مجلد مقيّد ⇒ ينجح بسطر ✓.
//   الأب: 381b819f^ · الإصلاح: 381b819f
// ============================================================================
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
const CODE = 'BACKUP-PERMS';
let pass = 0, fail = 0;
const ok = (c, l, x) => {
  if (c) { pass++; console.log('✓ ok ' + CODE + ': ' + l); }
  else { fail++; console.log('✗ x ' + CODE + ': ' + l + (x !== undefined ? ' — ' + String(typeof x === 'string' ? x : JSON.stringify(x)).slice(0, 220) : '')); }
};
const mkdir = (mode) => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'dz-test-bperms-'));
  fs.writeFileSync(path.join(d, '.drill'), '');
  const db = path.join(d, 'old-backup.db');
  fs.writeFileSync(db, 'x');
  fs.chmodSync(db, mode);
  return d;
};
const run = (dir) => {
  const p = spawnSync(process.execPath, [path.join(ROOT, 'test', 'backup-perms.test.js')], { cwd: ROOT, encoding: 'utf8', env: Object.assign({}, process.env, { DATA_DIR: dir }), timeout: 30000 });
  return { status: p.status, out: String((p.stdout || '') + (p.stderr || '')) };
};

const open = mkdir(0o644);
const a = run(open);
ok(a.status === 1, 'ملف .db مقروء لغير المالك ⇒ الفحص بيفشل', a.status + ' ' + a.out.trim().slice(0, 160));
ok(/✗/.test(a.out), 'الفشل مطبوع بعلامة ✗ (العدّاد بيقراها)', a.out.trim().slice(0, 160));
try { fs.rmSync(open, { recursive: true, force: true }); } catch (e) {}

const closed = mkdir(0o600);
const b = run(closed);
ok(b.status === 0, 'كل الملفات مقيّدة ⇒ الفحص بينجح', b.status + ' ' + b.out.trim().slice(0, 160));
ok(/✓/.test(b.out), 'النجاح مطبوع بعلامة ✓', b.out.trim().slice(0, 160));
try { fs.rmSync(closed, { recursive: true, force: true }); } catch (e) {}

H_done();
function H_done() { process.exit(fail ? 1 : 0); }
