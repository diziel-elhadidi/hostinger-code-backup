'use strict';
// ============================================================================
// test/trip-rates-snapshot.test.js
// قرار محمد ٢٥ ديسمبر ٢٠٢٦ (رسالة 250128891): قبل أي تغيير في الافتراضي، كل نقلة قديمة
// تتثبّت عليها نسبتها الحالية، وبعدها يتغيّر الافتراضي. الجديدة تاخد الجديد.
//
// الملف ده بيشغّل **نفس ملف الـmigration** (migrations/20261225-snapshot-trip-rates.sql)
// على قاعدة حقيقية، ويثبت:
//   ١) النقلة القديمة أرقامها ما اتغيرتش بعد تغيير الافتراضي.
//   ٢) النقلة اللي ليها override موجود ما اتلمستش (نسبتها هي).
//   ٣) النقلة الجديدة تاخد الافتراضي الجديد.
//   ٤) الأعداد: كام نقلة اتثبتت · كام كان ليها override · كام اتسابت.
//   ٥) التشغيل التاني بيضيف صفر صفوف (idempotent).
//
//   node test/trip-rates-snapshot.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const H = require('./_evharness').boot('tripsnap');
const ok = H.ok;
const ROOT = path.join(__dirname, '..');
const TS = require(path.join(ROOT, 'tripsplit'));
const PL = require(path.join(ROOT, 'pricelayer'));
const D = H.D;
const r2 = (x) => Math.round((+x + Number.EPSILON) * 100) / 100;
const SQL = fs.readFileSync(path.join(ROOT, 'migrations', '20261225-snapshot-trip-rates.sql'), 'utf8');

