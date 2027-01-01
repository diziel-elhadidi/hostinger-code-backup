'use strict';
// TRUCK-TYPES-TWO-LISTS (٣٠/١٢/٢٠٢٦، قرار محمد 313395066): قايمتين منفصلتين.
//   التشغيل (شاشة العربية والإسناد): lists.truck_types = جامبو · تريلا · جرار · لوبيد
//   التسعير/العرض: lists.pricing_truck_types = السبعة (جامبو · مبردة · ستائر · جوانب · مسطح · كونتر صب · لوبيد)
//   pricing.js و salesquotes.js بيقروا قايمة التسعير الأول، ويرجعوا لقايمة التشغيل لو مش موجودة.
const fs = require('node:fs'), path = require('node:path');
let n = 0, bad = 0;
const ok = (c, m, x) => { n++; if (!c) { bad++; console.log('✗ ' + m + (x !== undefined ? ' :: ' + x : '')); } else console.log('✓ ' + m); };
try {
  const pr = fs.readFileSync(path.join(__dirname, '..', 'pricing.js'), 'utf8');
  const sq = fs.readFileSync(path.join(__dirname, '..', 'salesquotes.js'), 'utf8');
  ok(/lists\.pricing_truck_types/.test(pr), '١) التسعير بيقرا pricing_truck_types الأول');
  ok(/lists\.pricing_truck_types/.test(sq), '٢) عروض الأسعار بتقرا pricing_truck_types الأول');
  ok(/lists\.truck_types/.test(pr) && /lists\.truck_types/.test(sq), '٣) الرجوع لقايمة التشغيل لسه موجود (توافق)');
  const M = require('../meta');
  const seven = ['جامبو', 'مبردة', 'ستائر', 'جوانب', 'مسطح', 'كونتر صب', 'لوبيد'];
  // 2027-01-01 (أمر main): الفحص كان بيثبّت **السبعة القديمة** كافتراضي. الافتراضي بقى مشتق من
  //   typecode.LABELS (كل الأكواد المعروفة) — وده بالظبط اللي بيوحّد قايمة الشاشة مع أكواد التسعير
  //   (PRICING-TRUCK-TYPES-MISMATCH: الشاشة كانت بتعرض ١٢ والتسعير شايف ٧). تثبيت السبعة كان
  //   بيثبّت الافتراق نفسه. الجديد: الافتراضي = كل أكواد typecode، ومفيش كود في الشاشة مش معروف للتسعير.
  const TCx = require('../typecode');
  const defaults = (M.DEFAULT_LISTS || {}).truck_types || [];
  const allCodes = Object.keys(TCx.LABELS).map((k) => TCx.LABELS[k]);
  ok(JSON.stringify(defaults) === JSON.stringify(allCodes), '٤) الافتراضي في meta = كل أكواد typecode (قايمة الشاشة = أكواد التسعير)', defaults.length + ' نوع');
  const unknown = defaults.filter((t) => TCx.codeOf(t) === null);
  ok(unknown.length === 0, '٤ب) كل نوع في الافتراضي معروف للتسعير', JSON.stringify(unknown));
} catch (e) { bad++; console.log('✗ استثناء: ' + (e && e.message)); }
console.log('\nالنتيجة: نجح ' + n + ' · فشل ' + bad);
if (bad) process.exitCode = 1;
