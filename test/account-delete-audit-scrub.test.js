'use strict';
// ============================================================================
// test/account-delete-audit-scrub.test.js
//   2026-12-19 (أمر main): جدول audit عليه trigger audit_no_update (append-only)، فالتعمية
//   العادية كانت بترمي → أي حذف حساب ليه صفوف audit فيها بياناته كان بيقف بـ500.
//   التيست ده بيتأكد إن:
//     ١) الحذف بينجح على قاعدة فيها صفوف audit فعليّة فيها PII
//     ٢) الـPII اختفت من audit.detail
//     ٣) الـtrigger audit_no_update لسه شغال (UPDATE من برّه بعد كده يترفض)
//     ٤) فيه صف audit جديد بيقول إن التعمية حصلت، من غير PII
//
//   بيشتغل على **نسخة من قاعدة التيست الحقيقية** (VACUUM INTO) — مش قاعدة فاضية.
//   node test/account-delete-audit-scrub.test.js
// ============================================================================
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const SRC_DB = process.env.DZ_SRC_DB || '/home/u203575446/domains/test.diziel.app/ops-data/app.db';
const DIR = process.env.DATA_DIR || require('./_drill').mk('adscrub-');
process.env.DATA_DIR = DIR;
process.env.NODE_ENV = 'test';

{ const { tmpRefusedByGuard } = require('../ops/tmpguard');
  if (tmpRefusedByGuard(DIR, __dirname)) { try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) { } console.log('FAIL(بيئة):'+' حارس /tmp رفض مجلد مؤقت — شغّل من الـCI (TMPDIR=$RUNNER_TEMP)'); process.exit(1); } }

const T = { pass: 0, fail: [] };
const ok = (n, c, x) => { if (c) { T.pass++; console.log('✓ ' + n); } else { T.fail.push(n + (x !== undefined ? ' :: ' + x : '')); console.log('✗ ' + n + (x !== undefined ? ' :: ' + x : '')); } };

if (!fs.existsSync(SRC_DB)) { try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) { } console.log('FAIL(بيئة): no source db — ' + SRC_DB); process.exit(1); }

// 2026-12-22 (أمر main): run-all بيحط app.db جاهز في مجلد الدريل قبل التيست، وVACUUM INTO بيرفض
// لو الملف الهدف موجود ("output file already exists"). بنمسح الهدف الأول — الملف اللي التيست بيكتبه هو ده.
try { for (const _f of ['app.db', 'app.db-wal', 'app.db-shm']) fs.rmSync(path.join(DIR, _f), { force: true }); } catch (e) { }
// نسخة مضغوطة من القاعدة الحقيقية (بدون WAL) في مجلد التدريب
try { execFileSync(process.execPath, ['-e', `
  const { DatabaseSync } = require('node:sqlite');
  const s = new DatabaseSync(${JSON.stringify(SRC_DB)}, { readOnly: true });
  s.exec("VACUUM INTO " + ${JSON.stringify("'" + path.join(DIR, "app.db") + "'")});
  s.close();
`], { stdio: 'inherit' }); }
catch (e) { console.log('FAIL(بيئة): تعذّر نسخ قاعدة المصدر — ' + (e && e.message)); process.exit(1); }

const D = require('../db');
const db = D.db;

const EMAIL = 'scrub-probe-9911@example.com';
const PHONE = '01099887766';
const PARTY = 'CD-SCRUB-01';
const USER = 'u-scrub-01';

const hasTable = (t) => !!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(t);
const has = (t, c) => hasTable(t) && db.prepare(`PRAGMA table_info("${t}")`).all().some((x) => x.name === c);
function ins(t, o) {
  const info = db.prepare(`PRAGMA table_info("${t}")`).all();
  const have = new Set(info.map((c) => c.name));
  const k = Object.keys(o).filter((x) => have.has(x));
  for (const c of info) { if (c.notnull && !c.dfltValue && !c.pk && !(c.name in o)) o[c.name] = /INT|REAL|NUM/i.test(c.type || '') ? 0 : 'x'; }
  if (!k.length) return null;
  return db.prepare(`INSERT INTO "${t}" (${k.map((x) => `"${x}"`).join(',')}) VALUES (${k.map(() => '?').join(',')})`).run(...k.map((x) => o[x])).lastInsertRowid;
}

