#!/usr/bin/env node
// seed-track-order.js — مواقع تجريبية لخريطة الطلب TEST-MAP-RQ-1. التيست بس.
//
// التشغيل من مجلد السيرفر اللي فيه db.js:
//   node seed-track-order.js --dry
//   DIZIEL_TEST=1 node seed-track-order.js
//
// بيمسح أي نقاط قديمة للعمليات التلاتة ويكتب مسار ١٢ نقطة لكل واحدة،
// كل عربية جاية من اتجاه مختلف، وآخر نقطة عمرها أقل من دقيقة (يعني live).
'use strict';
const D = require('./db');
const dry = process.argv.includes('--dry');
const dbName = (() => { try { return String(D.db.name || ''); } catch (e) { return ''; } })();
if (!/test/i.test(dbName) && process.env.DIZIEL_TEST !== '1') {
  console.error('وقفت: قاعدة البيانات (' + (dbName || 'اسمها مش معروف') + ') مش باينة تيست. ممنوع مواقع وهمية على اللايف. لو متأكد: DIZIEL_TEST=1 node seed-track-order.js');
  process.exit(1);
}
console.log('قاعدة البيانات: ' + (dbName || '(مش معروف)'));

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
const ins = D.db.prepare('INSERT INTO track_points(operation,lat,lng,acc,speed,ts,unverified) VALUES(?,?,?,?,?,?,0)');
let done = 0;
for (const p of PLAN) {
  const op = D.getRow('operations', p.op);
  if (!op) { console.log('متخطّي ' + p.op + ': العملية مش موجودة. شغّل test-data-order.js الأول.'); continue; }
  // المسار: نقطة البداية بعيدة ~٢٢ كم في اتجاه القدوم، والحركة ناحية الهدف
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

// عربية تالتة عشان الخريطة توريّ تلات اتجاهات (كانت «من غير عربية» في بيانات العرض الأول)
if (!dry && done) {
  const op3 = D.getRow('operations', 'TEST-MAP-OP-3');
  if (op3 && !op3.plate) {
    D.update('operations', 'TEST-MAP-OP-3', { plate: 'ع ص د 7714', truck: 'TR-TEST-3', driver_name: 'رامي فؤاد', status: 'جاري التنفيذ' }, 'instinct-test');
    console.log('OP-3 اتظبط: لوحة وسواق عشان يبان على الخريطة (كان «من غير عربية»).');
  }
}

console.log('');
console.log('المتوقع على الشاشة: ٣ عربيات على الخريطة من ٣ اتجاهات، كل واحدة بسهم اتجاه ومسار آخر ~٧ دقايق،');
console.log('وخط متقطّع من القاهرة لأسوان، وعلى كل كارت سطر «باقي … كم • حوالي … ساعة (خط مستقيم)».');
console.log('');
console.log('تنضيف:');
console.log("  DELETE FROM track_points WHERE operation LIKE 'TEST-MAP-%';");
console.log("  UPDATE operations SET plate=NULL, truck=NULL, driver_name=NULL WHERE code='TEST-MAP-OP-3';");
