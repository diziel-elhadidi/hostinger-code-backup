#!/usr/bin/env node
// seed-20-trucks.js — ٢٠ عربية على خريطة الطلب المجمّع TEST-MAP-RQ-1. التيست بس.
//
// التشغيل من مجلد السيرفر اللي فيه db.js:
//   node seed-20-trucks.js --dry
//   DIZIEL_TEST=1 node seed-20-trucks.js
//
// بيعمل:
//   ١. يخلي trucks_needed = 20 على الطلب.
//   ٢. يضمن ٢٠ عملية TEST-MAP-OP-1..20 على نفس الطلب (الموجود بيتساب، والناقص بيتنسخ من عملية موجودة).
//   ٣. ٢٠ شاحنة بلوحات مختلفة (TEST-TRK-1..20) وكل عملية على شاحنة لوحدها.
//   ٤. مسار ١٢ نقطة لكل عربية على طريق حقيقي جوه مصر، وآخر نقطة عمرها أقل من دقيقة (live).
// الأعمدة المستخدمة: operations(truck, driver) و track_points(operation, lat, lng, acc, speed, ts). مفيش plate/driver_name/unverified.
'use strict';
const D = require('./db');
const os = require('node:os');
const dry = process.argv.includes('--dry');

// ---- حرس التيست ----
const asStr = (v, self) => { try { if (typeof v === 'function') v = v.call(self); } catch (e) { return ''; } return typeof v === 'string' ? v.trim() : ''; };
let dbPath = '', dbFrom = '';
for (const k of ['location', 'name', 'filename', 'file', 'dbPath']) { dbPath = asStr((D.db || {})[k], D.db); if (dbPath) { dbFrom = 'D.db.' + k; break; } }
if (!dbPath) for (const k of ['path', 'DB_PATH', 'dbPath']) { dbPath = asStr(D[k], D); if (dbPath) { dbFrom = 'D.' + k; break; } }
const dataDir = String(process.env.DATA_DIR || '').trim();
if (!dbPath) { dbPath = dataDir; dbFrom = dataDir ? 'DATA_DIR' : ''; }
const envOk = process.env.DIZIEL_TEST === '1';
const isTest = /test/i.test([dbPath, process.cwd(), dataDir].filter(Boolean).join(' | '));
console.log('فحص الحرس:');
console.log('  DIZIEL_TEST   = ' + (envOk ? '1 (مظبوط)' : '(مش متظبط)'));
console.log('  مسار القاعدة  = ' + (dbPath || '(مفيش)') + (dbFrom ? '   [من ' + dbFrom + ']' : ''));
console.log('  DATA_DIR      = ' + (dataDir || '(مش متظبط)'));
console.log('  مجلد التشغيل  = ' + process.cwd());
console.log('  السيرفر       = ' + os.hostname());
if (!envOk) { console.error('وقفت: لازم DIZIEL_TEST=1.'); process.exit(1); }
if (!isTest) { console.error('وقفت: مفيش test في المسار ولا مجلد التشغيل ولا DATA_DIR.'); process.exit(1); }
console.log('  النتيجة       = مسموح (تيست)');
console.log('');

