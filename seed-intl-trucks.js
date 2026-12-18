#!/usr/bin/env node
// seed-intl-trucks.js — شاحنات تجريبية على محاور مصر وليبيا والسودان والخليج. التيست بس.
//
// التشغيل من مجلد السيرفر اللي فيه db.js:
//   node seed-intl-trucks.js --dry
//   DIZIEL_TEST=1 node seed-intl-trucks.js
//   DIZIEL_TEST=1 node seed-intl-trucks.js --op=TEST-MAP-OP-1 --offer=TEST-MAP-RQ-1
//
// بيعمل:
//   ١. ٣٣ شاحنة (TEST-INTL-TRK-1..33) و٣٣ عملية (TEST-INTL-OP-1..33) على نفس قالب عملية موجودة.
//   ٢. ٢٢ في مصر (دلتا وقاهرة وإسكندرية وقناة وسواحل + طرق صحراوية)، ٤ ليبيا، ٣ السودان، ٤ الخليج.
//   ٣. مسار ١٢ نقطة لكل عربية على الطريق الحقيقي، وآخر نقطة عمرها أقل من دقيقة (live).
//   ٤. مفيش أي لمس لبرود: الحرس بيرفض أي قاعدة مش تيست.
// الأعمدة: operations(truck, driver, offer, status) و track_points(operation, lat, lng, acc, speed, ts).
'use strict';
const D = require('./db');
const os = require('node:os');
const dry = process.argv.includes('--dry');
const arg = (k) => { const p = process.argv.find((a) => a.startsWith('--' + k + '=')); return p ? p.split('=').slice(1).join('=') : ''; };

// ---- حرس التيست: نفس منطق seed-20-trucks.js، وزيه بالحرف ----
const asStr = (v, self) => { try { if (typeof v === 'function') v = v.call(self); } catch (e) { return ''; } return typeof v === 'string' ? v.trim() : ''; };
let dbPath = '', dbFrom = '';
for (const k of ['location', 'name', 'filename', 'file', 'dbPath']) { dbPath = asStr((D.db || {})[k], D.db); if (dbPath) { dbFrom = 'D.db.' + k; break; } }
if (!dbPath) for (const k of ['path', 'DB_PATH', 'dbPath']) { dbPath = asStr(D[k], D); if (dbPath) { dbFrom = 'D.' + k; break; } }
const dataDir = String(process.env.DATA_DIR || '').trim();
if (!dbPath) { dbPath = dataDir; dbFrom = dataDir ? 'DATA_DIR' : ''; }
const envOk = process.env.DIZIEL_TEST === '1';
const isTest = /test/i.test([dbPath, process.cwd(), dataDir].filter(Boolean).join(' | '));
// 2026-12-18: قاعدة التيست نفسها جوه مجلد ops-data (domains/test.diziel.app/ops-data)،
// فالحكم بيتاخد من مسار القاعدة نفسه: فيه test = تيست، فيه ops-data من غير test = برود.
const looksProd = /(^|[\/\\])(prod|production|ops-data)([\/\\]|$)/i.test(dbPath) && !/test/i.test(dbPath);
console.log('فحص الحرس:');
console.log('  DIZIEL_TEST   = ' + (envOk ? '1 (مظبوط)' : '(مش متظبط)'));
console.log('  مسار القاعدة  = ' + (dbPath || '(مفيش)') + (dbFrom ? '   [من ' + dbFrom + ']' : ''));
console.log('  DATA_DIR      = ' + (dataDir || '(مش متظبط)'));
console.log('  مجلد التشغيل  = ' + process.cwd());
console.log('  السيرفر       = ' + os.hostname());
if (!envOk) { console.error('وقفت: لازم DIZIEL_TEST=1.'); process.exit(1); }
if (!isTest) { console.error('وقفت: مفيش test في المسار ولا مجلد التشغيل ولا DATA_DIR.'); process.exit(1); }
if (looksProd) { console.error('وقفت: المسار شكله برود — السكربت ده للتيست بس.'); process.exit(1); }
console.log('  النتيجة       = مسموح (تيست)');
console.log('');