// ---------- زرع حساب عليه بيانات شخصية + صفوف audit فيها نفس البيانات ----------
ins('parties', { code: PARTY, name: 'عميل تعمية', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', phone: PHONE, email: EMAIL, is_test: 0 });
const uid = ins('users', { username: USER, name: 'عميل تعمية', role: 'portal', salt: 's', hash: 'h', active: 1, must_change: 0, party: PARTY, email: EMAIL, phone: PHONE });
for (const act of ['login_ok', 'portal_view']) {
  db.prepare('INSERT INTO audit(at,user,action,entity,code,detail,ip) VALUES(?,?,?,?,?,?,?)')
    .run(new Date().toISOString(), USER, act, 'users', USER, 'اتصل من ' + PHONE + ' / ' + EMAIL, '1.2.3.4');
}
const before = db.prepare("SELECT COUNT(*) n FROM audit WHERE detail LIKE ?").get('%' + EMAIL + '%').n;
ok('زرعنا صفوف audit فيها البريد', before >= 2, before);

// ---------- الحذف ----------
const AD = require('../account-delete');
let res = null, err = null;
try { res = AD.deleteAccount('client', PARTY, { by: 'test-scrub' }); } catch (e) { err = e; }
ok('الحذف نجح على قاعدة فيها audit فعلي', !err, err && (err.message + ' | ' + (err.stack || '').split('\n')[1]));
ok('رد الحذف فيه عدد صفوف الـaudit اللي اتعمّت', !!(res && res.audit_scrubbed >= 2), res && res.audit_scrubbed);

// ---------- الـPII اختفت ----------
const left = db.prepare("SELECT COUNT(*) n FROM audit WHERE detail LIKE ? OR detail LIKE ?").get('%' + EMAIL + '%', '%' + PHONE + '%').n;
ok('مفيش PII في audit.detail بعد الحذف', left === 0, left);
const marked = db.prepare("SELECT COUNT(*) n FROM audit WHERE detail LIKE '%[محذوف]%'").get().n;
ok('الصفوف اتعمّت بعلامة [محذوف]', marked >= 2, marked);

// ---------- الـtrigger لسه شغال ----------
const trig = db.prepare("SELECT name FROM sqlite_master WHERE type='trigger' AND tbl_name='audit'").all().map((x) => x.name);
ok('audit_no_update رجع مكانه', trig.includes('audit_no_update'), trig.join(','));
ok('audit_no_delete ما اتلمسش', trig.includes('audit_no_delete'), trig.join(','));
let rejected = false;
try { db.prepare("UPDATE audit SET detail='x' WHERE id=(SELECT MIN(id) FROM audit)").run(); } catch (e) { rejected = /append-only/.test(String(e.message)); }
ok('UPDATE من برّه على audit لسه مرفوض', rejected);

// ---------- صف audit بيقول إن التعمية حصلت، من غير PII ----------
const note = db.prepare("SELECT * FROM audit WHERE action LIKE '%audit_scrub%' OR detail LIKE '%تعمية سجل التدقيق%' ORDER BY id DESC LIMIT 1").get();
ok('فيه صف audit بيسجل عملية التعمية', !!note, note && JSON.stringify(note).slice(0, 160));
ok('سطر التسجيل مفيهوش PII', !!note && !String(note.detail || '').includes(EMAIL) && !String(note.detail || '').includes(PHONE));

try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) { }
if (T.fail.length) { console.log('\nFAIL ' + T.fail.length + '\n' + T.fail.map((f) => '  ✗ ' + f).join('\n')); process.exit(1); }
console.log('\nOK — تعمية audit: ' + T.pass + ' فحص ناجح');
process.exit(0);
