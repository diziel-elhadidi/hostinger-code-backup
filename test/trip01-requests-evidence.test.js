'use strict';
// needs: empty-db — التيست بيفترض قاعدة فاضية (بيانات البذر من القاعدة الحقيقية بتخليه يفشل في الران الكامل).
// ============================================================================
// إثبات سلوك — TRIP-01 (بند ٢٢٥) سجل الطلبات والأوامر (#/requests)
//
// البند معناه: الطلب بيتسجل بمرجعه وحالته، بيتحدث بحالة جديدة، وكل تغيير
// بيفضل في سجل أحداث ملحق (مين عمل إيه وامتى). مش «الصفحة بتفتح».
// ============================================================================
const H = require('./_evharness').boot('req');
const { ok, call } = H;

const admin = H.user('ev-admin', 'admin');
const portal = H.user('ev-portal', 'portal');
const C = H.sess(admin), CP = H.sess(portal);

(async () => {
  H.T.item = 'TRIP-01 (٢٢٥)';

  // ١) إدخال حقيقي: طلب جديد من تليجرام
  const c = await call('POST', '/api/requests', { cookie: C, body: { title: 'تسعير نقلة القاهرة — أسوان', details: 'عميل عايز ٣ عربيات الأسبوع الجاي', source: 'telegram', owner_label: 'أحمد' } });
  ok('إنشاء طلب جديد بيرد ٢٠٠', c.status === 200, c.status + ' ' + c.body.slice(0, 200));
  const item = (c.json && c.json.item) || {};
  ok('الطلب أخد مرجع REQ-001', item.ref === 'REQ-001', item.ref);
  ok('حالة البداية «جديد»', item.status === 'new', item.status);
  ok('اتسجل حدث «إنشاء» في سجل الأحداث', ((c.json && c.json.events) || []).some((e) => e.kind === 'created'), JSON.stringify((c.json && c.json.events) || []));
  const id = item.id;

  // ٢) قراءة بعده: الطلب ظاهر في القائمة والعداد
  const l = await call('GET', '/api/requests', { cookie: C });
  ok('القائمة فيها الطلب', ((l.json && l.json.items) || []).some((x) => x.ref === 'REQ-001'), ((l.json && l.json.items) || []).length);
  ok('عداد «جديد» = ١', l.json && l.json.counts && l.json.counts.new === 1, l.json && JSON.stringify(l.json.counts));

  // ٣) تحديث الحالة: جديد ← شغال
  const u = await call('PUT', '/api/requests/' + id, { cookie: C, body: { status: 'working', note: 'بدأت التسعير' } });
  ok('تغيير الحالة بيرد ٢٠٠', u.status === 200, u.status + ' ' + u.body.slice(0, 160));
  ok('الحالة بقت «شغال»', u.json && u.json.item && u.json.item.status === 'working', u.json && u.json.item && u.json.item.status);
  const evs = (u.json && u.json.events) || [];
  const stEv = evs.find((e) => e.kind === 'status');
  ok('تغيير الحالة اتسجل بمن/إلى', stEv && stEv.from_status === 'new' && stEv.to_status === 'working', JSON.stringify(stEv));
  ok('الملاحظة اتسجلت كحدث منفصل', evs.some((e) => e.kind === 'note' && String(e.note).includes('التسعير')), JSON.stringify(evs.map((e) => e.kind)));

  // ٤) إغلاق الطلب + سجل الأحداث كامل
  const doneR = await call('PUT', '/api/requests/' + id, { cookie: C, body: { status: 'done' } });
  ok('إغلاق الطلب', doneR.json && doneR.json.item && doneR.json.item.status === 'done', doneR.json && doneR.json.item && doneR.json.item.status);
  ok('done_at اتسجل', !!(doneR.json && doneR.json.item && doneR.json.item.done_at), doneR.json && doneR.json.item && doneR.json.item.done_at);
  const det = await call('GET', '/api/requests/' + id, { cookie: C });
  const allEv = (det.json && det.json.events) || [];
  ok('سجل الأحداث فيه ٤ أحداث (إنشاء + حالة + ملاحظة + إغلاق)', allEv.length === 4, JSON.stringify(allEv.map((e) => e.kind)));
  ok('كل حدث فيه مين عمله', allEv.every((e) => !!e.actor), JSON.stringify(allEv.map((e) => e.actor)));

  // ٥) حالات غير معروفة بترجع ٤٠٠
  const badSt = await call('PUT', '/api/requests/' + id, { cookie: C, body: { status: 'closed' } });
  ok('حالة غير معروفة مرفوضة (٤٠٠)', badSt.status === 400, badSt.status);

  // ٦) السجل للموظفين بس
  const p = await call('GET', '/api/requests', { cookie: CP });
  ok('حساب بوابة ممنوع من سجل الطلبات (٤٠٣)', p.status === 403, p.status);

  H.done('requests');
})().catch((e) => { console.log('CRASH ' + (e && e.stack || e)); process.exit(2); });
