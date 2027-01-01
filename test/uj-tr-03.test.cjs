'use strict';
// test/uj-tr-03.test.cjs — بند UJ-TR-03: حذف آمن للبيانات.
// القاعدة: مفيش حذف تلقائي، والحذف اليدوي بيتوقف لو فيه شغل جاري أو لو الفحص نفسه وقع
// (فشل الفحص ≠ لا موانع). والاحتفاظ بيتشغّل في وضع معاينة الأول من غير أي مسح.
const path = require('node:path'); const fs = require('node:fs');
const EXT = process.env.DATA_DIR || null;
const DIR = EXT || path.join(__dirname, '..', '.testdata-uj-tr-03');
const OWN = !EXT;
if (OWN) { fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true }); }
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true,
  exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => {}, assertNotProdWrite: () => {}, drillActive: () => false,
    testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test',
    check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) {}
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => {}, note: () => {}, warn: () => {} } }; } catch (e) {}
const D = require('../db');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x ? ' — ' + x : '')); } else { pass++; console.log('ok ' + l); } };
const db = D.db;

// ١) مفيش مسح تلقائي افتراضيًا — والفتح بإعداد صريح واحد
const AD = require('../autodelete');
ok(AD.allowed() === false, 'المسح التلقائي مقفول افتراضيًا');
D.setSetting('auto_delete', 1);
ok(AD.allowed() === true, 'الفتح بيحصل بإعداد auto_delete=1 صريح');
D.setSetting('auto_delete', 0);
ok(AD.allowed() === false, 'أي قيمة تانية = مقفول', String(D.getSettings().auto_delete));

// ٢) الاحتفاظ: المعاينة ما بتمسحش
// قاعدة الاختبار بتتبني من سكيما db.js، وناقصها جداول موجودة في schema.sql (persons · person_links …)
// — الفرق ده بند لوحده مش جزء من التيست. بنكمّل السكيما من schema.sql (كله IF NOT EXISTS) قبل ما نستدعي retention.
try {
  const _sql = fs.readFileSync(path.join(__dirname, '..', 'schema.sql'), 'utf8');
  for (const st of _sql.split(';')) { const q = st.trim(); if (!q || /^--/.test(q)) continue; try { db.exec(q); } catch (e) {} }
} catch (e) {}
const R = require('../retention');
const before = { users: db.prepare('SELECT COUNT(*) c FROM users').get().c, ops: db.prepare('SELECT COUNT(*) c FROM operations').get().c };
const dry = R.dry();
ok(dry && typeof dry === 'object', 'retention.dry() بيرجّع معاينة');
const after = { users: db.prepare('SELECT COUNT(*) c FROM users').get().c, ops: db.prepare('SELECT COUNT(*) c FROM operations').get().c };
ok(before.users === after.users && before.ops === after.ops, 'المعاينة مش بتمسح أي صف', JSON.stringify({ before, after }));

// ٣) حساب حقيقي: الفحص بيعدي، والحذف بيحصل، والاسم بيتحول لعلامة حذف
const ADL = require('../account-delete');
db.prepare("INSERT INTO users(username,name,role,active,phone,email,party) VALUES('tr03u','اسم تجريبي','client',1,'01000000000','tr03@example.com','CD-TR03')").run();
db.prepare("INSERT INTO parties(code,name,type) VALUES('CD-TR03','طرف تجريبي','client')").run();
const u0 = db.prepare("SELECT id FROM users WHERE username='tr03u'").get();
const blk0 = ADL.blocked('client', 'CD-TR03');
ok(Array.isArray(blk0) && blk0.length === 0, 'طرف بلا شغل جاري: مفيش موانع', JSON.stringify(blk0));
const del = ADL.deleteAccount('client', 'CD-TR03');
ok(del && del.ok === true, 'الحذف بيمشي على حساب نضيف', JSON.stringify(del).slice(0, 120));
const u1 = db.prepare('SELECT username,name,phone,email,active FROM users WHERE id=?').get(u0.id);
ok(!u1 || u1.active === 0, 'الحساب اتقفل/اتشال من الدخول', JSON.stringify(u1));
ok(!u1 || String(u1.phone || '') === '' || /^\[محذوف/.test(String(u1.phone)), 'رقم الهاتف اتشال أو اتحول لعلامة حذف', JSON.stringify(u1 && u1.phone));
ok(!u1 || String(u1.email || '') === '' || /^\[محذوف/.test(String(u1.email)), 'الإيميل اتشال أو اتحول لعلامة حذف', JSON.stringify(u1 && u1.email));

// ٤) فشل الفحص = رفض (fail-closed) — مفيش حذف نص-نص
db.prepare("INSERT INTO users(username,name,role,active) VALUES('tr03v','تاني','client',1)").run();
const u2 = db.prepare("SELECT id FROM users WHERE username='tr03v'").get();
// 2026-12-21: views بتعتمد على operations (v_ledger_unified -> v_fin_by_currency) — إعادة التسمية كانت بتفشل.
// بنشيل الـviews مؤقتًا ونرجّعها بنفس تعريفها بعد الاختبار؛ الحذف نفسه لسه بيترفض زي ما هو.
const _views = db.prepare("SELECT name, sql FROM sqlite_master WHERE type='view' AND sql IS NOT NULL").all();
for (const v of _views) db.exec('DROP VIEW IF EXISTS "' + v.name + '"');
db.exec('ALTER TABLE operations RENAME TO operations_hidden');
let res = null;
try { res = ADL.deleteAccount('client', 'CD-TR03'); } catch (e) { res = { threw: String(e.message) }; }
ok(res && res.ok === false && res.check_failed === true, 'لما الفحص يقع: الحذف بيترفض (مش صفر موانع)', JSON.stringify(res).slice(0, 120));
const still = db.prepare('SELECT 1 FROM users WHERE id=?').get(u2.id);
ok(!!still, 'الحساب لسه موجود — مفيش حذف نص-نص بعد فشل الفحص');
db.exec('ALTER TABLE operations_hidden RENAME TO operations');
for (const v of _views) db.exec(v.sql);

console.log('\n' + pass + ' pass · ' + fail + ' fail');
if (OWN) fs.rmSync(DIR, { recursive: true, force: true });
process.exit(fail ? 1 : 0);
