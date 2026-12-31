'use strict';
// INDIVIDUAL-GATE-NEEDS-COLLECTION — بند 42 (مسار المحاسب والمراجع)
//   تشخيص الوكيل كان: «بوابة الفرد مشتغلة على قيد تحصيل معتمد في ledger — والـdeposit_receipts مش موجود».
//   التحقق: البوابة **مقصودة** كده — قرار محمد ٢٠٢٦/١٢/٠٧٠: الفرد يدفع عربون قبل ما العربية تتحرك،
//   والإعفاء لـ«شركة/مصنع» بس، والفئة الفاضية **بتدفع** (الفاضي مش إعفاء). ومفيش قاعدة فلوس جديدة.
//   الاختبار بيثبت السلوك ده على الكود الحالي (paygate.checkMove/guardMove) — مش بيغيّر أي حاجة.
//
//   ٣١ ديسمبر ٢٠٢٦ (مراجعة المسح): التوقعات القديمة كانت بتقيس العربون على `client_price` لوحده (١٠٠٠).
//   من قرار ٣٠ ديسمبر (DELIVERY-GATE-IGNORES-LEDGER-COLLECTIONS) الأساس بقى **مستحق العميل** = السعر + الإداري،
//   وهو نفس الرقم اللي الفاتورة بتحمله وبيتوزّع عليه ١٠٪ + ٥٠٪ + ٤٠٪. الفحص القديم كان بيطالب بـ١٠٠٠،
//   وساعتها ١٠٠٠ + ٥١٥٠ + ٤١٢٠ = ١٠٢٧٠ ≠ ١٠٣٠٠ ⇒ الحساب ماكانش بيقفل. الأرقام هنا كلها من المصادر
//   (paysched.pcts + adminfee.feeOf) مش مكتوبة بإيد، ومعه فحص إقفال على المجموع.
//   والإعفاء بقى «فئة شركة + توثيق ١٠٠٪» (قرار ٢٨ ديسمبر) — «مصنع» اتشال.
//   node test/individual-gate-needs-collection.test.js
const path = require('node:path');
let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else console.log('✓ ' + l); };
const eq = (g, w, l) => ok(Math.abs((+g) - (+w)) <= 0.011, l, `متوقع ${w} · طلع ${g}`);
const same = (g, w, l) => ok(String(g) === String(w), l, `متوقع ${w} · طلع ${g}`);

const stub = (rel, exports) => { const p = require.resolve(rel); require.cache[p] = { id: p, filename: p, loaded: true, exports }; };
const ledRows = [];   // تحصيل معتمد على النقلة المدفوعة بس
stub('../db', {
  // الفلتر على النقلة جوه الاستعلام الوهمي — وإلا كل صف بيتحسب على كل نقلة (وده كان بيخلي «دفع بالظبط» يسقط)
  db: { prepare: (sql) => ({ get: () => null, all: (...a) => (String(sql).includes('bol_payments') ? [] : ledRows.filter((r) => String(r.operation) === String(a[0]) || (a[1] && String(r.offer) === String(a[1])))), run: () => ({}) }), exec: () => {} },
  getSettings: () => ({}), setSetting: () => {}, audit: () => {}, noTest: () => '', now: () => '2026-12-25T09:00:00Z',
});
stub('../paysched', { pcts: () => [10, 50, 40] });          // العربون ١٠٪ — من paysched (مصدر واحد)
stub('../scope', { moneyBoss: () => false });
stub('../extras', { isFin: () => false });
stub('../gateoverride', { decide: () => ({ ok: false, allowed: false }) });
const op = (code, cls, collected) => ({ code, status: 'تحت التشغيل', c_cur: 'جنيه', client_price: 10000, c_rate: 500, c_amt: 20, c_class: cls, offer: 'OF-' + code, client: 'CL-' + code, collected });
const ops = new Map([
  ['OP-IND', op('OP-IND', 'فرد', 0)],
  ['OP-CO', op('OP-CO', 'شركة', 0)],
  ['OP-EMPTY', op('OP-EMPTY', '', 0)],
  ['OP-PAID', op('OP-PAID', 'فرد', 0)],
  ['OP-SHORT', op('OP-SHORT', 'فرد', 0)],
  ['OP-CO80', op('OP-CO80', 'شركة', 0)],
]);
const comp = { maps: { ops } };
stub('../compute', { computeAll: () => comp, curOf: (c) => String(c || 'جنيه') });
// الإعفاء: الفئة لوحدها مش كفاية — توثيق ١٠٠٪ شرط (قرار محمد ٢٨ ديسمبر). بنحط النسبة من الفاحص نفسه.
stub('../docscore', { partyScoreOf: (code) => ({ pct: String(code) === 'CL-OP-CO' ? 100 : 80 }), partyScore: () => ({ pct: 80 }) });
delete process.env.MOVE_PAY_GATE_MODE;
const PG = require('../paygate');
const STT = require('../statuses');
const COL_TYPE = String(STT.LEDGER_CLIENT_COLLECT || 'تحصيل من عميل');
const ADM = require('../adminfee');
const pct = () => require('../paysched').pcts();