// ---- محاور حقيقية: [من, إلى, الدولة, وصف] ----
const P = {
  cairo: [30.04442, 31.235712], giza: [30.013056, 31.208853], alex: [31.200092, 29.918739], tanta: [30.788457, 31.001862],
  mansoura: [31.040948, 31.37847], damietta: [31.416479, 31.813327], portsaid: [31.265289, 32.301866], ismailia: [30.596492, 32.271455],
  suez: [29.966834, 32.549807], zagazig: [30.58768, 31.502], tenth: [30.293714, 31.744227], fayoum: [29.308376, 30.84285],
  benisuef: [29.066132, 31.099428], asyut: [27.178312, 31.185926], sohag: [26.559719, 31.694793], qena: [26.155124, 32.716013],
  luxor: [25.687243, 32.639636], aswan: [24.088938, 32.899829], hurghada: [27.257896, 33.811607], safaga: [26.745, 33.935],
  matrouh: [31.354344, 27.237322], sallum: [31.5667, 25.15], sokhna: [29.6005, 32.3306], kharga: [25.439, 30.558], siwa: [29.2031, 25.5196],
  // ليبيا
  tobruk: [32.0836, 23.9764], derna: [32.7559, 22.6377], benghazi: [32.1167, 20.0667], misrata: [32.3754, 15.0925],
  // السودان
  halfa: [21.8, 31.35], dongola: [19.1667, 30.4833], atbara: [17.6, 33.9667],
  // الخليج
  nuweiba: [28.9667, 34.6667], aqaba: [29.5321, 35.0063], tabuk: [28.3835, 36.5662], riyadh: [24.7136, 46.6753], dammam: [26.4207, 50.0888],
};
const ROUTES = [
  // مصر — دلتا وقاهرة وإسكندرية والقناة والسواحل (١٨)
  [P.cairo, P.alex, 'مصر', 'القاهرة ← إسكندرية (الصحراوي)'],
  [P.tanta, P.mansoura, 'مصر', 'طنطا ← المنصورة'],
  [P.mansoura, P.damietta, 'مصر', 'المنصورة ← دمياط'],
  [P.tanta, P.portsaid, 'مصر', 'طنطا ← بورسعيد'],
  [P.cairo, P.ismailia, 'مصر', 'القاهرة ← الإسماعيلية'],
  [P.ismailia, P.suez, 'مصر', 'الإسماعيلية ← السويس'],
  [P.cairo, P.sokhna, 'مصر', 'القاهرة ← العين السخنة'],
  [P.cairo, P.fayoum, 'مصر', 'القاهرة ← الفيوم'],
  [P.fayoum, P.benisuef, 'مصر', 'الفيوم ← بني سويف'],
  [P.cairo, P.asyut, 'مصر', 'القاهرة ← أسيوط'],
  [P.asyut, P.sohag, 'مصر', 'أسيوط ← سوهاج'],
  [P.sohag, P.qena, 'مصر', 'سوهاج ← قنا'],
  [P.luxor, P.aswan, 'مصر', 'الأقصر ← أسوان'],
  [P.suez, P.hurghada, 'مصر', 'السويس ← الغردقة (ساحل البحر الأحمر)'],
  [P.hurghada, P.safaga, 'مصر', 'الغردقة ← سفاجا'],
  [P.alex, P.matrouh, 'مصر', 'إسكندرية ← مرسى مطروح (الساحل الشمالي)'],
  [P.matrouh, P.sallum, 'مصر', 'مرسى مطروح ← السلوم'],
  [P.zagazig, P.tenth, 'مصر', 'الزقازيق ← العاشر من رمضان'],
  // مصر — طرق صحراوية (٤)
  [P.cairo, P.kharga, 'مصر', 'القاهرة ← الخارجة (الصحراء الغربية)'],
  [P.asyut, P.kharga, 'مصر', 'أسيوط ← الخارجة'],
  [P.cairo, P.siwa, 'مصر', 'القاهرة ← سيوة'],
  [P.safaga, P.qena, 'مصر', 'سفاجا ← قنا (الصحراء الشرقية)'],
  // ليبيا (٤)
  [P.sallum, P.tobruk, 'ليبيا', 'السلوم ← طبرق'],
  [P.tobruk, P.derna, 'ليبيا', 'طبرق ← درنة'],
  [P.derna, P.benghazi, 'ليبيا', 'درنة ← بنغازي'],
  [P.benghazi, P.misrata, 'ليبيا', 'بنغازي ← مصراتة'],
  // السودان (٣)
  [P.aswan, P.halfa, 'السودان', 'أسوان ← وادي حلفا'],
  [P.halfa, P.dongola, 'السودان', 'وادي حلفا ← دنقلا'],
  [P.dongola, P.atbara, 'السودان', 'دنقلا ← عطبرة'],
  // الخليج (٤)
  [P.nuweiba, P.aqaba, 'الخليج', 'نويبع ← العقبة (معدية)'],
  [P.aqaba, P.tabuk, 'الخليج', 'العقبة ← تبوك'],
  [P.tabuk, P.riyadh, 'الخليج', 'تبوك ← الرياض'],
  [P.riyadh, P.dammam, 'الخليج', 'الرياض ← الدمام'],
];
const N = ROUTES.length;
const PLATE_L = ['س ط ع', 'ر ن ب', 'ع ص د', 'م ل ك', 'ق و ر', 'ب ه ج', 'ط ف ش', 'ن ص ر', 'ح م د', 'ك ر م', 'ز ي ن', 'ف ت ح', 'ش ا ك', 'ج م ل', 'د ل ع', 'ت ا ج', 'ص ب ر', 'ع ل م', 'غ ن م', 'ل ط ف', 'و د ن', 'ه ي م', 'ي س ر', 'أ م ل', 'ب ر ق', 'ت م ر', 'ث م ر', 'ج و د', 'ح س ن', 'خ ل ف', 'د ق ي', 'ر س م', 'س ل م'];
const PLATE_N = [4521, 8830, 7714, 1123, 6602, 3345, 9081, 4477, 5210, 7736, 2204, 8859, 3312, 6648, 1170, 9923, 4456, 7789, 2213, 5567, 3390, 1188, 6677, 2245, 9911, 4408, 7723, 1145, 6633, 2219, 8877, 5544, 3377];
const PTS = 12, STEP_MIN = 0.6;