const OFFER = 'TEST-MAP-RQ-1';
const NEED = 20;
const PLATE_L = ['س ط ع', 'ر ن ب', 'ع ص د', 'م ل ك', 'ق و ر', 'ب ه ج', 'ط ف ش', 'ن ص ر', 'ح م د', 'ك ر م', 'ز ي ن', 'ف ت ح', 'ش ا ك', 'ج م ل', 'د ل ع', 'ت ا ج', 'ص ب ر', 'ع ل م', 'غ ن م', 'ل ط ف'];
const PLATE_N = [4521, 8830, 7714, 1123, 6602, 3345, 9081, 4477, 5210, 7736, 2204, 8859, 3312, 6648, 1170, 9923, 4456, 7789, 2213, 5567];
// طرق حقيقية جوه مصر: [من, إلى] بإحداثيات المدن
const C = {
  cairo: [30.04442, 31.235712], giza: [30.013056, 31.208853], alex: [31.200092, 29.918739], tanta: [30.788457, 31.001862],
  mansoura: [31.040948, 31.37847], damietta: [31.416479, 31.813327], portsaid: [31.265289, 32.301866], ismailia: [30.596492, 32.271455],
  suez: [29.966834, 32.549807], zagazig: [30.58768, 31.502], tenth: [30.293714, 31.744227], benha: [30.466667, 31.183333],
  shebin: [30.554971, 31.009018], fayoum: [29.308376, 30.84285], benisuef: [29.066132, 31.099428], minya: [28.109878, 30.750299],
  asyut: [27.178312, 31.185926], sohag: [26.559719, 31.694793], qena: [26.155124, 32.716013], luxor: [25.687243, 32.639636],
  aswan: [24.088938, 32.899829], hurghada: [27.257896, 33.811607], matrouh: [31.354344, 27.237322], sokhna: [29.6005, 32.3306],
};
const ROUTES = [
  [C.cairo, C.alex], [C.cairo, C.aswan], [C.cairo, C.hurghada], [C.tanta, C.portsaid], [C.mansoura, C.damietta],
  [C.asyut, C.sohag], [C.luxor, C.qena], [C.cairo, C.fayoum], [C.giza, C.benisuef], [C.ismailia, C.suez],
  [C.cairo, C.matrouh], [C.zagazig, C.tenth], [C.minya, C.asyut], [C.cairo, C.sokhna], [C.shebin, C.tanta],
  [C.portsaid, C.ismailia], [C.sohag, C.qena], [C.benha, C.cairo], [C.alex, C.matrouh], [C.aswan, C.luxor],
];
const N = 12, STEP_MIN = 0.6;

const offer = D.getRow('offers', OFFER);
if (!offer) { console.error('مفيش الطلب ' + OFFER + ' على التيست. شغّل test-data-order.js الأول.'); process.exit(1); }
const ops = [];
for (let i = 1; i <= NEED; i++) { const r = D.getRow('operations', 'TEST-MAP-OP-' + i); if (r) ops.push(r); }
if (!ops.length) { console.error('مفيش أي عملية TEST-MAP-OP-* على التيست.'); process.exit(1); }
const tpl = ops[0];
let srcTruck = tpl.truck && D.getRow('trucks', tpl.truck) ? tpl.truck : ((D.db.prepare('SELECT code FROM trucks LIMIT 1').get() || {}).code);
const tplTruck = srcTruck ? D.getRow('trucks', srcTruck) : null;
if (!tplTruck) { console.error('مفيش شاحنة نستنسخ منها.'); process.exit(1); }
let drivers = [];
try { drivers = D.db.prepare('SELECT code FROM drivers LIMIT 50').all().map(x => x.code); } catch (e) { drivers = []; }

const now = Date.now();
const insPt = D.db.prepare('INSERT INTO track_points(operation,lat,lng,acc,speed,ts) VALUES(?,?,?,?,?,?)');
const lerp = (a, b, f) => [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];

if (dry) {
  console.log('[dry] الطلب ' + OFFER + ' هيتظبط على trucks_needed=' + NEED);
  ROUTES.forEach((r, i) => console.log('[dry] TEST-MAP-OP-' + (i + 1) + ' | لوحة ' + PLATE_L[i] + ' ' + PLATE_N[i] + ' | مسار من ' + r[0].join(',') + ' إلى ' + r[1].join(',')));
  process.exit(0);
}

// ١) الطلب: ٢٠ عربية
try { D.update('offers', OFFER, { trucks_needed: NEED }, 'instinct-test'); console.log('الطلب ' + OFFER + ': trucks_needed=' + NEED); }
catch (e) { console.error('فشل تعديل الطلب: ' + e.message); }

