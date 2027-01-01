'use strict';
// ١ يناير ٢٠٢٧ — نفس عيب دفعة الفاتورة، على إيصال العربون (قرار main بعد مراجعة الأولى):
//   deposit_receipts مربوط بحركة تحصيل واحدة (ledger_code)، والإلغاء كان بيعلم الإيصال «ملغاة» بس
//   ويسيب التحصيل حي في الدفتر ⇒ إيصال ملغى في إيد العميل وفلوس لسه محسوبة في الكشف.
// التيست ده بيثبت: الإلغاء بيلغي القيد في نفس المعاملة، الإيصال وحده مابيلمسش القيد،
//   الإلغاء مرتين ما بيعملش حاجة تانية، قيد مفقود ⇒ توقف، وقيد ملغي خلاص ⇒ مفيش لصق تاني.
// بيشتغل على قاعدة فاضية في .testdata-dep-void — مش على test ولا prod.
process.env.FORCE_TEST_FILTER = '0';
const path = require('node:path');
const fs = require('node:fs');

const DIR = process.env.DEPVOIDTEST_DIR || path.join(__dirname, '..', '.testdata-dep-void');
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
const DR = require('../depositreceipts');
const K = require('../compute');

const U = { acc: { username: 'acc1', role: 'accountant' }, mgr: { username: 'accmgr1', role: 'acc_mgr' } };
const results = [];
function ok(name, cond, extra) { results.push({ name, pass: !!cond }); console.log((cond ? '  ✓ ' : '  ✗ ') + name + (cond ? '' : '  ' + (extra || ''))); }
const ledgerRow = (code) => D.db.prepare('SELECT * FROM ledger WHERE code=?').get(code);
const voidMarks = (notes) => (String(notes || '').match(/— ملغى: /g) || []).length;

// تحصيل معتمد جاهز في الدفتر (نفس اللي collect.js بيكتبه)
function mkCollect(code, party, net, opts) {
  const o = opts || {};
  D.insert('ledger', { code: code, date: o.date || '2026-12-30', type: 'تحصيل من عميل', party: party, net: net, currency: 'EGP', method: 'كاش', review: o.review || 'معتمد', is_test: 0, notes: o.notes || null }, 'test-harness');
  return code;
}