// الأساس اللي البوابة بتقيس عليه = مستحق العميل (السعر + الإداري) — من نفس مصدر الفاتورة
const baseOf = (o) => r2(o.client_price + ADM.feeOf(o));
const depOf = (o) => r2(baseOf(o) * pct()[0] / 100);
const r2 = (x) => Math.round((+x + Number.EPSILON) * 100) / 100;

// ١) الفرد: العربون = نسبة العربون من مستحق العميل (مش من السعر الخام)
const ind = PG.checkMove('OP-IND', comp);
const depInd = depOf(ops.get('OP-IND'));
ok(ind.ok === false, 'INDIVIDUAL-GATE-NEEDS-COLLECTION: الفرد من غير تحصيل = البوابة مقفولة', JSON.stringify(ind));
eq(ind.required, depInd, `INDIVIDUAL-GATE-NEEDS-COLLECTION: العربون = ${pct()[0]}٪ من مستحق العميل (${baseOf(ops.get('OP-IND'))}) = ${depInd}`);
eq(ind.missing, depInd, 'INDIVIDUAL-GATE-NEEDS-COLLECTION: الناقص = العربون');
ok(depInd > r2(10000 * pct()[0] / 100), 'INDIVIDUAL-GATE-NEEDS-COLLECTION: الأساس فيه الإداري (أكبر من ١٠٪ من السعر الخام)', depInd + ' مقابل ' + r2(10000 * pct()[0] / 100));
let th = null; try { PG.guardMove('OP-IND', { username: 'ops1', role: 'operations' }, {}, comp); } catch (e) { th = e; }
ok(th && th.code === 'MOVE_PAY_GATE', 'INDIVIDUAL-GATE-NEEDS-COLLECTION: حارس التحرك بيرمي MOVE_PAY_GATE للفرد');

// ٢) الشركة بتوثيق ١٠٠٪: إعفاء صريح
const co = PG.checkMove('OP-CO', comp);
ok(co.ok === true, 'INDIVIDUAL-GATE-NEEDS-COLLECTION: الشركة الكاملة التوثيق معفية من العربون');
same(co.why, 'CLIENT_EXEMPT', 'INDIVIDUAL-GATE-NEEDS-COLLECTION: سبب الإعفاء CLIENT_EXEMPT');

// ٣) شركة بتوثيق ٨٠٪: بتدفع — الفئة لوحدها مش إعفاء (قرار ٢٨ ديسمبر)
const co80 = PG.checkMove('OP-CO80', comp);
ok(co80.ok === false, 'INDIVIDUAL-GATE-NEEDS-COLLECTION: شركة بتوثيق ناقص = بتدفع العربون', JSON.stringify(co80));

