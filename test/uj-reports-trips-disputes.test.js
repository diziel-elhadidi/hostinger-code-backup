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
    // TRIP-STAGE-LOG-EMPTY (٣١ ديسمبر ٢٠٢٦، قرار main): سجل الأحداث هو المصدر — نقلة بلا أحداث = ١،
    // والحالة مؤشر (stageIndicatorOf) مش مصدر. الفحص القديم كان بيشترط ١٣ من الحالة نفسها.
    ok(ST.stageNoOf({ code: 'OP-NEW', status: 'تم التسليم' }) === 1, 'نقلة بلا أحداث = مرحلة ١ (السجل هو المصدر)');
    ok(ST.stageIndicatorOf({ code: 'OP-NEW', status: 'تم التسليم' }) === 13, 'والحالة «تم التسليم» لسه مؤشر ١٣');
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

  // ================= UJ-DISP-11-3 (بناء ٢١ ديسمبر) =================
  await t('UJ-DISP-11-3 «عطل» نوع في قايمة الأنواع الافتراضية وبيوصل لقايمة محفوظة قديمة', () => {
    const M = require('../meta');
    ok((M.DEFAULT_LISTS.incident_types || []).includes('عطل'), 'النوع «عطل» مش في الافتراضي');
    D.setSetting('lists', Object.assign({}, (D.getSettings().lists || {}), { incident_types: ['حادث', 'تأخير'] }));
    const ls = (D.getSettings().lists || {}).incident_types || [];
    ok(ls.includes('عطل'), 'النوع مش وصل لقايمة محفوظة قديمة: ' + ls.join(','));
    ok(ls[0] === 'حادث' && ls[1] === 'تأخير', 'الترتيب المحفوظ اتغيّر: ' + ls.join(','));
  });

  await t('UJ-DISP-11-3 العربية اتخبطت: أمر صيانة بيتفتح من الحادث ومربوط بيه', () => {
    const MO = require('../maintorders');
    D.db.prepare("INSERT INTO trucks(code,head_plate,type,status,approval,supplier,is_test) VALUES('TK-9','ط ب ج 9001','تريلا','متاحة','معتمد','SP-9',0)").run();
    D.db.prepare("INSERT INTO operations(code,truck,status,start_date) VALUES('OP-I1','TK-9','في الطريق','2026-12-18')").run();
    inc('IC-M1', 'عطل', 'مفتوح', 'OP-I1');
    const u = { username: 'ops1', name: 'تشغيل', role: 'operations' };
    const o = MO.fromIncident('IC-M1', {}, u);
    ok(o && o.code && o.incident === 'IC-M1', 'الأمر مش راجع مربوط بالحادث: ' + JSON.stringify(o));
    ok(o.truck === 'TK-9', 'العربية جاية غلط: ' + o.truck);
    ok(o.kind === 'عطل', 'نوع الأمر: ' + o.kind);
    ok(String(o.opened_at).slice(0, 10) === '2026-12-19', 'تاريخ الفتح مش تاريخ الحادث: ' + o.opened_at);
    ok(MO.downtimeHours(o) >= 0, 'مدة التوقف مش محسوبة');
    let e = null; try { MO.fromIncident('IC-M1', {}, u); } catch (x) { e = x; }
    ok(e && /أمر صيانة مفتوح/.test(e.message), 'اتفتح أمرين على نفس الحادث');
  });

  await t('UJ-DISP-11-3 مطالبة النزاع بتتقيد في الحسابات بانتظار اعتماد ومش بتدخل الكشف قبل كده', () => {
    const CL = require('../claims');
    D.db.prepare("INSERT INTO parties(code,name,type,status,approval) VALUES('CL-9','عميل نزاع','عميل مباشر','نشط','معتمد')").run();
    inc('IC-M2', 'نزاع مالي', 'مفتوح', 'OP-I1');
    D.db.prepare("UPDATE incidents SET party='CL-9', claim=7500 WHERE code='IC-M2'").run();
    const u = { username: 'acc1', name: 'محاسب', role: 'accountant' };
    const bad = (m) => Object.assign(new Error(m), { status: 400 });
    const nf = (m) => Object.assign(new Error(m || 'nf'), { status: 404 });
    let e1 = null; try { CL.postClaim('IC-M2', u, {}, bad, nf); } catch (x) { e1 = x; }
    ok(e1 && /اختار نوع الحركة/.test(e1.message), 'المطالبة اتقيدت من غير نوع حركة');
    const r = CL.postClaim('IC-M2', u, { type: 'فاتورة عميل' }, bad, nf);
    ok(r.ok && r.ledger && +r.amount === 7500, 'القيد مش راجع: ' + JSON.stringify(r));
    const row = D.db.prepare('SELECT * FROM ledger WHERE code=?').get(r.ledger);
    ok(row && row.review === 'بانتظار الاعتماد', 'القيد مش بانتظار الاعتماد: ' + (row && row.review));
    ok(row.party === 'CL-9' && row.operation === 'OP-I1' && row.doc_no === 'IC-M2', 'القيد مش مربوط بالطرف/النقلة/الحادث');
    const incRow = D.db.prepare('SELECT claim_ledger FROM incidents WHERE code=?').get('IC-M2');
    ok(incRow.claim_ledger === r.ledger, 'الحادث مش مربوط بالقيد');
    const K2 = require('../compute'); const c = K2.computeAll();
    const lg = (c.R.ledger || []).find((x) => x.code === r.ledger);
    ok(lg && lg._hold === true, 'القيد دخل الحسابات قبل الاعتماد');
    let e2 = null; try { CL.postClaim('IC-M2', u, { type: 'فاتورة عميل' }, bad, nf); } catch (x) { e2 = x; }
    ok(e2 && /اتقيدت بالفعل/.test(e2.message), 'المطالبة اتقيدت مرتين');
  });

  console.log(fail ? `\n${fail} فشل · ${pass} نجح` : `\n${pass} نجح · 0 فشل`);
  process.exit(fail ? 1 : 0);
})();
