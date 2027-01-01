'use strict';
// test/MOVE-GATE-READS-STALE-APPROVALS.test.js
// البند: بوابة «تحرك للتحميل» (مرحلة ٥) لازم تقرا الموافقات الحالية (موافقة العميل على العربية + موافقة المالك + قبول السواق)،
// مش موافقة قديمة/ناقصة. بينادي movegate.readiness الحقيقية (دالة نقية) وبيفرّق بين الحالات.
const MG = require('../movegate');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('PASS MOVE-GATE-READS-STALE-APPROVALS · ' + l); } else { fail++; console.log('FAIL MOVE-GATE-READS-STALE-APPROVALS · ' + l + (x !== undefined ? ' :: ' + JSON.stringify(x).slice(0, 220) : '')); } };
const base = { stage_no: 4, has_truck: true, has_driver: true, client_ok: 'موافق', accept_state: 'accepted', deposit: { mode: 'off' }, permits: [] };
const keys = (r) => (r.blockers || []).map((b) => b.key);

const good = MG.readiness(base);
ok(good.can_move === true, 'كل الموافقات موجودة ⇒ التحرك مسموح', good.blockers);

const pendingOwner = MG.readiness(Object.assign({}, base, { accept_state: 'pending_owner' }));
ok(pendingOwner.can_move === false && keys(pendingOwner).includes('accept'), 'موافقة المالك لسه معلّقة ⇒ ممنوع (مش موافقة قديمة)', pendingOwner.blockers);

const pendingDriver = MG.readiness(Object.assign({}, base, { accept_state: 'pending_driver' }));
ok(pendingDriver.can_move === false && keys(pendingDriver).includes('accept'), 'قبول السواق لسه معلّق ⇒ ممنوع', pendingDriver.blockers);

const noClient = MG.readiness(Object.assign({}, base, { client_ok: 'بانتظار' }));
ok(noClient.can_move === false && keys(noClient).includes('client'), 'العميل لسه ماوافقش على العربية ⇒ ممنوع', noClient.blockers);

const staleAccept = MG.readiness(Object.assign({}, base, { accept_state: '' }));
ok(staleAccept.can_move === false && keys(staleAccept).includes('accept'), 'مفيش حالة قبول مسجلة ⇒ ممنوع (مفيش افتراض قديم)', staleAccept.blockers);

const depositBlocked = MG.readiness(Object.assign({}, base, { deposit: { mode: 'block', ok: false, required: 1000, collected: 200, missing: 800, cur: 'EGP' } }));
ok(depositBlocked.can_move === false && keys(depositBlocked).includes('deposit'), 'العربون ناقص في وضع block ⇒ ممنوع', depositBlocked.blockers);
ok(depositBlocked.blockers.find((b) => b.key === 'deposit').missing === 800, 'الشرط بيوري المبلغ الناقص (٨٠٠)', depositBlocked.blockers);

const depositWarn = MG.readiness(Object.assign({}, base, { deposit: { mode: 'warn', required: 1000, collected: 200, missing: 800, cur: 'EGP' } }));
ok(depositWarn.can_move === true, 'وضع warn بيسجل بس — مبيوقفش التحرك', depositWarn.blockers);

const failClosed = MG.readiness(Object.assign({}, base, { deposit: { mode: 'block', error: 'فحص العربون وقع' } }));
ok(failClosed.can_move === false, 'فحص العربون لو وقع ⇒ مقفول (fail-closed)', failClosed.blockers);


// ===== الجزء الثاني: البوابة على بيانات حقيقية — moveReadyOf بتقرا الموافقات من صف النقلة =====
// ٣٠ ديسمبر ٢٠٢٦ الإصلاح موجود في stages.js:164–168 (دفاع: أي صف ناقص أعمدة الموافقات بيتقرا تاني من القاعدة).
// الفحص ده بيثبت الفرق: صف ناقص الأعمدة ⇒ stateOf «مستنية قبول السواق»، والصف الكامل ⇒ accepted، والبوابة بتشوف المسجل.
const H = require('./_ujops');
const { D } = H.boot('movegate-ready');
const seed = H.seed(D);
try { D.update('trucks', seed.truck, { owner1: 'OWN-1' }, 'test'); } catch (e) { console.log('truck update: ' + e.message); }
try { D.update('operations', seed.op, { owner_ok: 'نعم', driver_ok: 'نعم', price_mode: 'wait', client_ok: 'موافق' }, 'test'); } catch (e) { console.log('op update: ' + e.message); }
try { D.bump && D.bump(); } catch (e) { }
const ST = require('../stages');
const OA = require('../opsaccept');
const fullRow = D.db.prepare('SELECT * FROM operations WHERE code=?').get(seed.op);
const narrowRow = D.db.prepare('SELECT code,truck,driver,client_ok,status,created_at FROM operations WHERE code=?').get(seed.op);
ok(OA.isThirdParty(seed.truck) === true, 'العربية طرف تالت (مالك مسجل) — الشرط اللي البوابة بتفرّق بيه', OA.isThirdParty(seed.truck));
ok(OA.stateOf(fullRow) === 'accepted', 'الصف الكامل: الموافقتان «نعم» ⇒ accepted', OA.stateOf(fullRow));
ok(OA.stateOf(narrowRow) === 'pending_driver', 'الصف الناقص (من غير owner_ok/driver_ok) ⇒ pending_driver — ده العيب اللي الإصلاح بيمنعه', OA.stateOf(narrowRow));
const ready = ST.moveReadyOf(seed.op);
const accCond = ready && (ready.conditions || []).find((c) => c.key === 'accept');
ok(accCond && accCond.ok === true, 'moveReadyOf بيقرا الأعمدة صح ⇒ شرط القبول مفتوح رغم إن الصف الجاي ناقص', accCond);

console.log('\n' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