// ٤) الفئة الفاضية: **بتدفع** — الفاضي مش إعفاء
const em = PG.checkMove('OP-EMPTY', comp);
ok(em.ok === false, 'INDIVIDUAL-GATE-NEEDS-COLLECTION: العميل بفئة فاضية بيدفع (الفاضي مش إعفاء)', JSON.stringify(em));
eq(em.required, depOf(ops.get('OP-EMPTY')), 'INDIVIDUAL-GATE-NEEDS-COLLECTION: الفئة الفاضية عربونها زي الفرد');

// ٥) اللي دفع العربون بالظبط: البوابة بتفتح
const opPaid = ops.get('OP-PAID');
ledRows.length = 0; ledRows.push({ operation: 'OP-PAID', offer: 'OF-OP-PAID', net: depOf(opPaid), currency: 'جنيه', type: COL_TYPE, review: 'معتمد' });
const paid = PG.checkMove('OP-PAID', comp);
ok(paid.ok === true, 'INDIVIDUAL-GATE-NEEDS-COLLECTION: الفرد اللي دفع العربون بالظبط بيعدي', JSON.stringify(paid));

// ٦) ناقص جنيه: لسه مقفول والناقص = الفرق بالحرف
const opShort = ops.get('OP-SHORT');
ledRows.push({ operation: 'OP-SHORT', offer: 'OF-OP-SHORT', net: r2(depOf(opShort) - 1), currency: 'جنيه', type: COL_TYPE, review: 'معتمد' });
const short = PG.checkMove('OP-SHORT', comp);
ok(short.ok === false && r2(short.missing) === 1, 'INDIVIDUAL-GATE-NEEDS-COLLECTION: ناقص جنيه = مقفول والناقص جنيه', JSON.stringify(short));

// ٧) الإقفال: الأقساط (١٠ + ٥٠ + ٤٠) على نفس الأساس = مستحق العميل بالظبط (فرق صفر)
const baseInd = baseOf(ops.get('OP-IND'));
const inst = pct().map((p) => r2(baseInd * p / 100));
const sumInst = r2(inst.reduce((a, x) => a + x, 0));
ok(r2(sumInst - baseInd) === 0, 'INDIVIDUAL-GATE-NEEDS-COLLECTION: مجموع الأقساط = مستحق العميل (فرق صفر)', { inst, sumInst, baseInd });
ok(r2(inst.reduce((a, x) => a + x, 0) - sumInst) === 0 && Math.abs(pct().reduce((a, x) => a + x, 0) - 100) < 1e-9, 'INDIVIDUAL-GATE-NEEDS-COLLECTION: نسب السداد بتقفل على ١٠٠٪', pct());

// ٨) المصادر: التحصيل من الدفتر المعتمد (تعريف واحد) والإعفاء مقصور على فئة الشركة
const SRC = require('node:fs').readFileSync(path.join(__dirname, '..', 'paygate.js'), 'utf8');
ok(/ST\.LEDGER_CLIENT_COLLECT[\s\S]{0,260}approved/.test(SRC), 'INDIVIDUAL-GATE-NEEDS-COLLECTION: مصدر التحصيل قيود الدفتر المعتمدة (تعريف واحد)');
ok(!/type='تحصيل من عميل'/.test(SRC), 'INDIVIDUAL-GATE-NEEDS-COLLECTION: مفيش نص عربي حر في استعلام التحصيل');
ok(/ST\.CLIENT_COMPANY && _ds && _ds\.pct === 100/.test(SRC), 'INDIVIDUAL-GATE-NEEDS-COLLECTION: الإعفاء = فئة شركة + توثيق ١٠٠٪');

console.log(fails ? `\n${fails} فشل` : '\nINDIVIDUAL-GATE-NEEDS-COLLECTION: كل الفحوص نجحت');
process.exit(fails ? 1 : 0);