(async () => {
  D.db.prepare("INSERT INTO parties(code,type,name,name_ar,created_at,is_test) VALUES('P-DEP','عميل','عميل عربون','عميل عربون',?,0)").run(new Date().toISOString());
  DR.ensure();

  // ===== ١) الإيصال لوحده مابيلمسش القيد =====
  console.log('== ١) الإيصال مش حركة فلوس ==');
  mkCollect('LG-D1', 'P-DEP', 5000);
  const r1 = DR.create({ ledger_code: 'LG-D1' }, U.acc);
  ok('الإيصال اتصدر', r1 && /^DR-2026-/.test(r1.code), r1 && r1.code);
  ok('القيد لسه حي بعد إصدار الإيصال', String(ledgerRow('LG-D1').void || '').trim() !== 'نعم', 'void=' + ledgerRow('LG-D1').void);
  const stBefore = K.statement('P-DEP');
  ok('كشف الحساب بيعرض التحصيل', !!stBefore && stBefore.lines.filter((l) => l.kind === 'pay').length === 1, JSON.stringify(stBefore && stBefore.lines.map((l) => l.kind)));

  // ===== ٢) الإلغاء بيلغي التحصيل في نفس المعاملة =====
  console.log('== ٢) إلغاء الإيصال بيلغي القيد ==');
  const v1 = DR.voidNote(r1.code, { reason: 'اتسجل على التحصيل الغلط' }, U.mgr);
  ok('الإيصال بقى «ملغاة»', v1 && v1.status === 'ملغاة', v1 && v1.status);
  const lg1 = ledgerRow('LG-D1');
  ok('القيد بقى void=«نعم»', String(lg1.void || '').trim() === 'نعم', 'void=' + lg1.void);
  ok('سبب الإلغاء اتكتب على القيد', /— ملغى: /.test(String(lg1.notes || '')) && /الغلط/.test(String(lg1.notes || '')), String(lg1.notes));
  ok('الرد بيرجّع كود القيد', v1 && v1.ledger && v1.ledger.code === 'LG-D1', JSON.stringify(v1 && v1.ledger));
  const stAfter = K.statement('P-DEP');
  ok('كشف الحساب مابقاش يعرض التحصيل', !!stAfter && stAfter.lines.filter((l) => l.kind === 'pay').length === 0, JSON.stringify(stAfter && stAfter.lines.map((l) => l.kind)));
  const pk = DR.pickable({});
  ok('التحصيل خرج من قايمة الإيصالات الممكنة', !pk.rows.some((r) => r.ledger_code === 'LG-D1'), JSON.stringify(pk.rows.map((r) => r.ledger_code)));
  const alog = D.db.prepare("SELECT * FROM audit WHERE action='deposit_receipt_void' AND code=?").get(r1.code);
  ok('سطر التدقيق فيه كود القيد وإنه اتلغى', !!alog && String(alog.detail || '').indexOf('LG-D1') >= 0 && /"ledger_void":true/.test(String(alog.detail || '')), alog && alog.detail);

  // ===== ٣) إلغاء مرتين =====
  console.log('== ٣) إعادة الإلغاء = لا أثر تاني ==');
  const notes1 = String(ledgerRow('LG-D1').notes || '');
  let t = null; try { DR.voidNote(r1.code, { reason: 'محاولة تانية' }, U.mgr); } catch (e) { t = e; }
  ok('إلغاء تاني بيترفض', !!t && /ملغى بالفعل/.test(t.message), t && t.message);
  ok('ملاحظات القيد ما اتكررتش', String(ledgerRow('LG-D1').notes || '') === notes1 && voidMarks(ledgerRow('LG-D1').notes) === 1, 'marks=' + voidMarks(ledgerRow('LG-D1').notes));

  // ===== ٤) قيد متمسوح ⇒ توقف =====
  console.log('== ٤) القيد المفقود = الإلغاء مرفوض والإيصال يفضل ساري ==');
  mkCollect('LG-D2', 'P-DEP', 2000);
  const r2 = DR.create({ ledger_code: 'LG-D2' }, U.acc);
  D.db.prepare('DELETE FROM ledger WHERE code=?').run('LG-D2');
  t = null; try { DR.voidNote(r2.code, { reason: 'إلغاء بعد ما القيد اتمسح' }, U.mgr); } catch (e) { t = e; }
  ok('الإلغاء اترفض لأن القيد مش موجود', !!t && t.status === 400 && /مش موجودة/.test(t.message), t && (t.status + ' ' + t.message));
  ok('الإيصال فضل ساري (التراجع رجّع الكتابة)', DR.view(r2.code).status !== 'ملغاة', DR.view(r2.code).status);

  // ===== ٥) قيد ملغي خلاص (اتلغى من مسار تاني) =====
  console.log('== ٥) قيد ملغي خلاص = مفيش لصق تاني ==');
  mkCollect('LG-D3', 'P-DEP', 1500, { notes: 'تحصيل قديم' });
  const r3 = DR.create({ ledger_code: 'LG-D3' }, U.acc);
  D.db.prepare("UPDATE ledger SET void='نعم' WHERE code='LG-D3'").run();   // اتلغى من مسار تاني قبل الإيصال
  const v3 = DR.voidNote(r3.code, { reason: 'التحصيل نفسه اتلغى من مكان تاني' }, U.mgr);
  ok('الإيصال اتلغى عادي', v3 && v3.status === 'ملغاة', v3 && v3.status);
  ok('والقيد ما اتلمسش تاني', voidMarks(ledgerRow('LG-D3').notes) === 0, 'notes=' + ledgerRow('LG-D3').notes);

  // ===== ٦) سبب الإلغاء إجباري =====
  mkCollect('LG-D4', 'P-DEP', 900);
  const r4 = DR.create({ ledger_code: 'LG-D4' }, U.acc);
  t = null; try { DR.voidNote(r4.code, { reason: '' }, U.mgr); } catch (e) { t = e; }
  ok('من غير سبب الإلغاء بيترفض', !!t && t.status === 400, t && t.message);
  ok('والقيد لسه حي', String(ledgerRow('LG-D4').void || '').trim() !== 'نعم');

  const failed = results.filter((x) => !x.pass);
  console.log('\n== النتيجة: ' + (results.length - failed.length) + '/' + results.length + ' ناجح ==');
  if (failed.length) { console.log('فاشل: ' + failed.map((f) => f.name).join(' | ')); process.exit(1); }
})().catch((e) => { console.error('CRASH: ' + (e && e.stack || e)); process.exit(1); });
