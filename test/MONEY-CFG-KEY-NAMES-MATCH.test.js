'use strict';
// MONEY-CFG-KEY-NAMES-MATCH — كل مفتاح بيتبعت من tripsplit لازم يكون مقروء في pricelayer/moneyrule (١ يناير ٢٠٢٧، أمر main)
//   العيب اللي اتكرر النهاردة مرتين: قيمة بتتبني وتتبعت ومحدش بيقراها (insurancePct مقابل insurance_reserve_pct).
//   الفحص **سلوكي**: لكل مفتاح تجاوز، بنحسب التوزيع بيه وبدونه، وبنشترط إن الناتج يتغيّر فعلاً.
//   مفتاح مابيغيّرش حاجة = مفتاح مش مقروء (أو اسمه غلط) ⇒ أحمر.
// node test/MONEY-CFG-KEY-NAMES-MATCH.test.js
const PL = require('../pricelayer');
const MR = require('../moneyrule');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 220) : '')); } };
const r2 = (x) => Math.round((+x + Number.EPSILON) * 100) / 100;

const P = 103000, COST = 80000;
const base = PL.splitPrice(P, 'single', COST, 0, null, {});

// ملاحظة مقيسة: comm_pct (نسبة ديزل) مابيغيّرش نصيب ديزل — لأن ديزل في الموديل المقفول = الباقي
//   (سعر العميل − عربية − تأمين − وكيل + إداري)، فالنسبة إعلامية مش محرّكة. مسجّلة للمراجعة.
// كل مفتاح: قيمة تجاوز + الحقل اللي لازم يتغيّر
const CASES = [
  { key: 'admin_pct', val: 0.05, field: 'admin', label: 'الإداري' },
  { key: 'agent_pct', val: 0.04, field: 'agent', label: 'الوكيل' },
  { key: 'insurance_reserve_pct', val: 0.10, field: 'insurance_reserved', label: 'التأمين' },
];

for (const c of CASES) {
  const ov = {}; ov[c.key] = c.val;
  const s = PL.splitPrice(P, 'single', COST, 0, ov, {});
  ok(!!s && r2(s[c.field]) !== r2(base[c.field]), 'المفتاح «' + c.key + '» بيتقرا فعلًا (' + c.label + ' بيتغيّر)', c.label + ': ' + (s && s[c.field]) + ' مقابل ' + base[c.field]);
}

// نفس الشي على محرك moneyrule مباشرة — عشان المفتاح يكون مقروء في الاتنين
{
  const cfgDef = { owner: 0.8, diesel: 0.08, agent: 0.02, admin: 0.03, ins_reserve: 0.13, ins_mode: 'percent', ins_off: false, ins_fixed: 0, vat: 0.14 };
  const a = MR.split(100000, 80000, { cfg: cfgDef, hasAgent: true });
  const b = MR.split(100000, 80000, { cfg: Object.assign({}, cfgDef, { ins_reserve: 0.10 }), hasAgent: true });
  ok(r2(a.insurance_reserve) === 13000 && r2(b.insurance_reserve) === 10000, 'moneyrule: ins_reserve بيتقرا (١٣٬٠٠٠ ⇒ ١٠٬٠٠٠)', a.insurance_reserve + ' / ' + b.insurance_reserve);
}

// وأي مفتاح بيتبني في tripsplit لازم يكون في قايمة الحالات فوق (مفيش مفتاح بيتنسى)
{
  const fs = require('node:fs'), path = require('node:path');
  const src = fs.readFileSync(path.join(__dirname, '..', 'tripsplit.js'), 'utf8');
  const m = src.match(/const ovp = [^;]*\{([^}]*)\}/);
  const built = m ? m[1].split(',').map((x) => x.split(':')[0].trim()).filter((k) => /^[a-zA-Z_]\w*$/.test(k)) : [];
  // insurancePct اسم قديم مسموح (بيتبعت مع الجديد) · comm_pct مقيس إنه إعلامي في الموديل المقفول
  const known = CASES.map((c) => c.key).concat(['insurancePct', 'comm_pct']);
  const unknown = built.filter((k) => !known.includes(k));
  ok(built.length >= 3, 'لقيت مفاتيح التجاوز في tripsplit', built.join(','));
  ok(unknown.length === 0, 'كل مفتاح في tripsplit له فحص سلوكي هنا', unknown.join(','));
}

console.log('\n' + pass + ' PASS / ' + fail + ' FAIL');
process.exit(fail ? 1 : 0);
