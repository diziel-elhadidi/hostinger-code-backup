#!/usr/bin/env node
// seed-track-order.js — مواقع تجريبية لخريطة الطلب TEST-MAP-RQ-1. التيست بس.
//
// التشغيل من مجلد السيرفر اللي فيه db.js:
//   node seed-track-order.js --dry
//   DIZIEL_TEST=1 node seed-track-order.js
//
// بيمسح أي نقاط قديمة للعمليات التلاتة ويكتب مسار ١٢ نقطة لكل واحدة،
// كل عربية جاية من اتجاه مختلف، وآخر نقطة عمرها أقل من دقيقة (يعني live).
// الأعمدة المستخدمة: operation, lat, lng, acc, speed, ts — بس.
'use strict';
const D = require('./db');
const os = require('node:os');
const dry = process.argv.includes('--dry');

// ---- حرس التيست: DIZIEL_TEST=1 إلزامي، والمسار المحسوب (أو مجلد التشغيل أو DATA_DIR) لازم فيه test ----
const asStr = (v, self) => {
  try { if (typeof v === 'function') v = v.call(self); } catch (e) { return ''; }
  return typeof v === 'string' ? v.trim() : '';
};
let dbPath = '', dbFrom = '';
for (const k of ['location', 'name', 'filename', 'file', 'dbPath']) {
  dbPath = asStr((D.db || {})[k], D.db); if (dbPath) { dbFrom = 'D.db.' + k + (typeof (D.db || {})[k] === 'function' ? '()' : ''); break; }
}
if (!dbPath) for (const k of ['path', 'DB_PATH', 'dbPath']) {
  dbPath = asStr(D[k], D); if (dbPath) { dbFrom = 'D.' + k + (typeof D[k] === 'function' ? '()' : ''); break; }
}
const dataDir = String(process.env.DATA_DIR || '').trim();
if (!dbPath) { dbPath = dataDir; dbFrom = dataDir ? 'DATA_DIR (مفيش مسار من db.js)' : '(مفيش)'; }
const envOk = process.env.DIZIEL_TEST === '1';
const hay = [dbPath, process.cwd(), dataDir].filter(Boolean).join(' | ');
const isTest = /test/i.test(hay);
console.log('فحص الحرس:');
console.log('  DIZIEL_TEST   = ' + (envOk ? '1 (مظبوط)' : '(مش متظبط)'));
console.log('  مسار القاعدة  = ' + (dbPath || '(مفيش)') + (dbFrom ? '   [من ' + dbFrom + ']' : ''));
console.log('  DATA_DIR      = ' + (dataDir || '(مش متظبط)'));
console.log('  مجلد التشغيل  = ' + process.cwd());
console.log('  السيرفر       = ' + os.hostname());
console.log('  فحص التيست    = ' + (isTest ? 'المسار فيه test' : 'مفيش test في أي مسار'));
if (!envOk) {
  console.error('وقفت: لازم DIZIEL_TEST=1. ممنوع مواقع وهمية على اللايف.');
  process.exit(1);
}
if (!isTest) {
  console.error('وقفت: المسار المحسوب (' + (dbPath || '(مفيش)') + ') ومجلد التشغيل وDATA_DIR مفيهمش test. ممنوع مواقع وهمية على اللايف.');
  process.exit(1);
}
if (!dbPath) console.error('تحذير: مسار القاعدة مش معروف — اتأكد إن DATA_DIR بيشاور على مجلد ops-data قبل التشغيل.');
console.log('  النتيجة       = مسموح (تيست)');
console.log('');

// كل عربية: نهاية المسار + اتجاه القدوم (درجات) + سرعة كم/س
const PLAN = [
  { op: 'TEST-MAP-OP-1', to: [28.1099, 30.7503], from: 315, speed: 64, label: 'من الشمال الغربي (الساحل) ناحية المنيا' },
  { op: 'TEST-MAP-OP-2', to: [26.1551, 32.7160], from: 95, speed: 58, label: 'من الشرق (البحر الأحمر) ناحية قنا' },
  { op: 'TEST-MAP-OP-3', to: [26.5597, 31.6948], from: 250, speed: 71, label: 'من الغرب (الواحات) ناحية سوهاج' },
];
const N = 12, SPAN_KM = 22, STEP_MIN = 0.6;   // آخر ١٢ نقطة على مسافة ~٢٢ كم خلال ~٧ دقايق
const R = 6371;
function destPoint(ll, brg, km) {
  const d = km / R, b = brg * Math.PI / 180, a1 = ll[0] * Math.PI / 180, o1 = ll[1] * Math.PI / 180;
  const a2 = Math.asin(Math.sin(a1) * Math.cos(d) + Math.cos(a1) * Math.sin(d) * Math.cos(b));
  const o2 = o1 + Math.atan2(Math.sin(b) * Math.sin(d) * Math.cos(a1), Math.cos(d) - Math.sin(a1) * Math.sin(a2));
  return [a2 * 180 / Math.PI, o2 * 180 / Math.PI];
}

