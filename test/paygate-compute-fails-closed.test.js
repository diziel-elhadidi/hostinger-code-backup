'use strict';
// PAYGATE-GUARD-FAILS-OPEN — (بند مالي في مسار المحاسب والمراجع)
//   قرار محمد: فشل الحساب = مرفوض في البوابتين (paygate.js:105 في كلام main).
//   الاختبار بيثبت إن البوابتين (التحميل + التحرك) **بتقفل** لما الحساب يقع، مش بتفتح.
//   node test/paygate-compute-fails-closed.test.js
const path = require('node:path');
let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else console.log('✓ ' + l); };
const same = (g, w, l) => ok(String(g) === String(w), l, `متوقع ${w} · طلع ${g}`);

const stub = (rel, exports) => { const p = require.resolve(rel); require.cache[p] = { id: p, filename: p, loaded: true, exports }; };
stub('../db', {
  db: { prepare: () => ({ get: () => null, all: () => [], run: () => ({}) }), exec: () => {} },
  getSettings: () => ({}), setSetting: () => {}, audit: () => {}, noTest: () => '', now: () => '2026-12-25T09:00:00Z',
});
stub('../paysched', { pcts: () => [10, 50, 40] });
stub('../scope', { moneyBoss: () => false });
stub('../extras', { isFin: () => false });
stub('../gateoverride', { decide: () => ({ ok: false, allowed: false }) });
// قرار محمد ٢٨ ديسمبر (282241170): الإعفاء = فئة «شركة» + توثيق ١٠٠٪ — النسبة من docscore.
// الفحص ٣ بيقيس «القفل بيرجع طبيعي»، فبندي شركة موثّقة ١٠٠٪ عشان الإعفاء يتحقق بقاعدته الجديدة.
stub('../docscore', { partyScoreOf: () => ({ pct: 100, exempt: true, missing: [], missing_codes: [] }) });
// الحساب بيقع
stub('../compute', { computeAll: () => { throw new Error('compute exploded'); }, curOf: (c) => String(c || 'جنيه') });

delete process.env.LOAD_PAY_GATE_MODE;
delete process.env.MOVE_PAY_GATE_MODE;
const PG = require('../paygate');

// ١) بوابة التحميل: الحساب واقع ⇒ مفيش تعدية
let t1 = null;
try { PG.guard('OP-1', { username: 'ops1', role: 'operations' }, {}, undefined); } catch (e) { t1 = e; }
ok(!!t1, 'PAYGATE-GUARD-FAILS-OPEN: بوابة التحميل بترفض لما الحساب يقع (مش بتفتح)');
ok(t1 && t1.code === 'PAY_GATE', 'PAYGATE-GUARD-FAILS-OPEN: كود الخطأ PAY_GATE', t1 && t1.code);
ok(t1 && /الحساب|حساب/.test(String(t1.message || '')), 'PAYGATE-GUARD-FAILS-OPEN: الرسالة بتقول إن الحساب وقع', t1 && String(t1.message).slice(0, 70));

// ٢) بوابة التحرك: نفس القاعدة
let t2 = null;
try { PG.guardMove('OP-1', { username: 'ops1', role: 'operations' }, {}, undefined); } catch (e) { t2 = e; }
ok(!!t2, 'PAYGATE-GUARD-FAILS-OPEN: بوابة التحرك بترفض لما الحساب يقع');
ok(t2 && t2.code === 'MOVE_PAY_GATE', 'PAYGATE-GUARD-FAILS-OPEN: كود الخطأ MOVE_PAY_GATE', t2 && t2.code);

// ٣) الحساب الراجع بعد كده بيفتح البوابة عادي (مفيش قفل دايم)
const goodComp = { maps: { ops: new Map([['OP-2', { code: 'OP-2', status: 'تحت التشغيل', c_cur: 'جنيه', client_price: 10000, c_class: 'شركة', offer: 'OF-2' }]]) }, R: { operations: [] } };
let t3 = null;
try { PG.guardMove('OP-2', { username: 'ops1', role: 'operations' }, {}, goodComp); } catch (e) { t3 = e; }
ok(t3 === null || t3.code !== 'MOVE_PAY_GATE', 'PAYGATE-GUARD-FAILS-OPEN: القفل بيرجع طبيعي لما الحساب يرجع (مفيش منع دايم)', t3 && t3.message);

