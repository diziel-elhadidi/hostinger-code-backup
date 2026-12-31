'use strict';
// ============================================================================
// test/uj-ka-11-ka-approval.test.js — بند UJ-KA-11 «مين يعتمد شروط العميل الكبير»
//   التعريف المعتمد (قرار main ٣١/١٢): مسار اعتماد **سعر خاص أو استثناء** لعميل كبير
//   (قرار ٠٤٦ قافل سقوف الائتمان، فالبند مش سقف). بيثبت على موديول kaapproval.js الحقيقي
//   (راوت /api/ka-approval): مين يطلب · مين يعتمد (أدمن/تنفيذي بس) · مينفعش تعتمد طلبك ·
//   الرفض بسب · والاعتماد بيتسجل بمين وامتى وبيتقرا وقت التسعير.
// التشغيل: node test/uj-ka-11-ka-approval.test.js
const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('ok ' + l); } };
const eq = (g, w, l) => ok(String(g) === String(w), l, 'متوقع ' + w + ' · طلع ' + g);
const throws = (fn, re, l) => { let e = null; try { fn(); } catch (x) { e = x; } ok(!!e && (!re || re.test(e.message)), l, e && e.message); };

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ka-'));
const db = new DatabaseSync(path.join(dir, 'app.db'));
const audits = [];
const KA = require('../kaapproval').setDb({ db, now: () => '2026-12-31T15:00:00Z', audit: (u, a, e, c, d) => audits.push({ u, a, d }) });
const sales = { role: 'sales', username: 'sales1' };
const admin = { role: 'admin', username: 'melhadidi' };
const exec = { role: 'executive', username: 'exec1' };
const acc = { role: 'accountant', username: 'acc1' };

// ١) الطلب
throws(() => KA.request({ kind: 'سعر خاص', reason: 'عميل كبير' }, sales), /العميل مطلوب/, 'طلب من غير عميل بيترفض');
throws(() => KA.request({ client: 'CD-9', kind: 'خصم', reason: 'عميل كبير' }, sales), /نوع الطلب/, 'نوع طلب غلط بيترفض');
throws(() => KA.request({ client: 'CD-9', kind: 'سعر خاص', reason: 'خص' }, sales), /سبب السعر/, 'سبب قصير بيترفض');
const r1 = KA.request({ client: 'CD-9', kind: 'سعر خاص', value: 'سعر الطن 850 بدل 1000', reason: 'عميل كبير بيفتح خط شهري ثابت' }, sales);
eq(r1.status, 'بانتظار الاعتماد', 'الطلب بيبدأ «بانتظار الاعتماد»');
eq(r1.requested_by, 'sales1', 'ومسجل مين طلبه');
ok(audits.some(a => a.a === 'ka_special_request'), 'وفي سطر تدقيق للطلب');

// ٢) مين يعتمد: أدمن/تنفيذي بس
throws(() => KA.decide(r1.id, acc, true, ''), /مدير النظام أو التنفيذي/, 'المحاسب مايعتمدش (٤٠٣)');
throws(() => KA.decide(r1.id, sales, true, ''), /مدير النظام أو التنفيذي/, 'السيلز مايعتمدش');

// ٣) مينفعش تعتمد طلبك
const own = KA.request({ client: 'CD-10', kind: 'استثناء', reason: 'استثناء تحميل من محطة' }, admin);
throws(() => KA.decide(own.id, admin, true, ''), /انت اللي قدّمته/, 'المعتمد مايعتمدش طلبه هو');

// ٤) الرفض بسب
throws(() => KA.decide(own.id, exec, false, ''), /بسب مكتوب/, 'الرفض من غير سبب بيترفض');
const rej = KA.decide(own.id, exec, false, 'الاستثناء مش مبرر — نجرب شهر');
eq(rej.status, 'مرفوض', 'الرفض اتسجل');
eq(rej.decided_by, 'exec1', 'ومين رفض');
eq(KA.approvedFor('CD-10'), null, 'الطلب المرفوض مش بيظهر كسعر معتمد');

// ٥) الاعتماد
const app = KA.decide(r1.id, admin, true, 'معتمد لحد نهاية الربع');
eq(app.status, 'معتمد', 'الاعتماد اتسجل');
eq(app.decided_by, 'melhadidi', 'ومين اعتمد');
eq(app.decided_at, '2026-12-31T15:00:00Z', 'وامتى');
ok(audits.some(a => a.a === 'ka_special_approved' && a.d.requested_by === 'sales1'), 'وفي تدقيق فيه مين طلب ومين اعتمد');
throws(() => KA.decide(r1.id, admin, true, ''), /اتحسم بالفعل/, 'مفيش اعتماد مرتين');

// ٦) التسعير بيقرا آخر سعر خاص معتمد
const ap = KA.approvedFor('CD-9');
ok(!!ap && /850/.test(String(ap.value)), 'آخر سعر خاص معتمد للعميل متاح للتسعير', ap && ap.value);
eq(KA.list({ client: 'CD-9' }).count, 1, 'قايمة طلبات العميل');
eq(KA.list({ status: 'مرفوض' }).count, 1, 'فلترة بالحالة');

// ٧) الراوت
function ctx(role, method, p, u, body) {
  const out = { status: 0, body: null };
  return {
    out, req: { url: '/api/ka-approval', headers: {} }, res: {}, p, method, u: u || { role, username: role + '1' },
    send: (res, code, b) => { out.status = code; out.body = b; }, readBody: async () => body || {},
    forbid: (m) => { const e = new Error(m); e.status = 403; throw e; }, nf: () => { const e = new Error('nf'); e.status = 404; throw e; }, bad: (m) => { const e = new Error(m); e.status = 400; throw e; }
  };
}
(async () => {
  const c1 = ctx('sales', 'POST', ['ka-approval'], { role: 'sales', username: 'sales2' }, { client: 'CD-11', kind: 'سعر خاص', value: 'خصم 5%', reason: 'عميل استراتيجي جديد' });
  ok(await KA.route(c1) === true && c1.out.body.status === 'بانتظار الاعتماد', 'السيلز بيقدّم طلب من الراوت', c1.out.body && c1.out.body.status);
  const c2 = ctx('sales', 'GET', ['ka-approval']);
  ok(await KA.route(c2) === true && c2.out.body.count >= 1, 'والسيلز بيقرا الطلبات', c2.out.body && c2.out.body.count);
  const c3 = ctx('driver', 'GET', ['ka-approval']);
  let denied = null; try { await KA.route(c3); } catch (e) { denied = e; }
  ok(!!denied && denied.status === 403, 'السواق ممنوع من مسار الاعتماد (٤٠٣)', denied && denied.message);

  console.log('\nالنتيجة: ' + pass + ' ✓ / ' + fail + ' ✗');
  console.log('COUNTER ok=' + pass + ' bad=' + fail);
  process.exit(fail ? 1 : 0);
})();
