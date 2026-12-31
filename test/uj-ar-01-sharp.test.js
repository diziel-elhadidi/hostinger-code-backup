'use strict';
// uj-ar-01-sharp.test.js — UJ-AR-01 «أرشفة السجلات»
// الأرشيف بدل الحذف: عمود is_archived على الكيانات اللي فيها بيانات، والصف المؤرشف بيفضل في الداتابيز.
const path = require('node:path'), fs = require('node:fs'), os = require('node:os');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('PASS ' + l); } else { fail++; console.log('FAIL ' + l + (x !== undefined ? ' :: ' + JSON.stringify(x) : '')); } };
const DIR = path.join(os.homedir(), '.dz-test-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
fs.writeFileSync(path.join(DIR, '.drill'), '');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }
const D = require(path.join(ROOT, 'db'));
const A = require(path.join(ROOT, 'archive'));
ok(Array.isArray(A.TABLES) && A.TABLES.length === 7, 'سبع كيانات بتتأرشف', A.TABLES);
ok(['drivers', 'parties', 'trucks', 'operations', 'users', 'offers', 'leads'].every((t) => A.TABLES.includes(t)), 'السبعة هم السواقين والأطراف والعربيات والنقلات والمستخدمين والعروض والفرص', A.TABLES);
const cols = (t) => { try { return D.db.prepare('PRAGMA table_info(' + t + ')').all().map((c) => c.name); } catch (e) { return []; } };
const missing = A.TABLES.filter((t) => cols(t).length && cols(t).indexOf('is_archived') < 0);
ok(missing.length === 0, 'كل كيان موجود عنده عمود is_archived', missing);
// الافتراضي غير مؤرشف، والأرشفة بتخلي الصف موجود
D.db.prepare("INSERT INTO parties(code,name,type,status) VALUES('AR-1','طرف للأرشفة','عميل مباشر','نشط')").run();   // نوع الطرف بقى إلزامي (FIXTURE)
ok(D.db.prepare("SELECT is_archived FROM parties WHERE code='AR-1'").get().is_archived === 0, 'الصف الجديد مش مؤرشف افتراضيًا', 0);
D.db.prepare("UPDATE parties SET is_archived=1 WHERE code='AR-1'").run();
const row = D.db.prepare("SELECT code,is_archived FROM parties WHERE code='AR-1'").get();
ok(!!row && row.is_archived === 1, 'الأرشفة بتعلّم الصف وبتسيبه في الداتابيز (مفيش حذف)', row);
console.log('\n' + pass + ' ✓ / ' + fail + ' ✗');
fs.rmSync(DIR, { recursive: true, force: true });
process.exit(fail ? 1 : 0);
