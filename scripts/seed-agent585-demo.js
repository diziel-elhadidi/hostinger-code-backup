'use strict';
// scripts/seed-agent585-demo.js — نقلة تجريبية بنقاط تتبع لاثبات وكيل الحركة (بند 585).
// بتعمل: عرض TEST-AGENT-585-OF + نقلة TEST-AGENT-585 + 15 نقطة (مسار + وقفة 85 دقيقة + انحراف).
// التشغيل: DATA_DIR=<ops-data> node scripts/seed-agent585-demo.js
// النقلة متسابة is_test=0 عن قصد: وكيل الحركة بيرصد النقلات الحقيقية بس، واسمها TEST-AGENT-585 عشان تتعرف وتتشال.
process.env.DATA_DIR = process.env.DATA_DIR || (process.env.HOME + '/domains/test.diziel.app/ops-data');
const D = require('../db');
const K = require('../compute');
const OA = require('../opsagents');
const TODAY = K.todayISO();
const YEST = new Date(Date.parse(TODAY + 'T00:00:00Z') - 86400000).toISOString().slice(0, 10);
const OF = 'TEST-AGENT-585-OF', OP = 'TEST-AGENT-585';
const cols = (t) => new Set(D.db.prepare('PRAGMA table_info("' + t + '")').all().map((r) => r.name));
function put(t, obj) {
  const c = cols(t); const keys = Object.keys(obj).filter((k) => c.has(k));
  D.db.prepare('INSERT INTO "' + t + '"(' + keys.map((k) => '"' + k + '"').join(',') + ') VALUES(' + keys.map(() => '?').join(',') + ')').run(...keys.map((k) => obj[k]));
}
try { D.db.prepare('DELETE FROM track_points WHERE operation=?').run(OP); } catch (e) {}
try { D.db.prepare('DELETE FROM operations WHERE code=?').run(OP); } catch (e) {}
try { D.db.prepare('DELETE FROM offers WHERE code=?').run(OF); } catch (e) {}
try { D.db.prepare('DELETE FROM agent_suggestions WHERE ref_code=?').run(OP); } catch (e) {}
const now = new Date().toISOString();
put('offers', { code: OF, date: TODAY, created_at: now, from_place: 'القاهرة', to_place: 'الإسكندرية', from_lat: 30.04, from_lng: 31.24, to_lat: 31.2, to_lng: 29.92, tons: 20, status: 'تم الاتفاق', is_test: 0 });
put('operations', { code: OP, offer: OF, status: 'جاري التنفيذ', start_date: TODAY, delivery_date: YEST, tons: 20, is_test: 0, created_at: now });
const t0 = Date.now() - 9 * 3600000; const P = [];
const push = (lat, lng, speed, mins) => P.push({ lat, lng, speed, ts: t0 + mins * 60000 });
for (let i = 0; i <= 6; i++) push(30.04 + i * 0.03, 31.24 - i * 0.045, 60, i * 10);
for (let i = 0; i <= 5; i++) push(30.22, 30.97, 0, 70 + i * 17);
push(30.55, 30.60, 55, 175); push(30.62, 30.05, 60, 200);
const ins = D.db.prepare('INSERT INTO track_points(operation,lat,lng,acc,speed,ts,unverified) VALUES(?,?,?,?,?,?,0)');
for (const p of P) ins.run(OP, p.lat, p.lng, 10, p.speed, p.ts);
const r = OA.runAgent('movement');
console.log('SEEDED', OP, 'points', P.length, 'run', JSON.stringify(r));
