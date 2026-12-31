'use strict';
// CREATE-GUARD-ONBOARD — البوابة على مسار تحويل طلب انضمام عميل لطلبات فعلية (onboard.convert).
// العميل الجديد مالوش سجل ولا سعر، فالبوابة مش هتمنع سلوكيًا (وده مقصود: صفر ائتمان = مفيش بوابة،
// وبلا سعر = بوابة الحد بتتخطى بتدقيق). اللي بنثبته هنا هو **التوصيل**: البوابة بتتنادى فعلًا،
// بالطرف الصح، قبل كتابة أي صف offers — بالـspy على الموديول.
// على الأب: البوابة مش بتتنادى خالص (صفر نداء) — الفحص بيفشل.
//   node test/createguard-onboard.named.test.cjs
const N = require('./_named')('CREATE-GUARD-ONBOARD');
const H = require('./_evharness').boot('cgonb');
const path = require.resolve('../createguard');
const real = require('../createguard');
const calls = [];
require.cache[path].exports = Object.assign({}, real, { guard: (party, u, input, opts) => { calls.push({ party: String(party || ''), where: opts && opts.where }); return real.guard(party, u, input, opts); } });
const ON = require('../onboard');
const run = (fn) => { try { return { err: null, val: fn() }; } catch (e) { return { err: e, val: null }; } };
const bad = (m) => { const e = new Error(m); e.status = 400; return e; };
(async () => {
  const uid = H.user('cg_onb_client', 'portal', { phone: '01000000981' });
  H.ins('signups', { user_id: uid, kind: 'client', name: 'متقدّم عميل', phone: '01000000981', status: 'قيد المراجعة', client_class: 'فرد', national_id: '29001011234510', created_at: '2026-01-01T00:00:00Z' });
  const sid = (H.db.prepare("SELECT id FROM signups WHERE phone='01000000981' ORDER BY id DESC LIMIT 1").get() || {}).id;
  H.ins('signup_requests', { signup_id: sid, from_place: 'القاهرة', to_place: 'أسيوط', cargo: 'حديد', tons: 20, trucks_needed: 1, created_at: '2026-01-01T00:00:00Z' });
  H.D.bump && H.D.bump();
  const s = H.db.prepare('SELECT * FROM signups WHERE id=?').get(sid);
  const admin = { username: 'cg_onb_admin', name: 'cg_onb_admin', role: 'admin' };
  const r = run(() => ON.convert(s, { type: 'عميل مباشر' }, admin, bad));
  N.ok(!r.err, 'الانضمام: التحويل عدّى', r.err ? String(r.err.message).slice(0, 160) : '');
  N.ok(calls.some(c => c.where === 'onboard.signup_offers' && /^[A-Z]{2}-/.test(c.party)), 'الانضمام: البوابة اتنادت بالطرف الجديد قبل كتابة الطلبات', JSON.stringify(calls).slice(0, 200));
  N.done();
})();
