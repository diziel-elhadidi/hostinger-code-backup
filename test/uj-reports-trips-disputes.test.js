'use strict';
// ============================================================================
// دفعة ٢١ ديسمبر — دليل البنود:
//   UJ-RP-12 تقرير الوكيل والوقود · TRIP-09 عهدة · TRIP-15 انتهاء
//   UJ-DISP-11-12 نزاع مالي مفتوح بيمنع القفل المالي · UJ-DISP-11-3 العربية اتخبطت أو اتعطلت
//   UJ-SOC-3 النشر التلقائي (مفيش نشر قبل موافقة بشرية)
//   node test/uj-reports-trips-disputes.test.js
// ============================================================================
const path = require('node:path');
const fs = require('node:fs');

const DIR = path.join(__dirname, '..', '.testdata-ujrtd');
fs.rmSync(DIR, { recursive: true, force: true });
fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR;
process.env.NODE_ENV = 'test';
process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
process.env.BOOTFP_DB = path.join(DIR, 'app.db');

try {
  const ep = require.resolve('../envguard');
  require.cache[ep] = {
    id: ep, filename: ep, loaded: true,
    exports: {
      ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => {}, assertNotProdWrite: () => {},
      drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test',
      envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }),
    },
  };
} catch (e) {}
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => {}, note: () => {}, warn: () => {} } }; } catch (e) {}

const D = require('../db');
const ST = require('../stages');
const FU = require('../fuel');
const DG = require('../disputeguide');
const SA = require('../socialauto');

let pass = 0, fail = 0;
const t = async (label, fn) => { try { await fn(); console.log('✓ ' + label); pass++; } catch (e) { console.log('✗ ' + label + ' — ' + e.message); fail++; } };
const ok = (c, m) => { if (!c) throw new Error(m || 'شرط مش متحقق'); };

D.db.exec(`CREATE TABLE IF NOT EXISTS incidents (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT, date TEXT, type TEXT, severity TEXT, status TEXT, title TEXT, operation TEXT, party TEXT, details TEXT, claim REAL, reported_by TEXT, closed_by TEXT, closed_at TEXT, resolution TEXT)`);
const inc = (code, type, status, op) => D.db.prepare('INSERT INTO incidents(code,date,type,severity,status,title,operation,details) VALUES(?,?,?,?,?,?,?,?)').run(code, '2026-12-19', type, 'متوسط', status, 'واقعة ' + code, op, 'تفاصيل');

