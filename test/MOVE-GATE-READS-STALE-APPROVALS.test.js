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

console.log('\n' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
