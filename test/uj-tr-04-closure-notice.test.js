'use strict';
// ============================================================================
// UJ-TR-04 — إشعار الإغلاق (قسم: إنهاء الخدمة وحذف البيانات · الدور: عميل)
//
//   - طلب إغلاق/حذف الحساب ⇒ إشعار **للعميل نفسه** (كان المدراء بس اللي بيتبلّغوا).
//   - الإشعار بيقول: التاريخ المتوقع، اللي بيتحذف، اللي القانون بيلزمنا نحتفظ بيه (١٢ شهر)، وإزاي يتراجع.
//   - كل إشعار متسجل في closure_notices + اتبعت في الإشعارات + متدقّق.
//   - العميل يقرا إشعاراته هو بس من /api/portal/closure-notice.
//   - إلغاء الطلب بيعلّم الإشعار «ملغي».
//   - التنفيذ بيبعت إشعار نهائي.
//
// التشغيل: node test/uj-tr-04-closure-notice.test.js
// ============================================================================
const H = require('./_wallet');
H.setup('closure');
const D = require('../db');
const PO = require('../portal');
const AD = require('../accountdel');
const CN = require('../closurenotice');
const { ok, done, caller, people } = H;

(async () => {
  const U = people(D, [['a', 'PT-CL-A', 'portal', 'cl-a'], ['b', 'PT-CL-B', 'portal', 'cl-b']]);
  const call = caller(PO);
  CN.ensure();

  // مسار العميل الحقيقي: POST /api/portal/account/delete (نفس اللي تطبيق العميل بيناديه)
  const selfReq = (u, body) => call(['portal', 'account', 'delete'], 'POST', u, body);

  console.log('== ١) طلب الحذف بيبعت إشعار للعميل ==');
  const r = await selfReq(U.a, { confirm: 'حذف' });
  ok('الطلب اتسجل ٢٠٠', r.status === 200 && r.payload.ok === true, JSON.stringify(r.payload || r.error));
  const row = D.db.prepare("SELECT * FROM closure_notices WHERE user_id=? AND kind='مبدئي' ORDER BY id DESC LIMIT 1").get(U.a.id);
  ok('صف إشعار مبدئي اتسجل', !!row && row.status === 'مرسل', JSON.stringify(row && { id: row.id, st: row.status }));
  ok('الإشعار فيه التاريخ المتوقع (٣٠ يوم)', !!(row && /٣٠ يوم/.test(row.body) && row.due_at), JSON.stringify(row && row.due_at));
  ok('بيقول اللي بيتحذف', !!(row && /بيتحذف/.test(row.body)));
  ok('وبيقول الاحتفاظ ١٢ شهر', !!(row && /(12|١٢) شهر/.test(row.body)));
  ok('وبيقول إزاي يلغي الطلب', !!(row && /تلغي الطلب|تلغي/.test(row.body)));
  ok('الإشعار اتبعت للمستخدم نفسه', D.db.prepare("SELECT COUNT(*) c FROM notifications WHERE user_id=?").get(U.a.id).c >= 1, 'no notification');
  ok('والتدقيق متسجل', D.db.prepare("SELECT COUNT(*) c FROM audit WHERE action='closure_notice_initial'").get().c >= 1);

  console.log('== ٢) العميل بيقرا إشعاراته هو بس ==');
  const g = await call(['portal', 'closure-notice'], 'GET', U.a);
  ok('القراءة ٢٠٠ وفيها إشعاره', g.status === 200 && (g.payload.notices || []).length === 1, JSON.stringify(g.payload && g.payload.notices && g.payload.notices.length));
  ok('وفيه مدة الاحتفاظ', g.payload.retention_months === 12, JSON.stringify(g.payload && g.payload.retention_months));
  const gb = await call(['portal', 'closure-notice'], 'GET', U.b);
  ok('عميل تاني مالوش إشعارات', gb.status === 200 && (gb.payload.notices || []).length === 0, JSON.stringify(gb.payload && gb.payload.notices));

  console.log('== ٣) إلغاء الطلب بيقفل الإشعار ==');
  const n = CN.cancelFor(U.a.id, row.request_id, 'cl-a');
  ok('إشعار واحد اتعلّم ملغي', n === 1, n);
  ok('والحالة بقت ملغي', D.db.prepare('SELECT status FROM closure_notices WHERE id=?').get(row.id).status === 'ملغي');
  const g2 = await call(['portal', 'closure-notice'], 'GET', U.a);
  ok('العميل شايفها ملغية', (g2.payload.notices[0] || {}).status === 'ملغي', JSON.stringify(g2.payload.notices[0] && g2.payload.notices[0].status));

  console.log('== ٤) إشعار التنفيذ النهائي ==');
  const fin = CN.send(U.a.id, { kind: 'نهائي', username: 'cl-a', party_code: 'PT-CL-A', request_id: row.request_id, due_at: D.now(), by: 'job' });
  ok('الإشعار النهائي اتسجل', !!fin.id && fin.kind === 'نهائي', JSON.stringify(fin));
  ok('بيقول إن الحساب اتقفل', /اتقفل/.test(fin.body), fin.body.slice(0, 60));
  ok('وبيقول المحتفظ بيه', /(12|١٢) شهر/.test(fin.body));
  ok('والتدقيق النهائي متسجل', D.db.prepare("SELECT COUNT(*) c FROM audit WHERE action='closure_notice_final'").get().c >= 1);

  done('UJ-TR-04');
})().catch((e) => { console.log('CRASH ' + (e && e.stack || e)); process.exit(1); });
