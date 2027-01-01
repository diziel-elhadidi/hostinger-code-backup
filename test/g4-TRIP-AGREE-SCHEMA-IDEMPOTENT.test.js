'use strict';
// ============================================================================
// test/g4-TRIP-AGREE-SCHEMA-IDEMPOTENT.test.js — AGREE-SCHEMA-IDEMPOTENT
// (موافقة محمد ٢٨٥٢٣٩٩٧٥ على نشر الجدولين — وشرط main قبل النشر:
//  «السكيما بتتعمل بـ IF NOT EXISTS وبتشتغل مرتين من غير خطأ، والتست بيغطي النشر
//   على قاعدة فيها بيانات موجودة».)
//
// التست بيثبت تلات حاجات:
//  ١) تشغيل ensure() مرتين على نفس القاعدة = صفر خطأ (نفس العملية، نفس الحاجة).
//  ٢) تشغيل تاني كأنه «نشر جديد» (موديول جديد من الكاش + القاعدة فيها الأعمدة
//     والجدول خلاص) = صفر خطأ.
//  ٣) قاعدة **فيها بيانات موجودة**: النشر بيضيف الأعمدة/الجدول من غير ما يلمس صف
//     موجود، والقراءة والكتابة على الجديد بتشتغل بعدها.
// التشغيل: node test/g4-TRIP-AGREE-SCHEMA-IDEMPOTENT.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
let pass = 0, fail = 0;
const ok = (l, c, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 300) : '')); } else { pass++; console.log('ok ' + l); } };

const DIR = path.join(os.homedir(), '.dz-test-agree-schema');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assert: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

const D = require('../db');
let TA, CF;
try { TA = require('../tripagree'); } catch (e) { console.log('x AGREE-SCHEMA-IDEMPOTENT: tripagree مش موجود (' + e.message + ')'); console.log('\nالنتيجة: 0 ✓ / 1 ✗'); process.exit(1); }
CF = require('../custodyflow');

const cols = (t) => { try { return new Set(D.db.prepare('PRAGMA table_info("' + t + '")').all().map((r) => r.name)); } catch (e) { return new Set(); } };
const call = (fn) => { try { fn(); return null; } catch (e) { return String(e.message || e); } };

// موديول «نشر جديد»: بنمسح كاش الموديولين ونعيد التحميل — ده أقرب حاجة لتشغيل السيرفر تاني على نفس القاعدة
function redeploy() {
  for (const f of ['../tripagree', '../custodyflow']) { try { delete require.cache[require.resolve(f)]; } catch (e) { } }
  return { TA: require('../tripagree'), CF: require('../custodyflow') };
}

(async () => {
  const t = D.now();
  // قاعدة فيها بيانات موجودة قبل النشر: طرف + نقلة + عهدة + صف إقرار قديم
  D.db.prepare('INSERT INTO parties(code,name,type,status,created_at) VALUES(?,?,?,?,?)').run('PT-1', 'عميل موجود', 'عميل مباشر', 'نشط', t);
  D.db.prepare('INSERT INTO operations(code,status,start_date,notes,created_at) VALUES(?,?,?,?,?)').run('OP-OLD', 'تم التحميل', D.now().slice(0, 10), 'صف قديم قبل النشر', t);
  const before = D.db.prepare('SELECT * FROM operations WHERE code=?').get('OP-OLD');

  console.log('== AGREE-SCHEMA-IDEMPOTENT: تشغيل مرتين على نفس القاعدة ==');
  ok('التشغيل الأول من غير خطأ', call(() => { TA.ensure(); CF.ensure(); }) === null);
  ok('التشغيل التاني من غير خطأ (نفس العملية مرتين)', call(() => { TA.ensure(); CF.ensure(); }) === null);
  const c1 = cols('operations');
  ok('أعمدة agree_* اتعملت', ['agree_hash', 'agree_at', 'agree_by', 'agree_device', 'agree_total', 'agree_lines'].every((k) => c1.has(k)), [...c1].filter((x) => x.startsWith('agree')));
  ok('جدول طلبات الورقي اتعمل', cols('custody_paper_requests').size > 0);

  console.log('== AGREE-SCHEMA-IDEMPOTENT: نشر تاني على قاعدة فيها الأعمدة خلاص ==');
  let r = redeploy();
  ok('إعادة التحميل + ensure تاني من غير خطأ', call(() => { r.TA.ensure(); r.CF.ensure(); }) === null);
  r = redeploy();
  ok('وتالت مرة كمان من غير خطأ', call(() => { r.TA.ensure(); r.CF.ensure(); }) === null);
  const c2 = cols('operations');
  ok('مفيش عمود اتكرر أو اتغيّر', [...c1].filter((x) => x.startsWith('agree')).every((k) => c2.has(k)), [...c2].filter((x) => x.startsWith('agree')));

  console.log('== AGREE-SCHEMA-IDEMPOTENT: البيانات القديمة ما اتلمستش ==');
  const after = D.db.prepare('SELECT * FROM operations WHERE code=?').get('OP-OLD');
  ok('صف النقلة القديم زي ما هو (كل الأعمدة القديمة بنفس القيم)', Object.keys(before).every((k) => String(before[k]) === String(after[k])), { before: before.notes, after: after.notes });
  ok('والأعمدة الجديدة فاضية على الصف القديم (مفيش تأكيد وهمي)', after.agree_at == null && after.agree_hash == null, after.agree_at);
  ok('الطرف القديم موجود', !!D.db.prepare('SELECT code FROM parties WHERE code=?').get('PT-1'));

  console.log('== AGREE-SCHEMA-IDEMPOTENT: الكتابة على الجديد بتشتغل بعد النشر ==');
  const ins = call(() => D.db.prepare("INSERT INTO custody_paper_requests(operation,requested_by,source,at,created_at) VALUES(?,?,?,?,?)").run('OP-OLD', 'عميل موجود', 'client-app', D.now(), D.now()));
  ok('إدخال طلب ورقي على قاعدة منشورة حديثاً', ins === null, ins);
  const ins2 = call(() => D.db.prepare("INSERT INTO custody_paper_requests(operation,requested_by,source,at,created_at) VALUES(?,?,?,?,?)").run('OP-OLD', 'عميل موجود', 'staff', D.now(), D.now()));
  ok('وتاني كمان (الجدول مش unique بالغلط)', ins2 === null, ins2);
  const w = call(() => D.db.prepare("UPDATE operations SET agree_at=?, agree_hash=? WHERE code=?").run(D.now(), 'h1', 'OP-OLD'));
  ok('كتابة agree_* على صف قديم', w === null, w);
  const row = D.db.prepare('SELECT agree_at, agree_hash, notes FROM operations WHERE code=?').get('OP-OLD');
  ok('القيم اتكتبت والملاحظة القديمة لسه موجودة', !!row.agree_at && row.agree_hash === 'h1' && row.notes === 'صف قديم قبل النشر', row);

  console.log('\nالنتيجة: ' + pass + ' ✓ / ' + fail + ' ✗');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('FAILED: ' + (e && e.stack || e)); process.exit(1); });
