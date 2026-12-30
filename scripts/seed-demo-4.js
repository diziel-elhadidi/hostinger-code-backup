'use strict';
// TEST-FILTER-ALL: سكربت زرع — بيقرا ويكتب بيانات تجريبية بطبيعته
// ============================================================================
// scripts/seed-demo-4.js — بذر بيانات «تجريبي» للبنود 153 · 235 · 240 · 303
//
// القاعدة (محمد): مفيش حذف ومفيش تعديل على صفوف موجودة — بنضيف صفوف جديدة كلها
// موسومة is_test=1 (النظام بيعرضها بوسم «تجريبي»).
//
// التشغيل على قاعدة التيست:
//   DATA_DIR=/home/u203575446/domains/test.diziel.app node scripts/seed-demo-4.js --check
//   DATA_DIR=/home/u203575446/domains/test.diziel.app node scripts/seed-demo-4.js
//
// --check بيقرا بس ويقول إيه المتاح (أماكن/مسافات/عميل) من غير أي كتابة.
// ============================================================================
const D = require('../db');

const CHECK = process.argv.includes('--check');
const log = (...a) => console.log(...a);
const one = (sql, ...a) => { try { return D.db.prepare(sql).get(...a) || null; } catch (e) { return null; } };
const all = (sql, ...a) => { try { return D.db.prepare(sql).all(...a) || []; } catch (e) { return []; } };
const today = () => new Date().toISOString().slice(0, 10);

// ---------- 0) المتاح في القاعدة ----------
const client = one("SELECT code, name FROM parties WHERE type IN ('عميل مباشر','عميل باطن') ORDER BY id DESC LIMIT 1");
const dist = one('SELECT a_code, b_code, km FROM place_distances WHERE COALESCE(km,0) > 0 ORDER BY km DESC LIMIT 1');
const truck = one('SELECT code, head_plate FROM trucks ORDER BY id DESC LIMIT 1');
const driver = one('SELECT code, name FROM drivers ORDER BY id DESC LIMIT 1');

log('— المتاح في القاعدة —');
log('عميل:', client ? client.code + ' · ' + client.name : 'مفيش عميل — لازم عميل واحد على الأقل للعرض/النقلة');
log('مسافة جاهزة:', dist ? dist.a_code + ' → ' + dist.b_code + ' · ' + dist.km + ' كم' : 'مفيش مسافة محسوبة (السعر الاسترشادي هيطلع null)');
log('عربية:', truck ? truck.code + (truck.plate ? ' · ' + truck.plate : '') : 'مفيش');
log('سواق:', driver ? driver.code + ' · ' + driver.name : 'مفيش');

if (CHECK) { log('\n--check: مفيش أي كتابة. شيل --check عشان تتكتب الصفوف.'); process.exit(0); }
if (!client) { console.error('\n✗ لازم عميل موجود الأول (شاشة العملاء) — مفيش كتابة.'); process.exit(2); }

const made = { offer: null, op: null, incidents: [], stage: null };

// ---------- 303 · UJ-RT-3: نقلة بسعر متفق تحت المرجعي ----------
// /api/price-gap بيقرا operations.agreed_price > 0 ويحسب الاسترشادي من offers.from_place/to_place.
// فبنعمل عرض + نقلة تجريبية بسعر متفق أقل من الاسترشادي، مع سبب مكتوب.
let est = null;
try {
  const PR = require('../pricelayer'); const cfg = PR.get();
  if (dist) { const q = PR.quote(cfg, { from: dist.a_code, to: dist.b_code, tons: 20 }, (m) => { throw new Error(m); }); est = q && q.price ? q.price : null; } else { est = null; }
} catch (e) { est = null; }
const agreed = est ? Math.round(est * 0.9) : 20000;
const offerCode = D.insert('offers', {
  date: today(), client: client.code, client_name: client.name, channel: 'موظف',
  from_place: dist ? dist.a_code : 'القاهرة', to_place: dist ? dist.b_code : 'أسيوط',
  cargo: 'بضاعة تجريبية', tons: 20, trucks_needed: 1, calc: 'بالوزن', unit: 'طن', weigh_tol: 0.003,
  unit_price: agreed, status: 'منفذ'
}, 'بذر تجريبي 303');
made.offer = offerCode;