(async () => {
  // الإعداد المخزّن زي برود قبل القرار: ١٢ / ٥ / ٣
  // 2026-12-27: نسبة الرسوم الإدارية ليها مسار واحد بس: /api/settings/admin-fee (المالك/acc_mgr) —
  // أمر محمد 268626004 · شاشة التقسيم بترفضها. هنا بنكتب نفس اللي المسار بيكتبه (settings.admin_fee_pct)
  // عشان نقيس حساب النسب؛ المسار نفسه ليه فحص منفصل تحت.
  H.db.prepare("INSERT OR REPLACE INTO settings(k,v) VALUES('admin_fee_pct',?)").run(JSON.stringify(0.12));
  TS.saveCfg({ diesel_margin_pct: 0.05, agent_commission_pct: 0.03 });
  ok(TS.cfg().agent_commission_pct === 0.03, 'الإعداد المخزّن قبل القرار: وكيل ٣٪', TS.cfg());

  H.ins('operations', { code: 'OP-OLD-1', status: 'تم التسليم' });
  H.ins('operations', { code: 'OP-OLD-2', status: 'مقفلة مالياً' });
  H.ins('operations', { code: 'OP-OVR-1', status: 'جاري التنفيذ' });
  const su = { username: 'own1', role: 'admin' };
  TS.setOverride('OP-OVR-1', { agent_commission_pct: 7, reason: 'اتفاق خاص قبل التثبيت' }, su);

  // ٣١ ديسمبر ٢٠٢٦ (MONEY-ONE-MODEL): الوكيل بقى نسبة من **سعر العربية** = السعر ÷ (١+markup)،
  // مش نسبة من سعر العميل (الموديل القديم). التوقعات بتتحسب من الموديل مش أرقام بإيد.
  const _TRUCK10 = r2(10000 / 1.2);
  const _AG = (pct) => r2(_TRUCK10 * pct);
  const old1Before = TS.calc(10000, TS.resolve('OP-OLD-1').pct, 0);
  const old2Before = TS.calc(10000, TS.resolve('OP-OLD-2').pct, 0);
  const ovrBefore = TS.calc(10000, TS.resolve('OP-OVR-1').pct, 0);
  ok(r2(old1Before.agent_commission) === _AG(0.03) && r2(old2Before.agent_commission) === _AG(0.03), 'قبل التثبيت: النقلتين القديمتين على ٣٪ من سعر العربية (' + _AG(0.03) + ')', [old1Before.agent_commission, old2Before.agent_commission]);
  ok(r2(ovrBefore.agent_commission) === _AG(0.07), 'قبل التثبيت: النقلة اللي ليها override على ٧٪ (' + _AG(0.07) + ')', ovrBefore.agent_commission);

  // ---------- تشغيل الـmigration ----------
  const before = {
    ops: D.db.prepare('SELECT COUNT(*) c FROM operations').get().c,
    rows: D.db.prepare('SELECT COUNT(*) c FROM op_split').get().c,
  };
  D.db.exec(SQL);
  const after = {
    rows: D.db.prepare('SELECT COUNT(*) c FROM op_split').get().c,
    snap: D.db.prepare("SELECT COUNT(*) c FROM op_split WHERE set_by='snapshot-20261225'").get().c,
    kept: D.db.prepare("SELECT COUNT(*) c FROM op_split WHERE set_by IS NOT 'snapshot-20261225' OR set_by IS NULL").get().c,
  };
  console.log('counts: ops=' + before.ops + ' rows_before=' + before.rows + ' rows_after=' + after.rows + ' snapshotted=' + after.snap + ' kept_override=' + after.kept);
  ok(after.rows - before.rows === before.ops - 1, 'التثبيت كتب صف لكل نقلة مالهاش override', { added: after.rows - before.rows, ops: before.ops });
  ok(after.kept === 1, 'النقلة اللي ليها override اتسابت زي ما هي', after.kept);
  const snapRow = D.db.prepare("SELECT * FROM op_split WHERE operation='OP-OLD-1'").get();
  ok(snapRow && +snapRow.admin_fee_pct === 0.12 && +snapRow.diesel_margin_pct === 0.05 && +snapRow.agent_commission_pct === 0.03,
    'الصف المثبّت بالقيم اللي كانت بتتحسبلها (١٢/٥/٣) مش الافتراضي الجديد', snapRow);

  // ---------- تغيير الافتراضي لـ٢٪ بعد التثبيت ----------
  // 2026-12-27: نسبة الرسوم الإدارية ليها مسار واحد بس: /api/settings/admin-fee (المالك/acc_mgr) —
  // أمر محمد 268626004 · شاشة التقسيم بترفضها. هنا بنكتب نفس اللي المسار بيكتبه (settings.admin_fee_pct)
  // عشان نقيس حساب النسب؛ المسار نفسه ليه فحص منفصل تحت.
  H.db.prepare("INSERT OR REPLACE INTO settings(k,v) VALUES('admin_fee_pct',?)").run(JSON.stringify(0.12));
  TS.saveCfg({ diesel_margin_pct: 0.05, agent_commission_pct: 0.02 });
  ok(TS.cfg().agent_commission_pct === 0.02, 'الافتراضي اتغيّر لـ٢٪', TS.cfg().agent_commission_pct);

  const old1After = TS.calc(10000, TS.resolve('OP-OLD-1').pct, 0);
  const old2After = TS.calc(10000, TS.resolve('OP-OLD-2').pct, 0);
  ok(r2(old1After.agent_commission) === r2(old1Before.agent_commission) && r2(old1After.agent_commission) === _AG(0.03),
    'النقلة القديمة أرقامها ما اتغيرتش بعد تغيير الافتراضي (' + _AG(0.03) + ')', { before: old1Before.agent_commission, after: old1After.agent_commission });
  ok(r2(old2After.agent_commission) === _AG(0.03) && r2(old2After.truck_take) === r2(old2Before.truck_take), 'النقلة المقفلة مالياً كمان ما اتغيرتش', old2After.agent_commission);
  ok(TS.resolve('OP-OLD-1').source === 'trip', 'النقلة القديمة بقت بتقرا نسبها المثبّتة', TS.resolve('OP-OLD-1').source);

  H.ins('operations', { code: 'OP-NEW-1', status: 'جاري التنفيذ' });
  const newTrip = TS.calc(10000, TS.resolve('OP-NEW-1').pct, 0);
  ok(r2(newTrip.agent_commission) === _AG(0.02) && TS.resolve('OP-NEW-1').source === 'settings', 'النقلة الجديدة تاخد الافتراضي الجديد (' + _AG(0.02) + ')', { agent: newTrip.agent_commission, src: TS.resolve('OP-NEW-1').source });

  const ovrAfter = TS.calc(10000, TS.resolve('OP-OVR-1').pct, 0);
  ok(r2(ovrAfter.agent_commission) === _AG(0.07), 'النقلة اللي ليها override فضلت على ٧٪', ovrAfter.agent_commission);

  // ---------- idempotent ----------
  D.db.exec(SQL);   // يثبت أي نقلة اتضافت بعد أول تشغيل
  const rowsBefore2 = D.db.prepare('SELECT COUNT(*) c FROM op_split').get().c;
  D.db.exec(SQL);
  const rowsAfter2 = D.db.prepare('SELECT COUNT(*) c FROM op_split').get().c;
  ok(rowsBefore2 === rowsAfter2, 'التشغيل التاني بيضيف صفر صفوف', { before: rowsBefore2, after: rowsAfter2 });

  H.done();
})().catch((e) => { console.log('FAIL exception: ' + (e && e.stack || e)); process.exit(1); });
