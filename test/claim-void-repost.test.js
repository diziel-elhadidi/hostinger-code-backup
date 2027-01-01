'use strict';
// ١ يناير ٢٠٢٧ — عيب فلوس (قرار main بعد جرد مسارات القيد): قيد مطالبة النزاع كان بيتقفل للأبد.
//   POST /api/ledger/:code/void بيلغي القيد، وincidents.claim_ledger بيفضل مربوط بالقيد الملغي،
//   والفحص في claims.js كان بيسأل «الصف موجود؟» مش «الصف حي؟» ⇒ المطالبة ما ينفعش تتقيد تاني أبدًا.
// المطلوب: قيد ملغي ⇒ إعادة القيد تنجح (قيد جديد + claim_ledger يتحدّث)، وقيد حي ⇒ ترفض زي الأول.
// node test/claim-void-repost.test.js
process.env.FORCE_TEST_FILTER = '0';
const path = require('node:path');
const fs = require('node:fs');

const DIR = process.env.CLAIMVOIDTEST_DIR || path.join(__dirname, '..', '.testdata-claim-void');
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
const CL = require('../claims');

const U = { username: 'acc1', role: 'accountant', name: 'محاسب' };
const results = [];
function ok(name, cond, extra) { results.push({ name, pass: !!cond }); console.log((cond ? '  ✓ ' : '  ✗ ') + name + (cond ? '' : '  ' + (extra || ''))); }
const bad = (m) => { const e = new Error(m); e.status = 400; return e; };
const nf = (m) => { const e = new Error(m); e.status = 404; return e; };
const rawInsert = (table, vals) => {
  const cols = D.db.prepare('PRAGMA table_info(' + table + ')').all().map((c) => c.name).filter((n) => vals[n] !== undefined);
  D.db.prepare('INSERT INTO ' + table + '(' + cols.join(',') + ') VALUES(' + cols.map(() => '?').join(',') + ')').run(...cols.map((k) => vals[k]));
};
const incRow = (code) => D.db.prepare('SELECT * FROM incidents WHERE code=?').get(code);
const liveLedgers = () => D.db.prepare("SELECT * FROM ledger WHERE type='فاتورة عميل' AND COALESCE(void,'')<>'نعم'").all();
const post = (code) => CL.postClaim(code, U, { type: 'فاتورة عميل', currency: 'EGP' }, bad, nf);

