#!/usr/bin/env node
'use strict';
// ============================================================================
// scripts/seed-map-demo.js — بيانات تجريبية لخريطة التتبّع.
//
// الأصل: fix-map-ops.js اللي اتكتب على الشجرة الحية 2026-12-18 04:27 واتنقل هنا
// بأمر main 2026-12-19 (كان مش في الفرع، وtestguard كان بيشوفه كاستعلامات جديدة).
//
// بيعمل إيه: بيزرع شاحنات وعمليات ونقاط تتبّع للطلب TEST-MAP-RQ-1
//   (INSERT على trucks · operations · track_points، وDELETE لنقاط التتبّع قبل الزرع).
//
// ⚠️ سكربت تجريبي بيكتب على قاعدة **التيست** بس. ممنوع على برود.
// ============================================================================
// TEST-FILTER-ALL: سكربت بيانات تجريبية للخريطة على قاعدة التيست بس — كل استعلاماته هنا زرع/تنضيف تجريبي، وممنوع على برود (حارس NODE_ENV).
if (String(process.env.NODE_ENV || '').toLowerCase() === 'production') {
  console.error('seed-map-demo: ممنوع على برود (NODE_ENV=production). ده سكربت بيانات تجريبية للتيست بس.');
  process.exit(1);
}
if (/\/ops-data$|\/domains\/dashboard\.diziel\.app\//.test(String(process.env.DATA_DIR || ''))) {
  console.error('seed-map-demo: DATA_DIR بيشاور على برود (' + process.env.DATA_DIR + '). اطفي.');
  process.exit(1);
}
const D = require('../db');
const OFFER = 'TEST-MAP-RQ-1';
const PLATES = ['م ل ك ١١٢٣','ق و ر ٦٦٠٢','ب ه ج ٣٣٤٥','ط ف ش ٩٠٨١','ن ص ر ٤٤٧٧','ح م د ٥٢١٠','ك ر م ٧٧٣٦','ز ي ن ٢٢٠٤','ف ت ح ٨٨٥٩','ش ا ك ٣٣١٢','ج م ل ٦٦٤٨','د ل ع ١١٧٠','ت ا ج ٩٩٢٣','ص ب ر ٤٤٥٦','ع ل م ٧٧٨٩','غ ن م ٢٢١٣','ل ط ف ٥٥٦٧'];
const ROUTES = [
 [[30.788457,31.001862],[31.265289,32.301866]],
 [[31.040948,31.37847],[31.416479,31.813327]],
 [[27.178312,31.185926],[26.559719,31.694793]],
 [[25.687243,32.639636],[26.155124,32.716013]],
 [[30.04442,31.235712],[29.308376,30.84285]],
 [[30.013056,31.208853],[29.066132,31.099428]],
 [[30.596492,32.271455],[29.966834,32.549807]],
 [[30.04442,31.235712],[31.354344,27.237322]],
 [[30.58768,31.502],[30.293714,31.744227]],
 [[28.109878,30.750299],[27.178312,31.185926]],
 [[30.04442,31.235712],[29.6005,32.3306]],
 [[30.554971,31.009018],[30.788457,31.001862]],
 [[31.265289,32.301866],[30.596492,32.271455]],
 [[26.559719,31.694793],[26.155124,32.716013]],
 [[30.466667,31.183333],[30.04442,31.235712]],
 [[31.200092,29.918739],[31.354344,27.237322]],
 [[24.088938,32.899829],[25.687243,32.639636]]
];
const cols = (t) => D.db.prepare('PRAGMA table_info(' + t + ')').all().map(c => c.name).filter(n => n !== 'id');
function insertCopy(table, tpl, over) {
  const cs = cols(table);
  const row = Object.assign({}, tpl, over);
  const names = cs.map(c => '"' + c + '"').join(',');
  const qs = cs.map(() => '?').join(',');
  D.db.prepare('INSERT INTO ' + table + '(' + names + ') VALUES(' + qs + ')').run(...cs.map(c => row[c] === undefined ? null : row[c]));
}
const cnt = (s) => D.db.prepare(s).get().c;
const opsOnOffer = () => cnt("SELECT COUNT(*) c FROM operations WHERE offer='" + OFFER + "'");
const trkCnt = () => cnt("SELECT COUNT(*) c FROM trucks WHERE code LIKE 'TEST-TRK-%'");

console.log('=== قبل ===');
console.log('عمليات على الطلب:', opsOnOffer(), '| TEST-TRK:', trkCnt(), '| شاحنات TR-9:', cnt("SELECT COUNT(*) c FROM trucks WHERE code LIKE 'TR-9%'"));
console.log('نقاط TEST-MAP-OP غير 1/2/3:', cnt("SELECT COUNT(*) c FROM track_points WHERE operation LIKE 'TEST-MAP-OP-%' AND operation NOT IN ('TEST-MAP-OP-1','TEST-MAP-OP-2','TEST-MAP-OP-3')"));

