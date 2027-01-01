'use strict';
// ============================================================================
// CONFLICT-GUARD-WIRED — تعارض المصالح لازم يسيب أثر على مسار الاعتماد
//
// الخلفية (١ يناير ٢٠٢٧): `conflicts.assertNoConflict` كانت معرّفة ومصدّرة و**صفر نداء**،
// و`hasConflict` مستخدمة جوّاها بس. الموديول متوصّل في server.js:3125 (الإفصاح والتقرير
// شغالين)، لكن **المنع** مش بيتنادى في أي مسار اعتماد.
//
// الوضع الحالي **تسجيل مش منع**: الاعتماد بيكمل، وبيتكتب في التدقيق
// `conflict_would_block` باسم الشخص والطرف والمسار. المنع قرار محمد بعد الأرقام.
// ============================================================================
const H = require('./_evharness').boot('conflictguard');

(async () => {
  const D = H.D;
  const C = require('../conflicts');
  const PA = require('../priceapprove');
  const admin = H.user('qa.confadm', 'admin');
  const u = { id: admin, username: 'qa.confadm', name: 'QA Conf', role: 'admin' };

  // طرف + عرض بسعر
  D.db.prepare('INSERT INTO parties(code,name,type,status,created_at) VALUES(?,?,?,?,?)').run('CL-CF', 'عميل تعارض', 'عميل مباشر', 'نشط', D.now());
  H.ins('offers', { code: 'OF-CF-1', client: 'CL-CF', status: 'مقبول', price: 10000, unit_price: 10000, created_at: D.now() });

  const auditOf = () => D.db.prepare("SELECT * FROM audit WHERE action='conflict_would_block'").all();

  // (١) من غير إفصاح: مفيش أثر — ومهم إن الفحص ده مش بيكتب حاجة
  PA.approve('OF-CF-1', u, 'اعتماد عادي');
  H.ok('CONFLICT-GUARD-WIRED · من غير تعارض: مفيش سطر conflict_would_block', auditOf().length === 0, JSON.stringify(auditOf()));

  // (٢) إفصاح تعارض ساري على نفس الطرف ⇒ الاعتماد بيكمل **وبيسيب أثر**
  C.ensure();
  C.declare({ user: 'qa.confadm', party_code: 'CL-CF', kind: require('../conflicts').KINDS[0], description: 'حصة ملكية في الشركة العميلة' }, u);
  H.ok('CONFLICT-GUARD-WIRED · الإفصاح اتسجل', C.hasConflict('qa.confadm', 'CL-CF') === true);

  const before = auditOf().length;
  const out = PA.approve('OF-CF-1', u, 'اعتماد مع تعارض');
  const after = auditOf();
  H.ok('CONFLICT-GUARD-WIRED · الاعتماد كمّل (وضع تسجيل مش منع)', !!out && typeof out === 'object', JSON.stringify(out).slice(0, 120));
  H.ok('CONFLICT-GUARD-WIRED · اتكتب سطر conflict_would_block', after.length === before + 1, before + '→' + after.length);
  const row = after[after.length - 1] || {};
  H.ok('CONFLICT-GUARD-WIRED · السطر فيه اسم الشخص والطرف', String(row.user || '').indexOf('qa.confadm') >= 0 && String(row.code || '') === 'CL-CF', JSON.stringify(row));

  // (٣) الحارس نفسه (`assertNoConflict`) لسه بيرمي — يعني المنع جاهز بسطر واحد
  let threw = null;
  try { C.assertNoConflict(u, 'CL-CF'); } catch (e) { threw = e; }
  H.ok('CONFLICT-GUARD-WIRED · assertNoConflict بيرمي ٤٠٣ (المنع جاهز)', !!threw && threw.status === 403, threw ? threw.status : 'مفيش رمي');

  // (٤) مسار اعتماد التسجيلات: التحقق على الطرف الجديد **بعد** convert
  const src = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'onboard.js'), 'utf8');
  H.ok('CONFLICT-GUARD-WIRED · onboard.approve بينادي noteIfConflict على ref بعد convert',
    /noteIfConflict\(u, ref, 'onboard\.approve'\)/.test(src), 'مفيش نداء في onboard.js');

  H.done();
})().catch((e) => { console.log('FAIL ' + ((e && e.stack) || e)); process.exit(1); });