(async () => {
  D.setSetting('lists', { ledger_types: ['فاتورة عميل', 'تحصيل من عميل', 'سداد لمورد', 'فاتورة مورد'] });
  rawInsert('parties', { code: 'P-DSP', type: 'عميل', name: 'عميل نزاع', name_ar: 'عميل نزاع', currency: 'EGP', created_at: new Date().toISOString(), is_test: 0 });
  rawInsert('incidents', { code: 'INC-1', title: 'تلف بضاعة', status: 'جاري التنفيذ', party: 'P-DSP', claim: 4000, created_at: new Date().toISOString(), is_test: 0 });

  // ===== ١) أول قيد =====
  console.log('== ١) المطالبة بتتقيد مرة واحدة ==');
  const r1 = post('INC-1');
  ok('القيد اتعمل', !!r1 && !!r1.ledger, JSON.stringify(r1));
  ok('والحادث اتربط بكوده', String(incRow('INC-1').claim_ledger || '') === String(r1.ledger), incRow('INC-1').claim_ledger);
  const lg1 = D.db.prepare('SELECT * FROM ledger WHERE code=?').get(r1.ledger);
  ok('القيد بانتظار الاعتماد (مش داخل حساب)', lg1 && lg1.review === 'بانتظار الاعتماد', lg1 && lg1.review);
  let t = null; try { post('INC-1'); } catch (e) { t = e; }
  ok('قيد حي ⇒ محاولة تانية مرفوضة', !!t && /اتقيدت بالفعل/.test(t.message), t && t.message);
  ok('ومفيش قيد تاني على الحادث', liveLedgers().length === 1, 'live=' + liveLedgers().length);

  // ===== ٢) إلغاء القيد من المسار العام =====
  console.log('== ٢) إلغاء القيد من شاشة الدفتر ==');
  D.update('ledger', r1.ledger, { void: 'نعم', void_reason: 'قيد المطالبة غلط — المبلغ اتغير', void_by: 'accmgr1', void_at: '2027-01-01' }, 'accmgr1');
  ok('القيد بقى ملغي', String(D.db.prepare('SELECT void FROM ledger WHERE code=?').get(r1.ledger).void || '').trim() === 'نعم');
  ok('والحادث لسه مربوط بالقيد الملغي (ده اللي كان بيسدّ الباب)', String(incRow('INC-1').claim_ledger || '') === String(r1.ledger));

  // ===== ٣) إعادة القيد =====
  console.log('== ٣) إعادة القيد بعد الإلغاء ==');
  const r2 = post('INC-1');
  ok('إعادة القيد نجحت', !!r2 && !!r2.ledger && String(r2.ledger) !== String(r1.ledger), JSON.stringify(r2));
  ok('وclaim_ledger اتحدّث على القيد الجديد', String(incRow('INC-1').claim_ledger || '') === String(r2.ledger), incRow('INC-1').claim_ledger);
  ok('والقيد القديم لسه في الدفتر (ملغي بدليله — مفيش حذف)', String(D.db.prepare('SELECT void FROM ledger WHERE code=?').get(r1.ledger).void || '').trim() === 'نعم');
  const live = liveLedgers();
  ok('قيد حي واحد بس للحادث', live.length === 1 && String(live[0].code) === String(r2.ledger), JSON.stringify(live.map((x) => x.code)));
  ok('القيد الجديد بانتظار الاعتماد', D.db.prepare('SELECT review FROM ledger WHERE code=?').get(r2.ledger).review === 'بانتظار الاعتماد');
  const aud = D.db.prepare("SELECT * FROM audit WHERE action='incident_claim_post' AND code='INC-1' ORDER BY id DESC").all();
  ok('التدقيق سجّل إن القيد الجديد بدل القديم', aud.length >= 2 && String(aud[0].detail || '').indexOf(String(r1.ledger)) >= 0, aud[0] && aud[0].detail);

  // ===== ٤) بعد الإعادة: القيد الحي بيسدّ تاني =====
  console.log('== ٤) القيد الحي بيسدّ المحاولة التالتة ==');
  t = null; try { post('INC-1'); } catch (e) { t = e; }
  ok('محاولة تالتة مرفوضة', !!t && /اتقيدت بالفعل/.test(t.message), t && t.message);
  ok('ولسه قيد حي واحد بس', liveLedgers().length === 1, 'live=' + liveLedgers().length);

  // ===== ٥) إلغاء مزدوج ثم إعادة =====
  console.log('== ٥) إلغاء التاني كمان ثم إعادة ==');
  D.update('ledger', r2.ledger, { void: 'نعم', void_reason: 'إلغاء تاني', void_by: 'accmgr1', void_at: '2027-01-01' }, 'accmgr1');
  const r3 = post('INC-1');
  ok('إعادة تالتة نجحت', !!r3 && !!r3.ledger && String(r3.ledger) !== String(r2.ledger), JSON.stringify(r3));
  ok('قيد حي واحد بس', liveLedgers().length === 1);
  ok('واتنين ملغيين محفوظين في الدفتر', D.db.prepare("SELECT COUNT(*) c FROM ledger WHERE type='فاتورة عميل' AND COALESCE(void,'')='نعم'").get().c === 2);

  const failed = results.filter((x) => !x.pass);
  console.log('\n== النتيجة: ' + (results.length - failed.length) + '/' + results.length + ' ناجح ==');
  if (failed.length) { console.log('فاشل: ' + failed.map((f) => f.name).join(' | ')); process.exit(1); }
})().catch((e) => { console.error('CRASH: ' + (e && e.stack || e)); process.exit(1); });
