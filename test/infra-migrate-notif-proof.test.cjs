'use strict';
// INFRA-MIGRATE-NOTIF — ترحيل أعمدة الإشعارات لازم يفحص PRAGMA قبل ALTER،
// فمفيش «duplicate column name» في اللوج لما الأعمدة تكون موجودة أصلًا.
// الدليل السلوكي: نعمل جدول notifications فيه الأعمدة التلاتة، نحمّل notify.js (اللي بينفّذ الترحيل)،
// ونتأكد إن مفيش محاولة ALTER فشلت مسجّلة في procsafe، وإن الأعمدة موجودة.
const fs = require('node:fs'); const path = require('node:path'); const os = require('node:os');
const DIR = path.join(os.homedir(), '.dz-infra-notif-proof');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');

const notes = [];
const errs = [];
const _ce = console.error; console.error = (...a) => { errs.push(a.map(String).join(' ')); };
function stub(rel, ex) { try { const r = require.resolve(rel); require.cache[r] = { id: r, filename: r, loaded: true, exports: ex }; } catch (e) { } }
stub('../envguard', { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) });
stub('../procsafe', { note: (k, e, ctx) => notes.push({ k: k, msg: String((e && e.message) || e || '') + ' ' + JSON.stringify(ctx || {}) }), alert: () => { }, warn: () => { } });

const D = require('../db');
// جدول الإشعارات بالأعمدة التلاتة موجودة من الأول (يعني ALTER هيفشل بـ duplicate column)
D.db.exec('CREATE TABLE IF NOT EXISTS notifications (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, title TEXT, body TEXT, at TEXT, read_at TEXT, kind TEXT, ref_type TEXT, ref_code TEXT)');

// نفّذ الترحيل: تحميل notify.js من جديد
delete require.cache[require.resolve('../notify')];
const NT = require('../notify');

const rows = [];
const ok = (name, cond, extra) => { rows.push(!!cond); console.log((cond ? '  ✓ ' : '  ✗ ') + name + (cond ? '' : '  ' + (extra === undefined ? '' : extra))); };
const cols = (D.db.prepare("SELECT name FROM pragma_table_info('notifications')").all() || []).map((r) => r.name);

ok('التحميل نجح ومفيش رمي', !!NT && typeof NT.push === 'function' || !!NT, typeof NT);
ok('الأعمدة التلاتة موجودة بعد الترحيل', ['kind', 'ref_type', 'ref_code'].every((c) => cols.indexOf(c) >= 0), JSON.stringify(cols));
const dup = notes.filter((n) => /duplicate column/i.test(n.msg));
ok('مفيش محاولة ALTER فشلت بـ duplicate column', dup.length === 0, JSON.stringify(notes.map((n) => n.msg).slice(0, 3)));
ok('مفيش «duplicate column» في اللوج', errs.filter((e) => /duplicate column/i.test(e)).length === 0, JSON.stringify(errs.filter((e) => /duplicate/i.test(e)).slice(0, 2)));
ok('مفيش أي swallowed_write متسجل من notify.js', notes.filter((n) => n.k === 'swallowed_write' && /notify.js/.test(n.msg)).length === 0, JSON.stringify(notes.filter((n) => /notify.js/.test(n.msg)).slice(0, 3)));

const fail = rows.filter((x) => !x).length;
console.log('\nالنتيجة: ' + (rows.length - fail) + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