const now = Date.now();
const ins = D.db.prepare('INSERT INTO track_points(operation,lat,lng,acc,speed,ts) VALUES(?,?,?,?,?,?)');
let done = 0;
for (const p of PLAN) {
  const op = D.getRow('operations', p.op);
  if (!op) { console.log('متخطّي ' + p.op + ': العملية مش موجودة. شغّل test-data-order.js الأول.'); continue; }
  const start = destPoint(p.to, p.from, SPAN_KM);
  const pts = [];
  for (let i = 0; i < N; i++) {
    const f = i / (N - 1);
    pts.push({ lat: +(start[0] + (p.to[0] - start[0]) * f).toFixed(6), lng: +(start[1] + (p.to[1] - start[1]) * f).toFixed(6), ts: Math.round(now - (N - 1 - i) * STEP_MIN * 60000) });
  }
  if (dry) { console.log('[dry] ' + p.op + ' | ' + p.label + ' | ' + pts.length + ' نقطة من ' + pts[0].lat + ',' + pts[0].lng + ' لـ ' + pts[N - 1].lat + ',' + pts[N - 1].lng); continue; }
  D.db.prepare('DELETE FROM track_points WHERE operation=?').run(p.op);
  for (const x of pts) ins.run(p.op, x.lat, x.lng, 15, p.speed, x.ts);
  done++;
  console.log('اتزرع: ' + p.op + ' | ' + p.label + ' | ' + N + ' نقطة | آخر نقطة ' + pts[N - 1].lat + ',' + pts[N - 1].lng);
}

// عربيات العرض التلاتة: operations مفيهاش عمود plate — اللوحة بتيجي من trucks.head_plate عن طريق op.truck
if (!dry && done) {
  const TRUCKS = [['TEST-TRK-1', 'أ ب ج 1122'], ['TEST-TRK-2', 'د هـ و 3344'], ['TEST-TRK-3', 'ع ص د 7714']];
  const insTruck = D.db.prepare('INSERT INTO trucks(code,head_plate,type,status,tons,supplier,notes,approval,source,created_at,updated_at,created_by,updated_by,is_test) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,1)');
  for (const [code, plate] of TRUCKS) {
    if (D.getRow('trucks', code)) { console.log('شاحنة موجودة: ' + code + ' — ' + plate); continue; }
    const t = D.now();
    insTruck.run(code, plate, 'تريلا ستارة', 'في عملية', 30, 'SP-001', 'تجريبي — خريطة الطلب TEST-MAP-RQ-1', 'معتمد', 'موظف', t, t, 'instinct-test', 'instinct-test');
    D.audit('instinct-test', 'create', 'trucks', code, { plate, via: 'seed-track-order' });
    console.log('شاحنة اتزرعت: ' + code + ' — ' + plate);
  }
  const op3 = D.getRow('operations', 'TEST-MAP-OP-3');
  if (op3 && (op3.driver !== 'DR-001' || op3.truck !== 'TEST-TRK-3')) {
    D.update('operations', 'TEST-MAP-OP-3', { truck: 'TEST-TRK-3', driver: 'DR-001', status: 'جاري التنفيذ' }, 'instinct-test');
    console.log('OP-3 اتظبط: عربية TEST-TRK-3 وسواق DR-001 عشان يبان على الخريطة.');
  } else {
    console.log('OP-3 مظبوط خلاص: TEST-TRK-3 + DR-001.');
  }
}

// مين مالك الطلب — عشان التصوير
console.log('');
const rq = D.getRow('offers', 'TEST-MAP-RQ-1');
if (rq) {
  let us = [];
  try { us = D.db.prepare("SELECT username, name FROM users WHERE role='portal' AND party=?").all(rq.client); } catch (e) { us = []; }
  console.log('TEST-MAP-RQ-1 مالكه الطرف: ' + (rq.client || '(فاضي)'));
  console.log('حسابات البوابة على الطرف ده: ' + (us.length ? us.map(u => u.username + (u.name ? ' (' + u.name + ')' : '')).join(' • ') : 'مفيش حساب بوابة مربوط بالطرف ده'));
  console.log('افتكر: كلمة السر مش بتتطبع هنا — خدها من الـvault.');
} else {
  console.log('TEST-MAP-RQ-1 مش موجود في القاعدة.');
}

console.log('');
console.log('المتوقع على الشاشة: ٣ عربيات على الخريطة من ٣ اتجاهات، كل واحدة بسهم اتجاه ومسار آخر ~٧ دقايق،');
console.log('وخط متقطّع من القاهرة لأسوان، وعلى كل كارت سطر «باقي … كم • حوالي … ساعة (خط مستقيم)».');
console.log('');
console.log('تنضيف:');
console.log("  DELETE FROM track_points WHERE operation LIKE 'TEST-MAP-%';");
console.log("  UPDATE operations SET truck=NULL, driver=NULL WHERE code='TEST-MAP-OP-3';");
console.log("  DELETE FROM trucks WHERE code LIKE 'TEST-TRK-%';");
