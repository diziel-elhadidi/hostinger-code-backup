'use strict';
// test/portal-cold-boot.test.js — 2026-12-22 · أداء أول طلب بعد أي restart
// عيبان اتقاسوا على شجرة الدمج (3467d6b9):
//   ١) أول POST /api/portal/requests كان بيستنى النسخة اليومية للقاعدة (VACUUM + integrity + gzip ٦٠MB)
//      لأن nightly.lightTick() كانت بتتنفّذ جوه الطلب نفسه — ١٤.٤ ثانية قبل ما الرد يخرج.
//   ٢) تسخين الموديولات وcomputeAll كان جوه `if (require.main === module)`، والمدخل على Hostinger
//      هو hostinger-test.js — يعني التسخين **عمره ما اشتغل على برود**، وأول طلب دفع تحميل ٣٠ موديول.
// التيست بيثبت الحاجتين: التسخين بيشتغل مع تحميل الموديول، والنسخة اليومية مش بتتعمل جوه الطلب.
const fs = require('node:fs'); const path = require('node:path');
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('✓ ' + n); } else { fail++; console.log('✗ ' + n + (x !== undefined ? ' — ' + x : '')); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const DIR = require('./_drill').mk('coldboot-');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.COOKIE_SECURE = '0';
const Module = require('node:module'); const _o = Module._load;
Module._load = function (r) { if (r === '@simplewebauthn/server') return { verifyRegistrationResponse: () => ({}), verifyAuthenticationResponse: () => ({}), generateRegistrationOptions: () => ({}), generateAuthenticationOptions: () => ({}) }; return _o.apply(this, arguments); };

(async () => {
  // ١) التسخين لازم يشتغل بمجرد تحميل السيرفر — مش لما الملف يبقى هو المدخل
  require('../server');
  const t0 = Date.now();
  while (Date.now() - t0 < 8000 && !(global.__dzWarm && global.__dzWarm.modules != null)) await sleep(150);
  const w = global.__dzWarm || {};
  ok('التسخين اتجدول مع تحميل الموديول (مش require.main بس)', w.scheduled === true, JSON.stringify(w));
  ok('التسخين حمّل الموديولات ونفّذ computeAll', Number(w.modules) >= 20 && typeof w.computeAllMs === 'number', JSON.stringify(w));

  // ٢) النسخة اليومية مش بتتعمل جوه الطلب — lightTick ترجع والشغل لسه ما بدأش
  const N = require('../nightly');
  const D = require('../db');
  // 2026-12-24 (أمر-٣٠٥): القاعدة بتيجي مسخّنة من قالب فيه صف served_db_copy_error قديم،
  // فـseen() كان بيرجّعه فورًا والفحص بيقيس عمر صف من ران سابق ⇒ فشل في الران الكامل وبينجح لوحده.
  // بقى بياخد الصفوف اللي اتكتبت بعد بداية التيست بس.
  const T0ISO = new Date().toISOString();
  const seen = () => { try { return D.db.prepare("SELECT action, at FROM audit WHERE action IN ('served_db_copy','served_db_copy_skip','served_db_copy_error') AND at >= ? ORDER BY id DESC LIMIT 1").get(T0ISO); } catch (e) { return null; } };
  const t1 = Date.now(); N.lightTick(); const d1 = Date.now() - t1;
  const insideCall = seen();
  ok('lightTick رجعت قبل ما تبدأ النسخة اليومية (' + d1 + 'ms)', !insideCall, 'النسخة اتحاولت جوه النداء: ' + JSON.stringify(insideCall));

  // ٣) والنسخة نفسها لسه بتتعمل — بس بعد الرد. (في مجلد الفحص القاعدة ١٩٤ جدول والحارس بيرفض النسخة
  //    اللي أقل من ٣٥٠ جدول — فالدليل هنا إن المحاولة نفسها اتعملت بعد الرد، مش إنها نجحت.)
  const t2 = Date.now();
  while (Date.now() - t2 < 90000 && !seen()) await sleep(250);   // ٢٩ ديسمبر ٢٠٢٦ (قرار main): ٢٥ ثانية كانت ضيقة تحت حمل ٦٣ تيست — المهلة ٩٠، والفحص نفسه ما اتضعفش
  const row = seen();
  ok('نسخة القاعدة اليومية اتحاولت في الخلفية بعد الرد', !!(row && Date.now() - t2 < 90000), JSON.stringify(row));

  console.log('— النتيجة: ' + pass + ' ناجح · ' + fail + ' فاشل —');
  process.exit(fail ? 1 : 0);
})();
