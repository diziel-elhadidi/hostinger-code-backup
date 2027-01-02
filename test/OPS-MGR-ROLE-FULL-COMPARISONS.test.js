'use strict';
// ============================================================================
// OPS-MGR-ROLE-FULL-COMPARISONS — مدير التشغيل بيعدّي من البوابات فعلًا
// ----------------------------------------------------------------------------
// العيب: `roles.normalizeRole` (و`scope.norm`) بيحوّلوا ops_mgr لـoperations + lead.
//   فأي قايمة فيها 'ops_mgr' وبتتقارن بـ`u.role` عمرها ما هتطابق — الشاشة تفتح للورق
//   والصلاحية مش شغالة. `u.role_full` هو اللي فيه 'ops_mgr'.
// الإصلاح: `roles.roleIn(u, list)` بتقارن الدور المطبَّع **والدور المسجَّل**، و`roles.isOpsMgr(u)`.
// التيست: (أ) الهيلبر نفسه · (ب) بوابات حقيقية على راوترات المنتج بحساب role='ops_mgr'.
// الضابط السالب: نفس الحساب على التعبير القديم (u.role) بيفشل — مثبت تحت في كل فحص.
//
// node test/OPS-MGR-ROLE-FULL-COMPARISONS.test.js
// ============================================================================
const H = require('./_evharness').boot('opsmgr');
const D = H.D;
const now = D.now();
for (const [t, c, ty] of [['users', 'it_officer', 'TEXT'], ['tasks', 'verified_at', 'TEXT'], ['tasks', 'verified_by', 'TEXT']]) {
  try { D.db.exec('ALTER TABLE ' + t + ' ADD COLUMN ' + c + ' ' + ty); } catch (e) { /* موجود */ }
}
const R = require('./../roles');
const OA = require('./../opsarchive');
const PARTS = require('./../parts');

let PASS = 0; const FAILS = [];
const ok = (cond, label, x) => {
  if (cond) { PASS++; console.log('✓ ' + label); }
  else { FAILS.push(label + ' :: ' + JSON.stringify(x === undefined ? null : x)); console.log('✗ ' + label + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); }
};

// حساب مدير تشغيل حقيقي: users.role = 'ops_mgr'، وبعد التطبيع role='operations' + lead=true + role_full='ops_mgr'
const MGR_UID = H.user('opsmgr_test', 'ops_mgr', {});
const MGR = H.sess(MGR_UID);
const MGR_ROW = D.db.prepare('SELECT * FROM users WHERE id=?').get(MGR_UID);
const VIEW = R.view(Object.assign({}, MGR_ROW));
const LIST3 = ['admin', 'executive', 'ops_mgr'];

(async () => {
  console.log('\n=== ٠) شكل الحساب بعد التطبيع (ده سبب العيب كله) ===');
  ok(VIEW.role === 'operations', 'الدور المطبَّع = operations (مش ops_mgr)', VIEW.role);
  ok(VIEW.role_full === 'ops_mgr', 'الدور المسجَّل role_full = ops_mgr', VIEW.role_full);
  ok(VIEW.lead === true, 'lead = true (مدير قسم)', VIEW.lead);

  console.log('\n=== ١) الضابط السالب: التعبير القديم بيفشل على نفس الحساب ===');
  ok(String(VIEW.role) !== 'ops_mgr', 'القديم: u.role === \'ops_mgr\' ⇒ false (ده العيب)', VIEW.role);
  ok(LIST3.indexOf(String(VIEW.role || '')) < 0, 'القديم: [admin,executive,ops_mgr].indexOf(u.role) ⇒ -1', VIEW.role);

  console.log('\n=== ٢) الهيلبر الجديد ===');
  ok(R.isOpsMgr(VIEW) === true, 'isOpsMgr(u) ⇒ true', R.isOpsMgr(VIEW));
  ok(R.roleIn(VIEW, LIST3) === true, 'roleIn(u, [admin,executive,ops_mgr]) ⇒ true', R.roleIn(VIEW, LIST3));
  ok(R.roleIn(VIEW, ['admin', 'executive']) === false, 'roleIn(u, [admin,executive]) ⇒ false (مش كل حاجة)', R.roleIn(VIEW, ['admin', 'executive']));
  ok(R.isOpsMgr({ role: 'operations' }) === false, 'موظف أوبريشن عادي ⇒ isOpsMgr = false', R.isOpsMgr({ role: 'operations' }));

  console.log('\n=== ٣) بوابات حقيقية (دوال مصدَّرة من المنتج) ===');
  ok(OA.canView(VIEW) === true, 'opsarchive.canView(u) ⇒ true', OA.canView(VIEW));
  ok(OA.canView({ role: 'sales' }) === false, 'opsarchive.canView(سيلز) ⇒ false', OA.canView({ role: 'sales' }));
  ok(PARTS.canRead(VIEW) === true, 'parts.canRead(u) ⇒ true', PARTS.canRead(VIEW));

  console.log('\n=== ٤) راوترات المنتج بحساب ops_mgr (HTTP حقيقي) ===');
  const K = await H.call('GET', '/api/kpis', { cookie: MGR });
  ok(K.status === 200, 'GET /api/kpis ⇒ ٢٠٠ (كان ٤٠٣ «لوحة المؤشرات للإدارة والماليات»)', K.status + ' ' + String(K.body).slice(0, 120));
  const A = await H.call('GET', '/api/opsarchive?month=' + now.slice(0, 7), { cookie: MGR });
  ok(A.status !== 403, 'GET /api/opsarchive ⇒ مش ٤٠٣', A.status + ' ' + String(A.body).slice(0, 120));
  const P = await H.call('GET', '/api/parts', { cookie: MGR });
  ok(P.status !== 403, 'GET /api/parts ⇒ مش ٤٠٣', P.status + ' ' + String(P.body).slice(0, 120));
  const DP = await H.call('POST', '/api/dept-plan', { cookie: MGR, body: { dept: 'operations', period: now.slice(0, 7), note: 'خطة اختبار' } });
  ok(DP.status !== 403, 'POST /api/dept-plan ⇒ مش ٤٠٣ (كان «وضع خطة القسم لمدير القسم»)', DP.status + ' ' + String(DP.body).slice(0, 120));
  const AI = await H.call('GET', '/api/aihq', { cookie: MGR });
  ok(AI.status !== 403, 'GET /api/aihq ⇒ مش ٤٠٣ (كان «هذه الشاشة للمالك والإدارة فقط»)', AI.status + ' ' + String(AI.body).slice(0, 120));

  console.log('\n=== ٥) الضابط الموجب للدور: موظف أوبريشن عادي ماياخدش صلاحية مدير ===');
  const EMP_UID = H.user('ops_plain_test', 'operations', {});
  const EMP = H.sess(EMP_UID);
  const EMP_VIEW = R.view(Object.assign({}, D.db.prepare('SELECT * FROM users WHERE id=?').get(EMP_UID)));
  ok(R.isOpsMgr(EMP_VIEW) === false, 'موظف أوبريشن: isOpsMgr = false', R.isOpsMgr(EMP_VIEW));
  ok(OA.canView(EMP_VIEW) === false, 'opsarchive.canView(موظف أوبريشن) = false (القايمة مش فيها operations — مفيش توسيع بالغلط)', OA.canView(EMP_VIEW));

  console.log('\nالنتيجة: نجح ' + PASS + ' · فشل ' + FAILS.length);
  if (FAILS.length) { console.log(FAILS.join('\n')); process.exitCode = 1; }
  H.done({ pass: PASS, fail: FAILS.length });
})();
