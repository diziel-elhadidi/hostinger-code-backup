'use strict';
// test/docsgate-insure-approve-1222.test.js — 2026-12-22 (أمر main): مسار اعتماد مستند تأمين العربية.
// قبل التغيير: trucklicence.reviewDoc كان بيرفض أي نوع برّا FILE_KINDS، و«التأمين» مكانتش فيها،
// ومفيش أي راوت تاني بيعدّل review على مرفق عربية — يعني مستند التأمين كان مستحيل يتعتمد،
// وبوابة المستندات بتطلب تأمين معتمد = قفل دايم على كل عربية مهما راجعوا.
// التيست ده على قاعدة حقيقية: الاعتماد من نفس شاشة ملف العربية، والبوابة بتفتح بعده، والرفض بيقفلها تاني.
const path = require('node:path');
const fs = require('node:fs');

const DIR = path.join(__dirname, '..', '.testdata-insure1222');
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
const TL = require('../trucklicence');
const LG = require('../licgate');

let pass = 0, fail = 0;
const t = (label, fn) => { try { fn(); console.log('✓ ' + label); pass++; } catch (e) { console.log('✗ ' + label + ' — ' + e.message); fail++; } };
const plus = (n) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
const has = (r, f) => (r || []).some((i) => i.field === f);

D.db.exec('CREATE TABLE IF NOT EXISTS truck_doc_status (id INTEGER PRIMARY KEY AUTOINCREMENT, truck TEXT NOT NULL, kind TEXT NOT NULL, state TEXT NOT NULL, doc_id INTEGER, reason TEXT, reviewed_by TEXT, reviewed_at TEXT, UNIQUE(truck,kind))');
const SP = D.insert('parties', { code: 'SP-INS', name: 'ناقل تأمين', type: 'مورد', supplier_class: 'عام', transport_license: 'TL-9', transport_license_exp: plus(200), status: 'نشط', approval: 'معتمد', is_test: 0 }, 'test');
const TR = D.insert('trucks', { code: 'TR-INS', head_plate: 'ت أ م 1222', type: 'تريلا ستارة', body_type: 'ستائر', tons: 30, supplier: SP, status: 'متاحة', approval: 'معتمد', head_exp: plus(300), insurance_exp: plus(300), is_test: 0 }, 'test');
const doc = (entity, ref, kind, review) => D.db.prepare('INSERT INTO attachments(entity,ref_code,kind,name,mime,size,stored,created_at,review) VALUES(?,?,?,?,?,?,?,?,?)')
  .run(entity, ref, kind, kind + '.pdf', 'application/pdf', 1000, '/tmp/' + kind, D.now(), review || null);
doc('trucks', TR, 'رخصة عربية', 'معتمد');
doc('trucks', TR, 'التأمين', null);
D.setSetting('docs_gate_enforce', true, 'test');
const ACT = { username: 'ops1', role: 'operations', name: 'مشغّل' };

t('قبل الاعتماد: التأمين مرفوع وغير معتمد = العربية مرفوضة', () => {
  if (!has(LG.docsIssues(TR, null), 'doc_insurance')) throw new Error('التأمين غير المعتمد عدّى');
});
t('«التأمين» بقت من أنواع ملف العربية اللي الشاشة بتعتمدها', () => {
  if (TL.FILE_KINDS.indexOf('التأمين') < 0) throw new Error('التأمين لسه مش في FILE_KINDS');
});
t('اعتماد التأمين من الشاشة (reviewDoc approve) بيفتح البوابة', () => {
  TL.reviewDoc(TR, 'التأمين', 'approve', null, ACT);
  const r = LG.docsIssues(TR, null);
  if (r.length) throw new Error('لسه مقفولة: ' + r.map((i) => i.msg).join(' · '));
});
t('ملف العربية بقى فيه صف تأمين معتمد', () => {
  const f = TL.fileBlock(TR);
  const ins = (f.docs || []).find((d) => d.kind === 'التأمين');
  if (!ins) throw new Error('مفيش صف تأمين في ملف العربية');
  if (ins.state !== 'approved') throw new Error('حالة التأمين ' + ins.state);
});
t('رفض التأمين بسبب بيرجّع القفل', () => {
  TL.reviewDoc(TR, 'التأمين', 'reject', 'وثيقة منتهية', ACT);
  if (!has(LG.docsIssues(TR, null), 'doc_insurance')) throw new Error('الرفض ما قفلش');
});
t('نوع مستند مش من ملف المركبة لسه مرفوض في الشاشة', () => {
  let threw = false;
  try { TL.reviewDoc(TR, 'نوع غريب', 'approve', null, ACT); } catch (e) { threw = e.code === 'DOC_KIND' || /ملف المركبة/.test(e.message); }
  if (!threw) throw new Error('الشاشة اعتمدت نوع مش من ملف المركبة');
});

console.log('\n' + pass + ' نجح · ' + fail + ' فشل');
try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) {}
process.exit(fail ? 1 : 0);
