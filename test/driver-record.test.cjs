'use strict';
// test/driver-record.test.cjs — بند 384: سجل سواق الناقل مكتمل قبل أول نقلة (رخصة + سجل تجاري + تأمين، والتحقق على ديزل)
//   اللي بيتأكد هنا على قاعدة حقيقية: البوابة مقفولة افتراضيًا (مفيش قفل مفاجئ على نقلات قائمة)،
//   ولما docs_gate_enforce = true السواق اللي مستنداته مش معتمدة بيتقفل، وأول ما تتاعتمد بيفتح.
//   بيشتغل على قاعدة فاضية في .testdata384 جوّه الشجرة، مش على test ولا prod.
const path = require('node:path');
const fs = require('node:fs');

const DIR = path.join(__dirname, '..', '.testdata384');
fs.rmSync(DIR, { recursive: true, force: true });
fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR;
process.env.NODE_ENV = 'test';

let egPath = null; try { egPath = require.resolve('../envguard'); } catch (e) { egPath = null; }
if (egPath) require.cache[egPath] = {
  id: egPath, filename: egPath, loaded: true,
  exports: {
    ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW',
    assertBoot: () => {}, assertNotProdWrite: () => {}, drillActive: () => false,
    testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test',
    envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }),
  },
};

const D = require('../db');
const CG = require('../cargo');
const LG = require('../licgate');

let pass = 0, fail = 0;
const t = (label, fn) => { try { fn(); console.log('✓ ' + label); pass++; } catch (e) { console.log('✗ ' + label + ' — ' + e.message); fail++; } };
const plus = (n) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
const has = (r, field) => (r.issues || []).some((i) => i.field === field);

CG.seedIfEmpty();

const SP = D.insert('parties', { code: 'SP-384', name: 'ناقل سليم', type: 'مورد', supplier_class: 'عام', transport_license: 'TL-9', transport_license_exp: plus(200), status: 'نشط', approval: 'معتمد', is_test: 0 }, 'test');
const TR = D.insert('trucks', { code: 'TR-384', head_plate: 'ن ق ل 384', type: 'تريلا ستارة', body_type: 'ستائر', tons: 30, supplier: SP, status: 'متاحة', approval: 'معتمد', head_exp: plus(300), insurance_exp: plus(300), is_test: 0 }, 'test');
const DR = D.insert('drivers', { code: 'DR-384', name: 'سواق الناقل', license_no: 'L9', license_exp: plus(300), status: 'نشط', approval: 'معتمد', is_test: 0 }, 'test');
D.db.prepare("INSERT INTO driver_links(driver,truck,status) VALUES(?,?,?)").run(DR, TR, 'active');
D.bump();

// عمود review على المرفقات (بيتضاف في التشغيل العادي من مسار اعتماد المستندات)
try { D.db.exec('ALTER TABLE attachments ADD COLUMN review TEXT'); } catch (e) {}
try { D.db.exec('ALTER TABLE attachments ADD COLUMN review_by TEXT'); } catch (e) {}
try { D.db.exec('ALTER TABLE attachments ADD COLUMN review_at TEXT'); } catch (e) {}
const doc = (entity, ref, kind, review) => D.db.prepare('INSERT INTO attachments(entity,ref_code,kind,name,mime,size,stored,created_at,review) VALUES(?,?,?,?,?,?,?,?,?)')
  .run(entity, ref, kind, kind + '.pdf', 'application/pdf', 1000, '/tmp/' + kind, D.now(), review || null);

// ===== ١) البوابة مقفولة افتراضيًا: مفيش قفل مفاجئ =====
t('384: البوابة مقفولة افتراضيًا — النقلة بتعدي والسواق من غير مستندات معتمدة', () => {
  const r = LG.check({ truck: TR, driver: DR });
  if (!r.ok) throw new Error('اتقفلت من غير ما البوابة تتفعّل: ' + r.issues.map((i) => i.msg).join(' · '));
});

// ===== ٢) بتفعيل البوابة: السواق من غير سجل/تأمين معتمدين يتقفل =====
D.setSetting('docs_gate_enforce', true, 'test');
t('384: بتفعيل البوابة — السواق من غير سجل تجاري وتأمين معتمدين بيتقفل', () => {
  const r = LG.check({ truck: TR, driver: DR });
  if (r.ok) throw new Error('عدّت وهي المفروض تتقفل');
  if (!has(r, 'doc_registry')) throw new Error('ناقص قفل السجل التجاري: ' + JSON.stringify(r.issues.map((i) => i.field)));
  if (!has(r, 'doc_insurance')) throw new Error('ناقص قفل تأمين السواق: ' + JSON.stringify(r.issues.map((i) => i.field)));
  if (!has(r, 'doc_face')) throw new Error('ناقص قفل صورة وش السواق');
});
t('384: بتفعيل البوابة — مستند الشاحنة (رخصة/تأمين) مطلوب كمان', () => {
  const r = LG.check({ truck: TR, driver: DR });
  if (!has(r, 'doc_license')) throw new Error('ناقص قفل مستند رخصة العربية');
});

