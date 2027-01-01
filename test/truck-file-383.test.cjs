'use strict';
// needs: empty-db — التيست بيفترض قاعدة فاضية (بيانات البذر من القاعدة الحقيقية بتخليه يفشل في الران الكامل).
// test/truck-file-383.test.cjs — بند ٣٨٣: اكتمال ملف العربية ١٠٠٪ (مالك · سواق تابع للناقل · ترخيص · نوع · حمولة · وثيقة).
const path = require('node:path'); const fs = require('node:fs');
const EXT = process.env.DATA_DIR || null;
const DIR = EXT || process.env.TF_DIR || path.join(__dirname, '..', '.testdata-tf383');
const OWN = !EXT;
if (OWN) { fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true }); }
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true,
  exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => {}, assertNotProdWrite: () => {}, drillActive: () => false,
    testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test',
    check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) {}
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => {}, note: () => {}, warn: () => {} } }; } catch (e) {}
const D = require('../db');
const TF = require('../truckfile');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x ? ' — ' + x : '')); } else { pass++; console.log('ok ' + l); } };
const db = D.db;
const ymd = (d) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const future = ymd(new Date(Date.now() + 90 * 864e5)), past = ymd(new Date(Date.now() - 5 * 864e5));

db.exec("CREATE TABLE IF NOT EXISTS driver_links (truck TEXT, driver TEXT, status TEXT)");
db.exec("CREATE TABLE IF NOT EXISTS attachments (id INTEGER PRIMARY KEY AUTOINCREMENT, entity TEXT, ref_code TEXT, kind TEXT, name TEXT, mime TEXT, size INTEGER, stored TEXT, note TEXT, created_at TEXT, created_by TEXT, is_test INTEGER DEFAULT 0)");
db.prepare("INSERT INTO parties(code,name,type,status,approval) VALUES('SP-T','مالك عربية','مورد','نشط','معتمد')").run();
db.prepare("INSERT INTO drivers(code,name,status,approval) VALUES('DR-T','سواق','نشط','معتمد')").run();

// أعمدة موجودة على الحي ومش في سكيما الكود
for (const c of ['license_exp', 'license_no', 'license_status', 'rated_capacity_ton']) { try { db.exec('ALTER TABLE trucks ADD COLUMN ' + c + ' TEXT'); } catch (e) {} }
const cols = db.prepare('PRAGMA table_info(trucks)').all().map((c) => c.name);
const insTruck = (o) => { const use = Object.keys(o).filter((k) => cols.includes(k)); db.prepare('INSERT INTO trucks(' + use.join(',') + ') VALUES(' + use.map(() => '?').join(',') + ')').run(...use.map((k) => o[k])); };
// ١) مكتملة
insTruck({ code: 'TR-FULL', plate: 'ABC-123', type: 'تريلا', supplier: 'SP-T', license_exp: future, rated_capacity_ton: 40, status: 'متاحة' });
db.prepare("INSERT INTO driver_links(truck,driver,status) VALUES('TR-FULL','DR-T','active')").run();
db.prepare("INSERT INTO attachments(entity,ref_code,kind,name,stored,created_at) VALUES('trucks','TR-FULL','ترخيص','lic.jpg','x',?)").run(new Date().toISOString());
// ٢) ناقصة: مفيش سواق ولا وثيقة ولا حمولة، وترخيص منتهي
insTruck({ code: 'TR-PART', plate: 'XYZ-9', type: 'تريلا', supplier: 'SP-T', license_exp: past, status: 'متاحة' });
// ٣) ناقصة تمامًا
insTruck({ code: 'TR-EMPTY', status: 'متاحة' });

// ---- ١) المكتملة ١٠٠٪ ----
const full = TF.check('TR-FULL');
ok(full.ok === true && full.pct === 100, 'العربية المكتملة ١٠٠٪', JSON.stringify({ pct: full.pct, missing: full.missing }));
ok(full.driver === 'DR-T', 'السواق المربوط ظاهر في الملف');

// ---- ٢) الناقصة: بالاسم مش برقم ----
const part = TF.check('TR-PART');
ok(part.ok === false, 'الناقصة مش ١٠٠٪');
ok(part.missing.includes('سواق تابع للناقل'), 'الناقص فيه «سواق تابع للناقل»', JSON.stringify(part.missing));
ok(part.missing.includes('ترخيص ساري'), 'الترخيص المنتهي بيظهر ناقص');
ok(part.missing.includes('حمولة مقدرة (طن)') && part.missing.includes('وثيقة مرفوعة (ترخيص/تأمين)'), 'الحمولة والوثيقة ناقصين', JSON.stringify(part.missing));
ok(part.pct > 0 && part.pct < 100, 'النسبة بين ٠ و١٠٠', String(part.pct));

// ---- ٣) الفارغة ----
const empty = TF.check('TR-EMPTY');
ok(empty.pct < 50 && empty.missing.length >= 4, 'العربية الفارغة ناقصها أغلب الحقول', String(empty.pct));
ok(TF.check('TR-NOPE').ok === false, 'كود مش موجود = مش مكتمل (مش انهيار)');

// ---- ٤) الإجمالي ----
const a = TF.all({});
ok(a.total === 3 && a.complete === 1 && a.incomplete === 2, 'الإجمالي ٣: مكتملة ١ وناقصة ٢', JSON.stringify({ t: a.total, c: a.complete, i: a.incomplete }));
ok(a.complete_pct === 33.3, 'نسبة الاكتمال ٣٣.٣٪', String(a.complete_pct));
ok(TF.all({ only_incomplete: true }).rows.length === 2, 'فلتر «الناقص بس» بيرجع ٢');

// ---- ٥) الصلاحيات ----
(async () => {
  const mk = (u, p) => { let sent = null; return { ctx: { req: { url: '/api/truck-file' }, res: {}, p: p || ['truck-file'], method: 'GET', u, send: (r, c, b) => { sent = { c, b }; }, forbid: (m) => Object.assign(new Error(m || 'forbidden'), { status: 403 }), bad: (m) => Object.assign(new Error(m), { status: 400 }), nf: (m) => Object.assign(new Error(m || 'nf'), { status: 404 }) }, out: () => sent }; };
  let x = mk({ id: 9, username: 'sales1', role: 'sales' });
  let code = 0; try { await TF.route(x.ctx); } catch (e) { code = e.status; }
  ok(code === 403, 'السيلز ممنوع من فحص ملف العربيات', String(code));
  x = mk({ id: 4, username: 'data1', role: 'data' });
  await TF.route(x.ctx);
  ok(x.out() && x.out().c === 200 && typeof x.out().b.total === 'number', 'مسؤول البيانات بيشوف الفحص');
  console.log('\n' + pass + ' ناجح، ' + fail + ' فاشل');
  process.exit(fail ? 1 : 0);
})();