made.op = D.insert('operations', {
  offer: offerCode, client: client.code, client_name: client.name,
  from_place: dist ? dist.a_code : 'القاهرة', to_place: dist ? dist.b_code : 'أسيوط',
  truck: truck ? truck.code : null, driver: driver ? driver.code : null,
  start_date: today(), status: 'منفذة', tons: 20,
  agreed_price: agreed, agreed_reason: 'منافسة', agreed_note: 'صف تجريبي — فرق السعر عن المرجعي (بند UJ-RT-3)',
  stage_events_on: 1
}, 'بذر تجريبي 303');
made.stage = made.op;

// ---------- 235 · UJ-DISP-11-2 + 240 · UJ-DISP-11-9: بلاغ حادث وبلاغ تأخير ----------
const inc = (o) => D.insert('incidents', o, 'بذر تجريبي 235/240');
made.incidents.push(inc({
  date: today(), type: 'حادث', severity: 'متوسط', status: 'مفتوح',
  title: 'حادث مروري — صف تجريبي (بند UJ-DISP-11-2)',
  operation: made.op, client: client.code, client_name: client.name,
  details: 'صف تجريبي: العربية اتخبطت في الطريق من غير إصابات. اتفتح البلاغ للتأكد من ظهور النوع والخطوات على شاشة النزاعات والحوادث.',
  claim: 5000
}));
made.incidents.push(inc({
  date: today(), type: 'تأخير', severity: 'بسيط', status: 'مفتوح',
  title: 'تأخير — صف تجريبي (بند UJ-DISP-11-9)',
  operation: made.op, client: client.code, client_name: client.name,
  details: 'صف تجريبي: تأخير ٣ ساعات عن ميعاد التسليم بسبب زحمة على الطريق. اتفتح البلاغ للتأكد من ظهور النوع على نفس الشاشة.'
}));

// ---------- 153 · UJ-DRIVER-09: نقلة بمراحل مفعّلة وصور إلزامية ----------
// الصفوف نفسها: النقلة اللي فوق stage_events_on=1. الصور بتترفع من تطبيق السواق (kind=photo)
// والتطبيق بيقفل المرحلة بـ 409 PHOTOS_REQUIRED لو الصور ناقصة — السكربت ما بيدسّش صور وهمية.
try { const DSE = require('../driver-stage-events'); DSE.ensureSchema(D.db); } catch (e) { /* الجدول بيتعمل عند أول استخدام */ }

log('\n— اللي اتكتب —');
log('303 · عرض:', made.offer, '· نقلة:', made.op, '· السعر المتفق:', agreed, '· المرجعي المحسوب:', est === null ? 'null (اختار مكانين ليهم مسافة)' : est);
log('235/240 · بلاغات:', made.incidents.join(' · '));
log('153 · النقلة', made.op, 'مراحلها مفعّلة (stage_events_on=1) — الصور بتترفع من تطبيق السواق');
log('\nتحقق سريع:');
// TEST-FILTER: الفلتر مكتوب صريح is_test=0 جوه الاستعلام — مفيش قايمة ولا عدّاد بدون فلتر
const gp = all("SELECT code, agreed_price FROM operations WHERE COALESCE(agreed_price,0) > 0 AND COALESCE(is_test,0)=1 ORDER BY id DESC LIMIT 3");
log('  نقلات تجريبية بسعر متفق:', gp.map((x) => x.code + '=' + x.agreed_price).join(' · ') || 'مفيش');
const ic = all("SELECT code, type, status FROM incidents WHERE COALESCE(is_test,0)=1 ORDER BY id DESC LIMIT 5");
log('  بلاغات تجريبية:', ic.map((x) => x.code + '/' + x.type).join(' · ') || 'مفيش');
log('\nلو السعر المرجعي طلع null: شوف --check، واختار مكانين ليهم مسافة في place_distances (شاشة الأماكن) وأعد التشغيل.');
