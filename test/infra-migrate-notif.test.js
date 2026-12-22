'use strict';
// ============================================================================
// INFRA-MIGRATE-NOTIF — ترحيل notifications ما يطبعش «duplicate column name: kind / ref_type / ref_code»
//   node test/infra-migrate-notif.test.js
// الفكرة: القاعدة الحيّة فيها الأعمدة الثلاثة (db.js بيعمل ترحيل الأعمدة عند الفتح).
//   القديم كان بيعمل ALTER TABLE ... ADD COLUMN كل تشغيل من غير فحص PRAGMA،
//   فكل تشغيل كان بيطبع console.error('policy:','duplicate column name: …') في اللوج.
// ============================================================================
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + x : '')); } else { pass++; console.log('✓ ' + l); } };

const DIR = path.join(os.homedir(), '.dz-test-migrate-notif-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { if (process.env.DZ_TEST_VERBOSE) console.log('skip: ' + e.message); }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { if (process.env.DZ_TEST_VERBOSE) console.log('skip: ' + e.message); }

const D = require(path.join(ROOT, 'db'));
const cols = () => D.db.prepare("PRAGMA table_info('notifications')").all().map((r) => r.name);

// القاعدة الحيّة: الأعمدة الثلاثة موجودة قبل تحميل وحدة الإشعارات
ok(['kind', 'ref_type', 'ref_code'].every((c) => cols().includes(c)), 'الأعمدة الثلاثة موجودة في القاعدة قبل الترحيل', JSON.stringify(cols().filter((c) => /kind|ref_/.test(c))));

// سجل قديم قبل الترحيل — لازم يفضل زي ما هو
D.db.prepare("INSERT INTO notifications(user_id,title,body,url,tag,at) VALUES(1,'قديم','جسم','/','t-old',?)").run(D.now());

const load = () => { const p = path.join(ROOT, 'notify.js'); delete require.cache[require.resolve(p)]; return require(p); };
const capture = (fn) => { const errs = []; const orig = console.error; console.error = (...a) => { errs.push(a.map((x) => String((x && x.message) || x)).join(' ')); }; try { fn(); } finally { console.error = orig; } return errs; };

const errs1 = capture(load);
const dup1 = errs1.filter((s) => /duplicate column/i.test(s));
ok(dup1.length === 0, 'أول تحميل لـ notify.js ما طبعش «duplicate column name»', JSON.stringify(dup1));

const errs2 = capture(load);
const dup2 = errs2.filter((s) => /duplicate column/i.test(s));
ok(dup2.length === 0, 'تحميل تاني (زي إعادة تشغيل السيرفر) كمان نظيف', JSON.stringify(dup2));

ok(['kind', 'ref_type', 'ref_code'].every((c) => cols().includes(c)), 'الأعمدة الثلاثة موجودة بعد الترحيل');
ok(D.db.prepare('SELECT COUNT(*) n FROM notifications').get().n === 1, 'السجل القديم ما اتمسحش');

console.log((fail ? 'FAIL' : 'OK') + ' — ✓' + pass + ' ✗' + fail);
process.exit(fail ? 1 : 0);