// ===== ٣) الاعتماد بيفتح: نفس السواق بعد اعتماد المستندات =====
doc('drivers', DR, 'بطاقة / سجل تجاري', 'معتمد');
doc('drivers', DR, 'تأمين', 'معتمد');
doc('trucks', TR, 'رخصة عربية', null);
doc('trucks', TR, 'التأمين', null);
D.db.prepare('UPDATE drivers SET face_ref_doc=?, face_ref_approved=? WHERE code=?').run('DOC-FACE-1', 'admin:test', DR);
D.bump();
t('384: بعد اعتماد السجل التجاري والتأمين وصورة الوش ومستندات العربية — النقلة بتعدي', () => {
  const r = LG.check({ truck: TR, driver: DR });
  if (!r.ok) throw new Error('لسه مقفولة: ' + r.issues.map((i) => i.msg).join(' · '));
});

// ===== ٤) مستند مرفوع بس مش معتمد = مش كفاية =====
t('384: مستند سجل تجاري مرفوع من غير اعتماد مش بيكفي', () => {
  D.db.prepare("UPDATE attachments SET review=NULL WHERE entity='drivers' AND ref_code=? AND kind='بطاقة / سجل تجاري'").run(DR);
  D.bump();
  const r = LG.check({ truck: TR, driver: DR });
  if (r.ok) throw new Error('مستند غير معتمد عدّى');
  if (!has(r, 'doc_registry')) throw new Error('مفيش قفل سجل تجاري');
  D.db.prepare("UPDATE attachments SET review='معتمد' WHERE entity='drivers' AND ref_code=? AND kind='بطاقة / سجل تجاري'").run(DR);
  D.bump();
});


// ===== ٥) التنبيه (مش القفل): النواقص تظهر في اللوحة حتى والباب مقفول =====
D.setSetting('docs_gate_enforce', false, 'test');
const TR2 = D.insert('trucks', { code: 'TR-385', head_plate: 'ن ق ل 385', type: 'تريلا ستارة', body_type: 'ستائر', tons: 30, supplier: SP, status: 'متاحة', approval: 'معتمد', head_exp: plus(300), insurance_exp: plus(300), is_test: 0 }, 'test');
const DR2 = D.insert('drivers', { code: 'DR-385', name: 'سواق من غير مستندات', license_no: 'L8', license_exp: plus(300), status: 'نشط', approval: 'معتمد', is_test: 0 }, 'test');
D.db.prepare("INSERT INTO driver_links(driver,truck,status) VALUES(?,?,?)").run(DR2, TR2, 'active');
const OP = D.insert('operations', { date: plus(0), start_date: plus(0), truck: TR2, driver: DR2, supplier: SP, status: 'جاري التنفيذ', from_place: 'القاهرة', to_place: 'الإسكندرية' }, 'test');
D.bump();
t('384: docsMissingTrips بيعرض النقلة الناقصة والبوابة مقفولة (تنبيه مش قفل)', () => {
  const dm = LG.docsMissingTrips({ limit: 50 });
  const hit = (dm.rows || []).find((x) => x.code === OP);
  if (!hit) throw new Error('النقلة الناقصة مش ظاهرة في التنبيه: ' + JSON.stringify(dm.rows.map((r) => r.code)));
  if (!(hit.missing || []).length) throw new Error('مفيش نواقص مكتوبة');
  const r = LG.check({ truck: TR, driver: DR });
  if (!r.ok) throw new Error('البوابة اتقفلت وهي المفروض مقفولة');
});
t('384: docsMissingOf بيرجّع النواقص بالاسم لعربية/سواق', () => {
  const miss = LG.docsMissingOf(TR2, DR2);
  if (!miss.length) throw new Error('مفيش نواقص');
  if (!miss.some((m) => /السجل التجاري|رخصة العربية/.test(m.msg))) throw new Error('النواقص مش بالاسم: ' + JSON.stringify(miss));
});

console.log('\n' + pass + ' نجح · ' + fail + ' فشل');
try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) {}
process.exit(fail ? 1 : 0);