// ٣أ) قاعدة ٢٨ ديسمبر: شركة بتوثيق أقل من ١٠٠٪ ⇒ مفيش إعفاء (بتدفع عربون التحرك)
{
  const ds = require('../docscore'); const origDs = ds.partyScoreOf;
  ds.partyScoreOf = () => ({ pct: 80, exempt: false, missing: ['السجل التجاري'], missing_codes: ['commercial_reg'] });
  let t5 = null;
  const compY = { maps: { ops: new Map([['OP-Y', { code: 'OP-Y', status: 'تحت التشغيل', c_cur: 'جنيه', client_price: 10000, c_class: 'شركة', client: 'PT-Y', offer: 'OF-Y' }]]) }, R: { operations: [] } };
  try { PG.guardMove('OP-Y', { username: 'ops1', role: 'operations' }, {}, compY); } catch (e) { t5 = e; }
  ds.partyScoreOf = origDs;
  ok(!!t5 && t5.code === 'MOVE_PAY_GATE', 'CLIENT-DOC-SCORE-EXEMPT: شركة بتوثيق ٨٠٪ ⇒ مفيش إعفاء (عربون مطلوب)', t5 && t5.code);
}

// ٣ب) MERGE-SAFE-FINITE (٢٨ ديسمبر ٢٠٢٦): رقم عربون غير منتهي ⇒ مقفول برسالة الحساب، مش قفل دايم برسالة عربون
{
  const pct = require('../paysched'); const origP = pct.pcts;
  pct.pcts = () => [NaN, 50, 40];
  let t4 = null;
  const compX = { maps: { ops: new Map([['OP-X', { code: 'OP-X', status: 'تحت التشغيل', c_cur: 'جنيه', client_price: 10000, c_class: 'مقاول', offer: 'OF-X' }]]) }, R: { operations: [] } };
  try { PG.guardMove('OP-X', { username: 'ops1', role: 'operations' }, {}, compX); } catch (e) { t4 = e; }
  pct.pcts = origP;
  ok(!!t4 && t4.code === 'MOVE_PAY_GATE', 'MERGE-SAFE-FINITE: عربون غير منتهي ⇒ مقفول (مش مفتوح)', t4 && t4.code);
  ok(!!t4 && /حساب النقلة وقع|الحساب/.test(String(t4.message || '')), 'MERGE-SAFE-FINITE: والرسالة بتقول إن الحساب وقع مش «ناقص ديبوزيت»', t4 && String(t4.message).slice(0, 60));
}

// ٤) المصدر: مفيش مسار بيرجّع ok:true على COMPUTE_FAILED
const SRC = require('node:fs').readFileSync(path.join(__dirname, '..', 'paygate.js'), 'utf8');
ok(!/ok: true, why: 'COMPUTE_FAILED'/.test(SRC), 'PAYGATE-GUARD-FAILS-OPEN: مفيش أي مسار في paygate.js بيرجّع ok:true على فشل الحساب');
// ٢٨ ديسمبر ٢٠٢٦ (MERGE-SAFE-FINITE): بقى ٣ مش ٢ — البوابتين + حارس الأرقام غير المنتهية في checkMove.
// الفحص المقصود هو «مفيش ok:true على فشل الحساب»، والعدد بيثبت إن البوابتين لسه بيرجعوا ok:false.
ok((SRC.match(/ok: false, why: 'COMPUTE_FAILED'/g) || []).length >= 2, 'PAYGATE-GUARD-FAILS-OPEN: البوابتين (تحميل + تحرك) بيرجعوا ok:false على فشل الحساب', (SRC.match(/ok: false, why: 'COMPUTE_FAILED'/g) || []).length);

console.log(fails ? `\n${fails} فشل` : '\nPAYGATE-GUARD-FAILS-OPEN: كل الفحوص نجحت');
process.exit(fails ? 1 : 0);
