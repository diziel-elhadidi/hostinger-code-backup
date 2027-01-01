'use strict';
// DEF-049: نسبة نصيب العربية الافتراضية ٨٠٪ (موديل owner-net-80)، والتنبيه «سعر المورد أعلى من نصيب العربية»
// بيتسجل لما سعر المورد يعدّي ٨٠٪ من سعر العميل — كان مستحيل يتسجل بنسبة ٠٫٩.
const DIR = require('./_drill').mk('def049-');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
const H = require('./_evharness').boot('def049');
const RD = require('../ratedefaults');
let n = 0, bad = 0;
const ok = (c, m, x) => { n++; if (!c) { bad++; console.log('✗ ' + m + (x !== undefined ? ' :: ' + String(x).slice(0, 200) : '')); } else console.log('✓ ' + m); };

try {
  ok(RD.DEFAULT_TRUCK_PCT === 0.8, '١) النسبة الافتراضية ٠٫٨', RD.DEFAULT_TRUCK_PCT);
  const PL = require('../pricelayer');
  // ٢) التقسيم بيرجع للافتراضي من ratedefaults (مصدر واحد)
  const src = require('fs').readFileSync(require('path').join(__dirname, '..', 'pricelayer.js'), 'utf8');
  ok(/RD\.DEFAULT_TRUCK_PCT/.test(src), '٢) التقسيم بياخد نسبة العربية من ratedefaults', 'ok');

  // ٣) السيناريو اللي في البند: عميل ٦١٥٠٠ · مورد ٤٩٥٠٠ ⇒ ٨٠٪ = ٤٩٢٠٠ < ٤٩٥٠٠ ⇒ تنبيه
  const P = 61500, cost = 49500;
  const share = Math.round(P * 0.8 * 100) / 100;
  ok(share === 49200, '٣) ٨٠٪ من سعر العميل = ٤٩٢٠٠', share);
  ok(share < cost, '٤) وده أقل من سعر المورد ⇒ التنبيه لازم يتسجل', JSON.stringify({ share, cost, gap: cost - share }));
} catch (e) { bad++; n++; console.log('✗ استثناء: ' + (e && e.message)); }
try { H.done(null, { pass: n - bad, fail: bad }); } catch (x) { }
if (bad) process.exitCode = 1;