const d1 = D.db.prepare("DELETE FROM operations WHERE code BETWEEN 'OP-2026-554' AND 'OP-2026-587' AND offer=?").run(OFFER);
const d2 = D.db.prepare("DELETE FROM trucks WHERE code LIKE 'TR-9%' AND created_by='instinct-test' AND created_at >= '2026-12-05T16:50'").run();
const d3 = D.db.prepare("DELETE FROM track_points WHERE operation LIKE 'TEST-MAP-OP-%' AND operation NOT IN ('TEST-MAP-OP-1','TEST-MAP-OP-2','TEST-MAP-OP-3')").run();
console.log('=== الحذف ===');
console.log('عمليات متمسوحة:', d1.changes, '| شاحنات متمسوحة:', d2.changes, '| نقاط متمسوحة:', d3.changes);
console.log('=== بعد الحذف ===');
console.log('عمليات على الطلب:', opsOnOffer(), '| TEST-TRK:', trkCnt());

// ==== إنشاء TEST-TRK-4..20 و TEST-MAP-OP-4..20 بـINSERT مباشر ====
const tplTruck = D.getRow('trucks', 'TEST-TRK-1');
const tplOp = D.getRow('operations', 'TEST-MAP-OP-1');
if (!tplTruck || !tplOp) { console.error('لا يوجد قالب ننسخ منه'); process.exit(1); }
const now = Date.now(), N = 12, STEP_MIN = 0.6;
const insPt = D.db.prepare('INSERT INTO track_points(operation,lat,lng,acc,speed,ts) VALUES(?,?,?,?,?,?)');
const lerp = (a, b, f) => [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
let madeT = 0, madeO = 0, madeP = 0;
for (let i = 4; i <= 20; i++) {
  const trk = 'TEST-TRK-' + i, opc = 'TEST-MAP-OP-' + i;
  if (!D.getRow('trucks', trk)) { insertCopy('trucks', tplTruck, { code: trk, head_plate: PLATES[i - 4], created_by: 'instinct-test' }); madeT++; }
  if (!D.getRow('operations', opc)) {
    insertCopy('operations', tplOp, { code: opc, offer: OFFER, truck: trk, status: 'جاري التنفيذ', note: 'اختبار: ٢٠ عربية',
      client_ok: i % 3 === 0 ? 'بانتظار موافقة العميل' : 'موافق', client_ok_at: i % 3 === 0 ? null : new Date().toISOString(), client_ok_note: null, created_by: 'instinct-test' });
    madeO++;
  } else {
    D.db.prepare("UPDATE operations SET truck=?, offer=?, status='جاري التنفيذ' WHERE code=?").run(trk, OFFER, opc);
  }
  const [from, to] = ROUTES[i - 4];
  const f0 = 0.35 + (i % 5) * 0.08, span = 0.14;
  D.db.prepare('DELETE FROM track_points WHERE operation=?').run(opc);
  for (let k = 0; k < N; k++) {
    const f = Math.max(0, Math.min(1, f0 - span + (span * k / (N - 1))));
    const ll = lerp(from, to, f);
    insPt.run(opc, +ll[0].toFixed(6), +ll[1].toFixed(6), 12, 55 + (i % 20), Math.round(now - (N - 1 - k) * STEP_MIN * 60000));
    madeP++;
  }
}
console.log('=== الإنشاء ===');
console.log('شاحنات:', madeT, '| عمليات:', madeO, '| نقاط:', madeP);
console.log('=== التحقق النهائي ===');
const ops = D.db.prepare("SELECT code,truck FROM operations WHERE offer=? ORDER BY code").all(OFFER);
const withPts = D.db.prepare("SELECT operation, COUNT(*) c FROM track_points WHERE operation LIKE 'TEST-MAP-OP-%' GROUP BY operation").all();
console.log('عمليات على الطلب:', ops.length);
console.log('أكواد:', ops.map(o => o.code).join(','));
console.log('عمليات عليها نقاط:', withPts.length, '| إجمالي النقاط:', withPts.reduce((s, r) => s + r.c, 0));
console.log('كل عملية ليها نقاط؟', ops.every(o => withPts.some(w => w.operation === o.code)));
console.log('trucks_needed:', D.getRow('offers', OFFER).trucks_needed, '| TEST-TRK:', trkCnt());
console.log('عمليات من غير شاحنة موجودة:', ops.filter(o => !D.getRow('trucks', o.truck)).length);
