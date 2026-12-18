'use strict';
// test/driver-docs-review.test.cjs — بند 495: التحقق من مستندات سواقين الناقلين
//   العيب الأصلي: شاشة مراجعة الموظفين كانت بتسرد وتعتمد المستندات الاختيارية بس،
//   فمحاولة اعتماد «رخصة قيادة» أو «بطاقة / سجل تجاري» كانت ترجع 404 «المستند غير موجود».
//   الاختبار ده بينادي مسار driver.route الحقيقي على قاعدة حقيقية، مش نسخة من المنطق.
const path = require('node:path');
const fs = require('node:fs');

const DIR = path.join(__dirname, '..', '.testdata495');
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
const DRV = require('../driver');

let pass = 0, fail = 0;
const t = (label, fn) => { try { fn(); console.log('✓ ' + label); pass++; } catch (e) { console.log('✗ ' + label + ' — ' + e.message); fail++; } };
const plus = (n) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);

const DR = D.insert('drivers', { code: 'DR-495', name: 'سواق الناقل', license_no: 'L5', license_exp: plus(200), status: 'نشط', approval: 'معتمد', is_test: 0 }, 'test');
D.bump();
try { D.db.exec('ALTER TABLE attachments ADD COLUMN review TEXT'); } catch (e) {}
try { D.db.exec('ALTER TABLE attachments ADD COLUMN review_by TEXT'); } catch (e) {}
try { D.db.exec('ALTER TABLE attachments ADD COLUMN review_at TEXT'); } catch (e) {}
try { D.db.exec('ALTER TABLE attachments ADD COLUMN review_note TEXT'); } catch (e) {}
const att = (kind) => Number(D.db.prepare('INSERT INTO attachments(entity,ref_code,kind,name,mime,size,stored,created_at) VALUES(?,?,?,?,?,?,?,?)')
  .run('drivers', DR, kind, kind + '.pdf', 'application/pdf', 1000, '/tmp/' + kind, D.now()).lastInsertRowid);

const U = { role: 'admin', username: 'tester', name: 'tester' };
const bad = (m) => Object.assign(new Error(m), { status: 400 });
const forbid = (m) => Object.assign(new Error(m), { status: 403 });
const nf = (m) => Object.assign(new Error(m), { status: 404 });

// نداء مسار المراجعة الحقيقي
async function review(id, body) {
  let out = null, err = null;
  const ctx = {
    req: {}, res: {}, url: new URL('http://x/'), p: ['driver-accounts', 'docs', String(id), 'review'], method: 'POST', u: U,
    send: (res, code, b) => { out = { code, body: b }; return true; },
    readBody: async () => body || {}, bad, forbid, nf,
  };
  try { const handled = await DRV.route(ctx); if (!handled) err = new Error('المسار مرجّعش true'); } catch (e) { err = e; }
  return { out, err };
}

(async () => {
  const licenseId = att('رخصة قيادة');
  const registryId = att('بطاقة / سجل تجاري');
  const otherId = att('مستند غريب');

  let r = await review(licenseId, { status: 'ok' });
  t('495: اعتماد «رخصة قيادة» بيمشي (كان 404 قبل الإصلاح)', () => {
    if (r.err) throw new Error(r.err.message + ' (كود ' + (r.err.status || '?') + ')');
    const row = D.db.prepare('SELECT review FROM attachments WHERE id=?').get(licenseId);
    if (row.review !== 'معتمد') throw new Error('الحالة مش معتمد: ' + row.review);
  });

  r = await review(registryId, { status: 'ok' });
  t('495: اعتماد «بطاقة / سجل تجاري» بيمشي', () => {
    if (r.err) throw new Error(r.err.message + ' (كود ' + (r.err.status || '?') + ')');
    const row = D.db.prepare('SELECT review FROM attachments WHERE id=?').get(registryId);
    if (row.review !== 'معتمد') throw new Error('الحالة مش معتمد: ' + row.review);
  });

  r = await review(licenseId, { status: 'no', note: 'الصورة مش واضحة' });
  t('495: الرفض بيتسجل بسببه', () => {
    if (r.err) throw new Error(r.err.message);
    const row = D.db.prepare('SELECT review,review_note FROM attachments WHERE id=?').get(licenseId);
    if (row.review !== 'مرفوض' || !String(row.review_note || '').trim()) throw new Error('الرفض مش متسجل: ' + JSON.stringify(row));
  });

  r = await review(otherId, { status: 'ok' });
  t('495: نوع مش في قايمة المراجعة بيترفض بـ404 (القايمة لسه محكمة)', () => {
    if (!r.err) throw new Error('اتقبل وهو المفروض يترفض');
    if (r.err.status !== 404) throw new Error('كود الغلط ' + r.err.status + ' بدل 404');
  });

  console.log('\n' + pass + ' نجح · ' + fail + ' فشل');
  try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) {}
  process.exit(fail ? 1 : 0);
})();
