'use strict';
// test/p02-MONEY-RULES-COMMISSION-BASE.test.js — MONEY-RULES-1222 · MONEY-RULE-94C58207-NO-ORDER
//   قاعدة الكوميت 94c58207 (العمولة على سعر المورد) بقت **إعداد** (commission_base) مش سلوك محروق،
//   والافتراضي «سعر العميل» (meta.js:225 = 'client'). التيست بيثبت الافتراضي والتبديل.
const H = require('./_evharness').boot('p02-commbase');

(async () => {
  const D = require('../db');
  const PL = require('../pricelayer');
  const P = 61500, SUP = 49500;

  const s1 = PL.splitPrice(P, 'single', SUP, 0, null, {});
  H.ok(!!(s1 && s1.ok), '١) التقسيم رجع', s1 && s1.message);
  H.ok(Math.abs(+s1.comm_base - P) < 0.02, '٢) الافتراضي: أساس العمولة = سعر العميل', { comm_base: s1.comm_base, price: P });

  try { D.setSetting('commission_base', 'supplier', 'p02-test'); } catch (e) { console.log('SET_FAILED ' + e.message); }
  const s2 = PL.splitPrice(P, 'single', SUP, 0, null, {});
  H.ok(!!(s2 && s2.ok), '٣) التقسيم رجع بعد تغيير الإعداد', s2 && s2.message);
  H.ok(Math.abs(+s2.comm_base - SUP) < 0.02, '٤) commission_base=supplier ⇒ الأساس سعر المورد', { comm_base: s2.comm_base, supplier: SUP });

  try { D.setSetting('commission_base', 'client', 'p02-test'); } catch (e) {}
  const s3 = PL.splitPrice(P, 'single', SUP, 0, null, {});
  H.ok(Math.abs(+s3.comm_base - P) < 0.02, '٥) رجعنا للافتراضي: الأساس سعر العميل', s3.comm_base);

  H.done();
})().catch((e) => { console.log('CRASH ' + (e && e.stack || e)); process.exit(1); });
