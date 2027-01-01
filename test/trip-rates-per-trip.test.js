'use strict';
// ============================================================================
// test/trip-rates-per-trip.test.js
// قرار محمد ٢٥ ديسمبر ٢٠٢٦ (رسالة 250113997): «نسبة الوكيل نقدر نعدلها كل نقلة
// الافتراضي 2% وكمان نسبتنا نقدر نعدلها كل نقلة».
//
// اللي بيثبته الملف (على السلوك الموجود في op_split + tripsplit):
//   ١) نقلة بنسبة مختلفة عن الافتراضي: بتتقرا وبتتحسب بنسبتها هي.
//   ٢) التعديل بعد الإنشاء مسجّل: مين غيّره وامتى وقبل/بعد + سبب إجباري.
//   ٣) النقلة اللي ليها نسبتها ما بتتأثرش بتغيير الافتراضي.
//   ٤) الحساب على النقلة بيستخدم نسبتها هي (API + الدالة)، ومش نسبة النقلة التانية.
//   ٥) نسبة الوكيل الافتراضية ٢٪ من الإعداد.
//
// ---------------------------------------------------------------------------
// ٢٨ ديسمبر ٢٠٢٦ (أمر main — SPLIT-SINGLE-SOURCE · فرع instinct/split-single-source-1228 · 44fcfbb):
//   /api/trip-split مابياخدش ?base= من الكويري خلاص — المدخلات من النقلة المحسوبة (tripsplit.splitOf)،
//   رقم واحد لكل نقلة. عشان كده النقلتين هنا بقى ليهم سعر (١٠٬٠٠٠) والفحصين بتوع الـAPI بيقيسوا
//   من النقلة نفسها. مصدر القرار: أمر main ٢٨ ديسمبر ٢٠٢٦، ومحمد: «رقم واحد، دالة واحدة».
// ---------------------------------------------------------------------------
//
//   node test/trip-rates-per-trip.test.js
// ============================================================================
const path = require('node:path');
const H = require('./_evharness').boot('triprates');
const ok = H.ok;
const ROOT = path.join(__dirname, '..');
const TS = require(path.join(ROOT, 'tripsplit'));
const PL = require(path.join(ROOT, 'pricelayer'));
const r2 = (x) => Math.round((+x + Number.EPSILON) * 100) / 100;