// ٢) الشاحنات + العمليات + النقاط
let madeTrucks = 0, madeOps = 0, pts = 0;
for (let i = 1; i <= NEED; i++) {
  const code = 'TEST-MAP-OP-' + i, trk = 'TEST-TRK-' + i, plate = PLATE_L[i - 1] + ' ' + PLATE_N[i - 1];
  // شاحنة
  if (!D.getRow('trucks', trk)) {
    const row = Object.assign({}, tplTruck, { code: trk, head_plate: plate });
    delete row.id;
    try { D.insert('trucks', row, 'instinct-test'); madeTrucks++; } catch (e) { console.error('فشل شاحنة ' + trk + ': ' + e.message); }
  }
  // عملية
  if (!D.getRow('operations', code)) {
    const row = Object.assign({}, tpl, { code, offer: OFFER, truck: trk, status: 'جاري التنفيذ', client_ok: i % 3 === 0 ? 'بانتظار موافقة العميل' : 'موافق', client_ok_at: i % 3 === 0 ? null : new Date().toISOString(), client_ok_note: null, note: 'اختبار: ٢٠ عربية' });
    if (drivers.length) row.driver = drivers[(i - 1) % drivers.length];
    delete row.id;
    try { D.insert('operations', row, 'instinct-test'); madeOps++; } catch (e) { console.error('فشل عملية ' + code + ': ' + e.message); continue; }
  } else {
    try { D.update('operations', code, { truck: trk, offer: OFFER, status: 'جاري التنفيذ' }, 'instinct-test'); } catch (e) { console.error('فشل ربط ' + code + ': ' + e.message); }
  }
  // نقاط الموقع على الطريق
  const [from, to] = ROUTES[i - 1];
  const f0 = 0.35 + (i % 5) * 0.08;                    // مكان العربية على الطريق
  const span = 0.14;                                   // طول المسار اللي اتقطعه في آخر ~٧ دقايق
  D.db.prepare('DELETE FROM track_points WHERE operation=?').run(code);
  for (let k = 0; k < N; k++) {
    const f = f0 - span + (span * k / (N - 1));
    const ll = lerp(from, to, Math.max(0, Math.min(1, f)));
    const ts = Math.round(now - (N - 1 - k) * STEP_MIN * 60000);
    insPt.run(code, +ll[0].toFixed(6), +ll[1].toFixed(6), 12, 55 + (i % 20), ts); pts++;
  }
}

console.log('اتعمل ' + madeTrucks + ' شاحنة، ' + madeOps + ' عملية، ' + pts + ' نقطة موقع.');
console.log('');
const rq = D.getRow('offers', OFFER);
console.log(OFFER + ' | trucks_needed=' + (rq && rq.trucks_needed) + ' | العميل ' + (rq && rq.client));
let us = [];
try { us = D.db.prepare("SELECT username, name FROM users WHERE role='portal' AND party=?").all(rq && rq.client); } catch (e) {}
console.log('حسابات البوابة على الطرف ده: ' + (us.length ? us.map(u => u.username).join(' • ') : 'مفيش'));
for (let i = 1; i <= NEED; i++) {
  const o = D.getRow('operations', 'TEST-MAP-OP-' + i) || {};
  const t = o.truck ? D.getRow('trucks', o.truck) : null;
  console.log('  OP-' + i + ' → ' + (o.truck || '-') + ' | ' + ((t && t.head_plate) || '-') + ' | ' + (o.client_ok || '-'));
}
console.log('');
console.log('تنضيف:');
console.log("  DELETE FROM track_points WHERE operation LIKE 'TEST-MAP-%';");
console.log("  DELETE FROM operations WHERE code LIKE 'TEST-MAP-OP-%' AND code NOT IN ('TEST-MAP-OP-1','TEST-MAP-OP-2','TEST-MAP-OP-3');");
console.log("  DELETE FROM trucks WHERE code LIKE 'TEST-TRK-%';");