// ---- قالب العملية ----
const wantOp = arg('op');
let tpl = null;
if (wantOp) tpl = D.getRow('operations', wantOp);
if (!tpl) { try { tpl = D.db.prepare('SELECT * FROM operations WHERE truck IS NOT NULL ORDER BY rowid DESC LIMIT 1').get(); } catch (e) { tpl = null; } }
if (!tpl) { console.error('مفيش عملية نستنسخ منها. شغّل test-data-order.js الأول، أو مرّر --op=<كود عملية>.'); process.exit(1); }
const wantOffer = arg('offer') || tpl.offer || null;
if (wantOffer && !D.getRow('offers', wantOffer)) { console.error('مفيش الطلب ' + wantOffer + '.'); process.exit(1); }
let srcTruck = tpl.truck && D.getRow('trucks', tpl.truck) ? tpl.truck : ((D.db.prepare('SELECT code FROM trucks LIMIT 1').get() || {}).code);
const tplTruck = srcTruck ? D.getRow('trucks', srcTruck) : null;
if (!tplTruck) { console.error('مفيش شاحنة نستنسخ منها.'); process.exit(1); }
let drivers = [];
try { drivers = D.db.prepare('SELECT code FROM drivers LIMIT 50').all().map((x) => x.code); } catch (e) { drivers = []; }

const now = Date.now();
const insPt = D.db.prepare('INSERT INTO track_points(operation,lat,lng,acc,speed,ts) VALUES(?,?,?,?,?,?)');
const lerp = (a, b, f) => [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];

if (dry) {
  console.log('[dry] قالب العملية: ' + tpl.code + ' | الطلب: ' + (wantOffer || '-') + ' | ' + N + ' شاحنة');
  ROUTES.forEach((r, i) => console.log('[dry] TEST-INTL-OP-' + (i + 1) + ' | ' + r[2] + ' | ' + r[3] + ' | لوحة ' + PLATE_L[i] + ' ' + PLATE_N[i]));
  process.exit(0);
}

let madeTrucks = 0, madeOps = 0, pts = 0;
for (let i = 1; i <= N; i++) {
  const code = 'TEST-INTL-OP-' + i, trk = 'TEST-INTL-TRK-' + i, plate = PLATE_L[i - 1] + ' ' + PLATE_N[i - 1];
  if (!D.getRow('trucks', trk)) {
    const row = Object.assign({}, tplTruck, { code: trk, head_plate: plate });
    delete row.id;
    try { D.insert('trucks', row, 'instinct-test'); madeTrucks++; } catch (e) { console.error('فشل شاحنة ' + trk + ': ' + e.message); }
  }
  if (!D.getRow('operations', code)) {
    const row = Object.assign({}, tpl, { code, truck: trk, status: 'جاري التنفيذ', client_ok: 'موافق', client_ok_at: new Date().toISOString(), client_ok_note: null, note: 'اختبار: محاور دولية — ' + ROUTES[i - 1][2] });
    if (wantOffer) row.offer = wantOffer;
    if (drivers.length) row.driver = drivers[(i - 1) % drivers.length];
    delete row.id;
    try { D.insert('operations', row, 'instinct-test'); madeOps++; } catch (e) { console.error('فشل عملية ' + code + ': ' + e.message); continue; }
  } else {
    try { D.update('operations', code, { truck: trk, status: 'جاري التنفيذ' }, 'instinct-test'); } catch (e) { console.error('فشل ربط ' + code + ': ' + e.message); }
  }
  const [from, to] = ROUTES[i - 1];
  const f0 = 0.30 + (i % 6) * 0.07;
  const span = 0.12;
  D.db.prepare('DELETE FROM track_points WHERE operation=?').run(code);
  for (let k = 0; k < PTS; k++) {
    const f = f0 - span + (span * k / (PTS - 1));
    const ll = lerp(from, to, Math.max(0, Math.min(1, f)));
    const ts = Math.round(now - (PTS - 1 - k) * STEP_MIN * 60000);
    insPt.run(code, +ll[0].toFixed(6), +ll[1].toFixed(6), 12, 55 + (i % 20), ts); pts++;
  }
}

console.log('اتعمل ' + madeTrucks + ' شاحنة، ' + madeOps + ' عملية، ' + pts + ' نقطة موقع.');
const by = {};
ROUTES.forEach((r) => { by[r[2]] = (by[r[2]] || 0) + 1; });
console.log('التوزيع: ' + Object.keys(by).map((k) => k + ' ' + by[k]).join(' • '));
console.log('');
console.log('تنضيف:');
console.log("  DELETE FROM track_points WHERE operation LIKE 'TEST-INTL-%';");
console.log("  DELETE FROM operations WHERE code LIKE 'TEST-INTL-OP-%';");
console.log("  DELETE FROM trucks WHERE code LIKE 'TEST-INTL-TRK-%';");