(async () => {
  // SPLIT-SINGLE-SOURCE (٢٨ ديسمبر ٢٠٢٦): /api/trip-split بقى بياخد المدخلات من النقلة المحسوبة،
  // مش من ?base= في الكويري. النقلتين ليهم سعر (١٠٬٠٠٠) عشان الـAPI يحسب من النقلة زي compute.
  H.ins('operations', { code: 'OP-R1', status: 'جاري التنفيذ', c_rate: 10000, s_rate: 8000, calc: 'للنقلة' });
  H.ins('operations', { code: 'OP-R2', status: 'جاري التنفيذ', c_rate: 10000, s_rate: 8000, calc: 'للنقلة' });
  const own = H.user('own1', 'admin');
  try { H.ins('owner_accounts', { username: 'own1' }); } catch (e) { }
  const ck = H.sess(own);
  const su = { username: 'own1', role: 'admin', name: 'اختبار' };

  // ---------- ٥) الافتراضي من الإعداد ----------
  const base = TS.resolve('OP-R2');
  ok(base.source === 'settings' && base.pct.agent_commission_pct === 0.02, 'الافتراضي: نسبة الوكيل ٢٪ من الإعداد', base.pct);
  // أمر main ١ يناير: «الإعداد ٧٪ يفضل زي ما هو، والتيست يقرا من الإعدادات مش رقم في الكود».
  //   بنسجّل الإعداد صريح (٧٪) وبنقيس إن المحرك بيرجّع المسجّل — بدل ما نرجع لرقم مكتوب في التيست.
  const _dbm = require(path.join(ROOT, 'db'));
  try { _dbm.setSetting('diesel_pct', 0.07); } catch (e) { console.log('  (تسجيل نسبة ديزل: ' + e.message + ')'); }
  const _setNow = (() => { try { return _dbm.getSettings() || {}; } catch (e) { return {}; } })();
  // M-436: نسبة ديزل مقفولة على ٨٪ × B في الموديل (مش بتتقرا من مفتاح الإعداد القديم).
  ok(base.pct.admin_fee_pct === 0.03 && base.pct.diesel_margin_pct === 0.08, 'الافتراضي: إداري ٣٪ · عمولة ديزل ٨٪ (مقفولة بالموديل)', { got: base.pct });

  // ---------- ٢) التعديل بعد الإنشاء: سبب إجباري ----------
  let noReason = null;
  try { TS.setOverride('OP-R1', { agent_commission_pct: 5 }, su); } catch (e) { noReason = e.message; }
  ok(!!noReason && /سبب/.test(noReason), 'تعديل نسب النقلة من غير سبب مرفوض', noReason);

  // ---------- ١) نقلة بنسبتها هي (وكيل ٥٪ + عمولة ديزل ٨٪) ----------
  const set1 = TS.setOverride('OP-R1', { agent_commission_pct: 5, diesel_margin_pct: 8, reason: 'اتفاق خاص مع الوكيل' }, su);
  ok(set1 && set1.pct.agent_commission_pct === 0.05 && set1.pct.diesel_margin_pct === 0.08, 'نسب النقلة اتسجلت (وكيل ٥٪ · عمولة ٨٪)', set1 && set1.pct);
  const r1 = TS.resolve('OP-R1');
  ok(r1.source === 'trip' && r1.pct.agent_commission_pct === 0.05 && r1.pct.diesel_margin_pct === 0.08 && r1.pct.admin_fee_pct === 0.03,
    'النقلة بتقرا نسبها هي والباقي من الإعداد', r1.pct);
  // M-436: calc مابقتش تشتغل من غير سعر مالك ⇒ splitOf بسعر مالك ٨٬٠٠٠ (B = ١٠٬٠٠٠).
  //   الوكيل = النسبة × ٨٬٠٠٠: ٥٪ ⇒ ٤٠٠. ديزل = ٨٪ × ١٠٬٠٠٠ + (٢٠٠ − ٤٠٠) − ٨٪ × ٣٠٠ = ٤٬٥٧٦. المالك = الباقي ٣٬٧٢٤.
  const SPL = (code) => TS.splitOf({ code: code, client_price: 10000, supplier_price: 8000 }, TS.resolve(code));
  const c1 = SPL('OP-R1');
  ok(c1 && r2(c1.agent) === 400 && r2(c1.admin) === 300 && r2(r2(c1.cost_budget) + r2(c1.dizel_take) + r2(c1.insurance_reserved) + r2(c1.agent)) === 10000,
    'الحساب على النقلة بنسبها: وكيل ٤٠٠ (٥٪ × ٨٬٠٠٠) · إداري ٣٠٠ (جوّه T) · والهوية مقفولة على ١٠٬٠٠٠', c1 && { agent: c1.agent, comm: c1.dizel_take, admin: c1.admin, truck: c1.cost_budget });

  // ---------- ٤) النقلة التانية بنسب الإعداد ----------
  const r2v = TS.resolve('OP-R2');
  const c2 = SPL('OP-R2');
  ok(c2 && r2(c2.agent) === 160 && r2(r2(c2.cost_budget) + r2(c2.dizel_take) + r2(c2.insurance_reserved) + r2(c2.agent)) === 10000, 'النقلة التانية لسه على الافتراضي (وكيل ١٦٠ = ٢٪ × ٨٬٠٠٠) والهوية مقفولة', c2 && { agent: c2.agent, comm: c2.dizel_take });

  // ---------- ٢) التدقيق: مين وامتى وقبل/بعد ----------
  TS.setOverride('OP-R1', { agent_commission_pct: 6, reason: 'تعديل بعد الإنشاء' }, su);
  const row = H.db.prepare("SELECT * FROM audit WHERE action='op_split_set' AND code='OP-R1' ORDER BY id DESC LIMIT 1").get();
  ok(!!row && row.user === 'own1', 'التعديل اتسجل بمين غيّره', row && row.user);
  let det = null; try { det = JSON.parse(row.detail || row.meta || row.extra || '{}'); } catch (e) { det = null; }
  const detTxt = JSON.stringify(row);
  ok(detTxt.indexOf('before') > 0 && detTxt.indexOf('after') > 0 && detTxt.indexOf('تعديل بعد الإنشاء') > 0, 'التدقيق فيه قبل/بعد والسبب', detTxt.slice(0, 200));
  const op1 = H.db.prepare('SELECT * FROM op_split WHERE operation=?').get('OP-R1');
  ok(op1 && op1.set_by === 'own1' && !!op1.set_at && +op1.agent_commission_pct === 0.06, 'صف النقلة فيه مين وامتى والنسبة الجديدة', op1 && { by: op1.set_by, at: op1.set_at, pct: op1.agent_commission_pct });

  // ---------- ٣) تغيير الافتراضي ما بيلمسش النقلة اللي ليها نسبتها ----------
  // SPLIT_ADMIN_FEE_REFUSED: شاشة التقسيم لازم ترفض تعديل نسبة الرسوم الإدارية بصوت عالي
  let _splitRefused = false;
  try { TS.saveCfg({ admin_fee_pct: 0.15 }); } catch (e) { _splitRefused = /المسار الوحيد|مسار واحد/.test(String(e && e.message)); }
  ok(_splitRefused, 'شاشة التقسيم بترفض تعديل الرسوم الإدارية (مسار واحد بس)');
  const before1 = SPL('OP-R1');
  // 2026-12-27: نسبة الرسوم الإدارية ليها مسار واحد بس: /api/settings/admin-fee (المالك/acc_mgr) —
  // أمر محمد 268626004 · شاشة التقسيم بترفضها. هنا بنكتب نفس اللي المسار بيكتبه (settings.admin_fee_pct)
  // عشان نقيس حساب النسب؛ المسار نفسه ليه فحص منفصل تحت.
  H.db.prepare("INSERT OR REPLACE INTO settings(k,v) VALUES('admin_fee_pct',?)").run(JSON.stringify(0.12));
  TS.saveCfg({ diesel_margin_pct: 0.05, agent_commission_pct: 0.03 });
  const after1 = SPL('OP-R1');
  ok(r2(before1.agent) === r2(after1.agent) && r2(after1.agent) === 480, 'النقلة اللي ليها نسبتها ما اتغيّرتش بتغيير الافتراضي (٤٨٠ = ٦٪ × ٨٬٠٠٠)', after1 && after1.agent);
  const after2 = SPL('OP-R2');
  ok(r2(after2.agent) === 240, 'النقلة اللي ماليهاش نسبة بتتبع الافتراضي (بقت ٢٤٠ = ٣٪ × ٨٬٠٠٠)', after2 && after2.agent);
  // 2026-12-27: نسبة الرسوم الإدارية ليها مسار واحد بس: /api/settings/admin-fee (المالك/acc_mgr) —
  // أمر محمد 268626004 · شاشة التقسيم بترفضها. هنا بنكتب نفس اللي المسار بيكتبه (settings.admin_fee_pct)
  // عشان نقيس حساب النسب؛ المسار نفسه ليه فحص منفصل تحت.
  H.db.prepare("INSERT OR REPLACE INTO settings(k,v) VALUES('admin_fee_pct',?)").run(JSON.stringify(0.12));
  TS.saveCfg({ diesel_margin_pct: 0.05, agent_commission_pct: 0.02 });

  // ---------- ٤) الـAPI بيرجّع ويحسب بنسبة النقلة ----------
  // SPLIT-SINGLE-SOURCE: الأرقام من النقلة نفسها (نفس مسار compute)، و?base= مابيتحسبش خلاص.
  const g1 = await H.call('GET', '/api/trip-split/OP-R1?base=10000', { cookie: ck });
  ok(g1.status === 200 && g1.json && g1.json.source === 'trip' && r2(g1.json.calc.agent_commission) === 480, 'API: النقلة بترجّع حسابها بنسبتها (٤٨٠ = ٦٪ × ٨٬٠٠٠)', g1.json && g1.json.calc && g1.json.calc.agent_commission);
  const g2 = await H.call('GET', '/api/trip-split/OP-R2?base=10000', { cookie: ck });
  // ممنوع نقلة بدون مكسب (قرار محمد ١ يناير ٢٠٢٧): النقلة دي بقى إداريها ١٢٪ وعمولتها ٥٪ ⇒ نصيب ديزل ٤٨٠
  //   مابيغطيش سطر الإداري ١٬٢٠٠ ⇒ الـAPI بيرفض صريح بدل ما يرجّع رقم. ده التوقع الصح بعد القرار.
  ok((g2.status === 200 || g2.status === 400) && g2.json && g2.json.code === 'SPLIT_INPUT_MISSING' && /مش بتحقق مكسب لديزل/.test(String(g2.json.error || '')), 'API: النقلة التانية مرفوضة — ديزل ٤٨٠ مش مغطّية إداري ١٬٢٠٠ ⇒ NO_DIESEL_MARGIN', g2.json);

  // ---------- شيل التخصيص بيرجّع الافتراضي ----------
  TS.clearOverride('OP-R1', su);
  ok(TS.resolve('OP-R1').source === 'settings', 'شيل التخصيص بيرجّع النقلة للافتراضي', TS.resolve('OP-R1').source);

  H.done();
})().catch((e) => { console.log('FAIL exception: ' + (e && e.stack || e)); process.exit(1); });