(async () => {
  // ================= UJ-RP-12: تقرير الوكيل والوقود =================
  await t('UJ-RP-12 تقرير الوقود الشهري لكل عربية: لترات ومصروف وكم واستهلاك وفرق عن الشهر اللي فات', () => {
    FU.ensureTables();
    const add = D.db.prepare('INSERT INTO fuel_fills(code,date,truck,station,liters,price,total,odometer) VALUES(?,?,?,?,?,?,?,?)');
    add.run('FF-1', '2026-12-03', 'TK-F1', 'محطة أ', 100, 15, 1500, 1000);
    add.run('FF-2', '2026-12-14', 'TK-F1', 'محطة ب', 120, 15, 1800, 1500);
    add.run('FF-3', '2026-11-20', 'TK-F1', 'محطة أ', 140, 14.3, 2000, 800);
    const c = { today: '2026-12-20', R: { trucks: [{ code: 'TK-F1', head_plate: 'ط ب ج 5555', type: 'تريلا', supplier: 'SP-9', status: 'متاحة', approval: 'معتمد' }] }, maps: {} };
    const rows = FU.statement(c, { code: 'SP-9' }, 'supplier', '2026-12');
    ok(Array.isArray(rows) && rows.length === 1, 'التقرير مش راجع للعربية: ' + JSON.stringify(rows));
    const r = rows[0];
    ok(+r.liters === 220, 'اللترات: ' + r.liters);
    ok(+r.egp === 3300, 'المصروف: ' + r.egp);
    ok(+r.fills === 2, 'عدد التعبئات: ' + r.fills);
    ok(+r.km === 500, 'المسافة من العداد: ' + r.km);
    ok(+r.l_per_100 === 44, 'الاستهلاك لكل ١٠٠ كم: ' + r.l_per_100);
    ok(+r.prev_egp === 2000 && +r.diff === 1300, 'الفرق عن الشهر اللي فات: ' + JSON.stringify({ prev: r.prev_egp, diff: r.diff }));
  });

  // ================= TRIP-09: مرحلة العهدة =================
  await t('TRIP-09 العهدة مرحلة (٩) في سجل الرحلة: بتتسجل بعد التحميل وبس', () => {
    ok(ST.NAMES[9] === 'عهدة' && ST.NUM.CUSTODY === 9, 'المرحلة ٩ مش «عهدة»');
    ok(ST.DRIVER_STAGES.includes(9) && ST.OFFICE_STAGES.includes(9), 'المرحلة ٩ مش في مراحل السواق/المكتب');
    ok(ST.PREV[9] === 8, 'العهدة مش مربوطة بالتحميل (٨)');
    D.db.prepare("INSERT INTO operations(code,status,start_date) VALUES('OP-C1','تم التحميل','2026-12-19')").run();
    ok(ST.markCustody('OP-C1', { user: 'qa' }) === false, 'العهدة اتسجلت قبل التحميل');
    ST.rec('OP-C1', ST.NUM.LOAD, { user: 'qa' });
    ok(ST.markCustody('OP-C1', { user: 'qa', reason: 'استلم العهدة' }) === true, 'العهدة ماتسجلتش بعد التحميل');
    ok(ST.has('OP-C1', ST.NUM.CUSTODY) === true, 'حدث المرحلة ٩ مش في السجل');
    ok(ST.markCustody('OP-C1', { user: 'qa' }) === false, 'المرحلة ٩ اتكررت');
    const ev = D.db.prepare('SELECT * FROM op_stage_events WHERE op=? AND stage=9').get('OP-C1');
    ok(ev && ev.by_user === 'qa', 'الحدث مش مسجل باسم اللي عمله');
  });

  // ================= TRIP-15: مرحلة الانتهاء =================
  await t('TRIP-15 الانتهاء مرحلة (١٥): «مقفلة مالياً» = انتهاء مش «تم التسليم»', () => {
    ok(ST.NAMES[15] === 'انتهاء' && ST.NUM.END === 15, 'المرحلة ١٥ مش «انتهاء»');
    ok(ST.STATUS_STAGE['مقفلة مالياً'] === 15, 'الحالة «مقفلة مالياً» مش مربوطة بـ١٥');
    ok(ST.STATUS_STAGE['تم التسليم'] === 13, '«تم التسليم» اتلخبطت مع الانتهاء');
    ST.rec('OP-E1', ST.NUM.UNLOAD, { user: 'qa' });
    ok(ST.recordEnd('OP-E1', { user: 'qa' }) === true, 'الانتهاء ماتسجلش');
    ok(ST.has('OP-E1', ST.NUM.END) === true && ST.has('OP-E1', ST.NUM.COLLECT) === true, 'الانتهاء أو التحصيل التلقائي ناقص في السجل');
    ok(ST.stageNoOf({ code: 'OP-E1', status: 'مقفلة مالياً' }) === 15, 'مرحلة النقلة المقفلة مش ١٥');
    ok(ST.stageNoOf({ code: 'OP-NEW', status: 'تم التسليم' }) === 13, 'نقلة مسلّمة من غير سجل اتحسبت انتهاء');
  });

  // ================= UJ-DISP-11-12: نزاع مالي بيمنع القفل =================
  await t('UJ-DISP-11-12 نزاع مالي مفتوح على النقلة بيمنع القفل المالي', () => {
    inc('IC-1', 'نزاع مالي', 'مفتوح', 'OP-D1');
    const d = ST.openFinancialDispute('OP-D1');
    ok(d && d.code === 'IC-1', 'النزاع المفتوح مش راجع: ' + JSON.stringify(d));
    inc('IC-2', 'حادث', 'مفتوح', 'OP-D2');
    ok(ST.openFinancialDispute('OP-D2') === null, 'حادث عادي بيمنع القفل — المفروض النزاع المالي بس');
    inc('IC-3', 'نزاع مالي', 'تم الحل', 'OP-D3');
    ok(ST.openFinancialDispute('OP-D3') === null, 'نزاع متحل لسه بيمنع القفل');
    inc('IC-4', 'نزاع مالي', 'مغلق بدون حل', 'OP-D4');
    ok(ST.openFinancialDispute('OP-D4') === null, 'نزاع مقفول لسه بيمنع القفل');
    ok(ST.openFinancialDispute('OP-NONE') === null && ST.openFinancialDispute('') === null, 'نقلة من غير نزاع رجّعت حاجة');
    const srv = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
    ok(/openFinancialDispute\(ex\.code\)/.test(srv), 'الحارس مش موصول بمسار القفل المالي في server.js');
  });

  await t('UJ-DISP-11-12 دليل استجابة «نزاع مالي» موجود: المبلغ بيتحدد ويتحجز قبل أي صرف', () => {
    const pb = DG.playbookFor('نزاع مالي');
    ok(pb && pb.key === 'نزاع مالي', 'مفيش إجراء للنزاع المالي: ' + JSON.stringify(pb && pb.key));
    const keys = pb.steps.map((s) => s.k);
    ok(keys.includes('freeze') && keys.includes('hold'), 'خطوات تحديد/حجز المبلغ ناقصة: ' + keys.join(','));
    ok(pb.steps.length >= 4, 'الإجراء قصير أوي: ' + pb.steps.length);
  });

  // ================= UJ-DISP-11-3: العربية اتخبطت أو اتعطلت =================
  await t('UJ-DISP-11-3 «العربية اتخبطت أو اتعطلت» بتوصل لإجراء العطل (وقف آمن → إخطار → بدائل)', () => {
    for (const raw of ['عطل العربية', 'اتعطلت', 'عطل']) {
      const pb = DG.playbookFor(raw);
      ok(pb && pb.key === 'عطل', '«' + raw + '» مش بتوصل لإجراء العطل: ' + JSON.stringify(pb && pb.key));
      ok(pb.steps.map((s) => s.k).includes('safe_stop'), 'خطوة الوقف الآمن ناقصة');
    }
    const hd = DG.playbookFor('حادث خبط');
    ok(hd && hd.key === 'حادث', '«حادث خبط» مش بتوصل لإجراء الحادث: ' + JSON.stringify(hd && hd.key));
  });

  // ================= UJ-SOC-3: مفيش نشر قبل موافقة بشرية =================
  await t('UJ-SOC-3 النشر التلقائي: مفيش نشر قبل موافقة بشرية ومفيش نشر مرتين', () => {
    const p = SA.create({ platform: 'فيسبوك', body: 'بوست اختبار', scheduled_at: '2026-12-20' }, { username: 'qa-writer' });
    let e1 = null; try { SA.publishOne(p.id); } catch (e) { e1 = e; }
    ok(e1 && /موافقة بشرية/.test(e1.message), 'مسودة اتنشرت من غير موافقة: ' + (e1 && e1.message));
    SA.act(p.id, 'submit', {}, { username: 'qa-writer' });
    let e2 = null; try { SA.act(p.id, 'approve', {}, { username: 'qa-writer' }); } catch (e) { e2 = e; }
    ok(e2, 'اللي كتب البوست وافق على نفسه');
    SA.act(p.id, 'approve', {}, { username: 'qa-mgr', role: 'marketing' });
    const out = SA.publishOne(p.id);
    ok(out && out.ok === false && out.dry_run === true, 'من غير مفاتيح منصة لازم تجربة جافة مش نشر وهمي: ' + JSON.stringify(out));
    const row = SA.get(p.id);
    ok(!row.published_at, 'البوست اتسجل منشور وهو تجربة جافة');
  });

  console.log(fail ? `\n${fail} فشل · ${pass} نجح` : `\n${pass} نجح · 0 فشل`);
  process.exit(fail ? 1 : 0);
})();
