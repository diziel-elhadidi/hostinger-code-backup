'use strict';
// ============================================================================
// test/p173-terms-edit.test.js — بند ١٧٣: صلاحية terms_edit مستقلة + منع التعديل الصامت
//   node test/p173-terms-edit.test.js
// ============================================================================
const path = require('node:path'), fs = require('node:fs'), os = require('node:os');
const { DatabaseSync } = require('node:sqlite');

let fails = 0;
const ok = (cond, label, extra) => { if (!cond) { fails++; console.log('✗ ' + label + (extra ? ' — ' + extra : '')); } else console.log('✓ ' + label); };

const DIR = fs.mkdtempSync(path.join(os.tmpdir(), '.p173-'));   // 2026-12-19 (أمر main): tmpdir مش الـhome — الأطلال كانت بتتكوم
{ const { tmpRefusedByGuard } = require('../ops/tmpguard');
  if (tmpRefusedByGuard(DIR, __dirname)) { try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) {} console.log('SKIP: حارس /tmp رفض مجلد مؤقت — شغّل من الـCI (TMPDIR=$RUNNER_TEMP)'); process.exit(0); } }
const db = new DatabaseSync(':memory:');
db.exec(`CREATE TABLE caps (id INTEGER PRIMARY KEY AUTOINCREMENT, subject TEXT NOT NULL, cap TEXT NOT NULL, granted_by TEXT, granted_at TEXT NOT NULL, expires_at TEXT, revoked_at TEXT, revoked_by TEXT, note TEXT)`);
db.exec(`CREATE TABLE audit (id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT, user TEXT, action TEXT, entity TEXT, code TEXT, detail TEXT)`);
db.exec(`CREATE TABLE settings (k TEXT PRIMARY KEY, v TEXT)`);

const stub = (rel, exports) => { const p = require.resolve(rel); require.cache[p] = { id: p, filename: p, loaded: true, exports }; };
let owner = false;
stub('../db', {
  DATA_DIR: DIR, db, now: () => new Date().toISOString(), getSettings: () => ({}), setSetting: () => {}, getRow: () => null,
  bump: () => {}, audit: () => {}, noTest: () => '', db: db, prepare: (q) => db.prepare(q),
  db: db,
});
stub('../backupx', { isOwner: () => owner });
let C;
try { C = require('../caps'); }
catch (e) { console.log('✗ تحميل caps فشل: ' + (e && e.message)); process.exit(1); }

// ---------- ١) الصلاحية موجودة في سجل القدرات ----------
const reg = C.registry();
ok(reg.some(x => x.cap === 'terms_edit'), 'terms_edit مسجّلة كصلاحية مستقلة في سجل القدرات');
ok(reg.filter(x => x.cap === 'terms_edit').length === 1, 'مسجّلة مرة واحدة');

// ---------- ٢) الموظف من غير منحة: ممنوع ----------
const emp = { username: 'emp1', role: 'admin' };
ok(C.can(emp, 'terms_edit') === false, 'موظف من غير منحة terms_edit: ممنوع (حتى لو دوره admin)');

// ---------- ٣) بعد المنحة: مسموح ----------
db.prepare("INSERT INTO caps(subject,cap,granted_by,granted_at) VALUES(?,?,?,?)").run('emp1', 'terms_edit', 'owner', new Date().toISOString());
ok(C.can(emp, 'terms_edit') === true, 'بعد منحة terms_edit: مسموح');

// ---------- ٤) السحب بأثر فوري ----------
db.prepare("UPDATE caps SET revoked_at=?, revoked_by=? WHERE subject='emp1' AND cap='terms_edit'").run(new Date().toISOString(), 'owner');
ok(C.can(emp, 'terms_edit') === false, 'بعد سحب المنحة: ممنوع فورًا');

// ---------- ٥) المالك بيعدي من غير منحة ----------
owner = true;
ok(C.can({ username: 'mohamed' }, 'terms_edit') === true, 'المالك: مسموح من غير منحة');
owner = false;

// ---------- ٦) الحارس مركّب على حفظ الإعدادات ----------
const server = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
ok(/terms_edit/.test(server), 'server.js بيفحص terms_edit قبل حفظ الشروط');
ok(/terms_reason/.test(server), 'server.js بيطلب سبب مكتوب (terms_reason)');
ok(/terms_edit_with_active_trips/.test(server), 'التعديل مع رحلة جارية بيتسجل في التدقيق');
ok(/active_trips/.test(server), 'التدقيق بيسجل عدد الرحلات الجارية');
ok(/terms_version/.test(server), 'رقم إصدار الشروط لسه بيترفع مع كل تعديل');

// ---------- ٧) البوليصة بتحفظ إصدار الشروط وقت الإصدار (مفيش تغيير صامت على مستند مطبوع) ----------
const bol = fs.readFileSync(path.join(__dirname, '..', 'bol.js'), 'utf8');
ok(/terms_version/.test(bol), 'البوليصة بتسجل إصدار الشروط وقت الإصدار');

try { db.close(); fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) {}
console.log(fails ? `\n${fails} فشل` : '\nكله نجح');
process.exit(fails ? 1 : 0);
