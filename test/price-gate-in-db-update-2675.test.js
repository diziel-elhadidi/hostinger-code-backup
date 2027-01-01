'use strict';
// ============================================================================
// 2675 GATE-INSIDE-DB-UPDATE — بوابة سعر العميل جوه db.update
//
//   المفتاح `price_gate_in_db_update`: 'off' | 'monitor' (الافتراضي) | 'enforce'.
//   monitor = يسجّل «كانت هتتقفل» + عدّاد، ومايمنعش. enforce = يمنع.
//
//   الهدف: أي كتابة مالية على `operations` / `supplier_quotes` قبل تأكيد سعر العميل
//   تاخد نفس الشكل — مش بس اللي بتعدّي من مسار القبول.
//
// التشغيل: node test/price-gate-in-db-update-2675.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
let pass = 0, fail = 0;
const ok = (l, c, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 240) : '')); } else { pass++; console.log('ok ' + l); } };

const DIR = path.join(os.homedir(), '.dz-g4-pg2675');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'X', assertBoot: () => { }, assert: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

const D = require('../db');
const M = require('../meta');

(async () => {
  const t = D.now();
  try { D.db.exec('ALTER TABLE offers ADD COLUMN price_confirmed_at TEXT'); } catch (e) { }
  D.db.prepare('INSERT INTO parties(code,name,type,status,client_class,created_at) VALUES(?,?,?,?,?,?)').run('PT-PG', 'عميل بوابة', 'عميل مباشر', 'نشط', 'شركة', t);
  const mk = (code, conf) => D.db.prepare('INSERT INTO offers(code,date,client,from_place,to_place,status,price,price_confirmed_at,created_at) VALUES(?,?,?,?,?,?,?,?,?)')
    .run(code, t.slice(0, 10), 'PT-PG', 'القاهرة', 'أسيوط', 'مرسل للعميل', 9000, conf, t);
  mk('OF-PG-NO', null);
  mk('OF-PG-OK', t);
  D.db.prepare('INSERT INTO operations(code,offer,status,start_date,approval,calc,created_at) VALUES(?,?,?,?,?,?,?)').run('OP-PG-NO', 'OF-PG-NO', 'جاري التنفيذ', t.slice(0, 10), 'معتمد', 'بالنقلة (مبلغ مقطوع)', t);
  D.db.prepare('INSERT INTO operations(code,offer,status,start_date,approval,calc,created_at) VALUES(?,?,?,?,?,?,?)').run('OP-PG-OK', 'OF-PG-OK', 'جاري التنفيذ', t.slice(0, 10), 'معتمد', 'بالنقلة (مبلغ مقطوع)', t);
  D.bump();

  console.log('== المفتاح الافتراضي: مراقبة ==');
  ok('الافتراضي monitor (مش enforce)', M.DEFAULT_SETTINGS.price_gate_in_db_update === 'monitor', M.DEFAULT_SETTINGS.price_gate_in_db_update);
  const st0 = D.priceGateStats();
  ok('عدّاد المراقبة موجود', !!(st0 && st0.mode === 'monitor'), JSON.stringify(st0));

  console.log('== كتابة على نقلة سعرها مش مؤكد ⇒ بتعدّي وبتتسجل ==');
  let threw = null;
  try { D.update('operations', 'OP-PG-NO', { c_rate: 7000 }, 'qa'); } catch (e) { threw = e; }
  ok('الكتابة عدّت (مراقبة مش منع)', threw === null, threw && threw.message);
  ok('القيمة اتكتبت فعلًا', Number(D.db.prepare('SELECT c_rate FROM operations WHERE code=?').get('OP-PG-NO').c_rate) === 7000, 'c_rate');
  const aud = D.db.prepare("SELECT COUNT(*) c FROM audit WHERE action='price_gate_would_block' AND code='OP-PG-NO'").get().c;
  ok('اتسجل «كانت هتتقفل» في التدقيق', Number(aud) >= 1, aud);
  const st1 = D.priceGateStats();
  ok('العدّاد زاد واحد', st1.would_block === st0.would_block + 1, JSON.stringify({ before: st0.would_block, after: st1.would_block }));
  ok('والجدول متسجل', st1.by_entity.operations >= 1, JSON.stringify(st1.by_entity));
  ok('والمسار (الملف:السطر) متسجل', Object.keys(st1.by_caller).length >= 1 && Object.keys(st1.by_caller)[0] !== 'unknown', JSON.stringify(st1.by_caller));

  console.log('== سعر مؤكد ⇒ مفيش تسجيل ==');
  const before = D.priceGateStats().would_block;
  D.update('operations', 'OP-PG-OK', { c_rate: 7000 }, 'qa');
  ok('الكتابة عدّت', Number(D.db.prepare('SELECT c_rate FROM operations WHERE code=?').get('OP-PG-OK').c_rate) === 7000, 'c_rate');
  ok('ومافيش سطر منع ليها', D.db.prepare("SELECT COUNT(*) c FROM audit WHERE action='price_gate_would_block' AND code='OP-PG-OK'").get().c === 0, 'audit');
  ok('والعدّاد ما زادش', D.priceGateStats().would_block === before, JSON.stringify({ before, after: D.priceGateStats().would_block }));

  console.log('== كتابة مش مالية ⇒ مفيش تقييم ==');
  const ev = D.priceGateStats().evaluated;
  D.update('operations', 'OP-PG-NO', { trip_hours: 5 }, 'qa');
  ok('حقل غير مالي مايتقيّمش', D.priceGateStats().evaluated === ev, JSON.stringify({ ev, now: D.priceGateStats().evaluated }));

  console.log('== المفتاح enforce: بيمنع (اتقيس على مفتاح مؤقت، الافتراضي ما اتغيّرش) ==');
  D.setSetting('price_gate_in_db_update', 'enforce');   // بنقلب الإعداد الحقيقي مؤقتًا (مش بنغيّر الافتراضي)
  let blocked = null;
  try { D.update('operations', 'OP-PG-NO', { s_rate: 4000 }, 'qa'); } catch (e) { blocked = e; }
  D.setSetting('price_gate_in_db_update', 'monitor');
  ok('enforce ⇒ الكتابة اترفضت', !!blocked && blocked.code === 'PRICE_GATE', blocked && blocked.code);
  ok('والرسالة بتقول السبب', !!blocked && /سعر الطلب/.test(String(blocked.message)), blocked && String(blocked.message).slice(0, 60));
  ok('والقيمة ما اتكتبتش', D.db.prepare('SELECT s_rate FROM operations WHERE code=?').get('OP-PG-NO').s_rate == null, 's_rate');
  ok('الافتراضي لسه monitor بعد التست', M.DEFAULT_SETTINGS.price_gate_in_db_update === 'monitor', M.DEFAULT_SETTINGS.price_gate_in_db_update);

  console.log('== المفتاح off: مفيش تقييم خالص ==');
  const ev2 = D.priceGateStats().evaluated;
  D.setSetting('price_gate_in_db_update', 'off');
  D.update('operations', 'OP-PG-NO', { c_rate: 7100 }, 'qa');
  D.setSetting('price_gate_in_db_update', 'monitor');
  ok('off ⇒ مفيش تقييم', D.priceGateStats().evaluated === ev2, JSON.stringify({ ev2, now: D.priceGateStats().evaluated }));

  console.log('\nالنتيجة: ' + pass + ' ✓ / ' + fail + ' ✗');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('FAILED: ' + (e && e.stack || e)); process.exit(1); });
