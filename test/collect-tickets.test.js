'use strict';
// ============================================================================
// test/collect-tickets.test.js — بند «تذاكر تحصيلات بمواعيد وقيمة»
//   node test/collect-tickets.test.js
//
// بيثبت:
//   ١) تذكرة واحدة لكل بوليص عليها متبقي، بمبلغها وميعادها ومصدر الميعاد.
//   ٢) الحالات الأربع: مفتوحة · وعد بالسداد · متأخرة · مدفوعة.
//   ٣) «فاضل كام يوم للإيقاف» بيتحسب من حد الـ٤٥ يوم بتاع collect.cfg (مش رقم تاني).
//   ٤) التذكير الجاي قبل الاستحقاق جاي من درجات payremind (٧/٣/١) — ٣ أيام لميعاد فاضل ٥ أيام.
//   ٥) مفيش إرسال خارجي في الموديول (إيميل/واتساب/SMS/notify) — التذكير جوه النظام بس.
//   ٦) الوعد بيتسجل ويتبدل ويترجع، وكل تغيير بيتسجل في التدقيق.
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const H = require('./_ujops');
const { D } = H.boot('collecttickets');
const t = H.harness();

const CT = require('../collecttickets');
CT.setDb({ db: D.db, now: D.now, audit: D.audit, getSettings: D.getSettings, noTest: D.noTest });
const DD = require('../duedate');
const s = H.seed(D);

const today = CT.todayISO();
// كل بوليصة سارية ليها نقلتها (فهرس ux_bols_op_valid: بوليصة سارية واحدة لكل نقلة)
const mkOp = (i) => {
  const c = D.insert('operations', { offer: s.offer, truck: s.truck, driver: s.driver, status: 'تم التسليم', start_date: DD.addDays(today, -30), delivery_date: DD.addDays(today, -1), c_rate: 100, s_rate: 80, c_cur: 'جنيه', s_cur: 'جنيه', has_custody: 'لا' }, 'test');
  return c;
};
const bol = (no, opCode) => {
  const op = opCode || mkOp();
  const r = D.db.prepare("INSERT INTO bols(bol_no,seal_no,verify_code,op_code,status,snapshot,issued_by,issued_at,is_test) VALUES(?,?,?,?,'valid',?,'test',?,0)")
    .run(no, 'S-' + no, 'V-' + no, op, JSON.stringify({ money: { client_prevat: 10000 } }), today);
  return { id: Number(r.lastInsertRowid), op };
};
const pay = (b, amount, at) => D.db.prepare(
  "INSERT INTO bol_payments(bol_id,operation,amount,cur,paid_at,status,created_by,created_at) VALUES(?,?,?,?,?,'مدفوعة','test',?)"
).run(b.id, b.op, amount, 'جنيه', at || today, today);

// ميعاد الاستحقاق مكتوب على الطلب = بعد ٥ أيام
const dueSoon = DD.addDays(today, 5);
D.db.prepare("UPDATE offers SET pay_due_date=? WHERE code=?").run(dueSoon, s.offer);
D.db.prepare("UPDATE operations SET status='تم التسليم', delivery_date=? WHERE code=?").run(DD.addDays(today, -1), s.op);

const b1 = bol('DZL-T-000001', s.op);
pay(b1, 4000);   // متبقي ٦٠٠٠

// ---- ١) التذكرة والمبلغ والميعاد ----
let r = CT.tickets({ date: today });
const tk = r.tickets.find((x) => x.bol_no === 'DZL-T-000001');
t.ok(!!tk, 'تذكرة اتولّدت للبوليصة اللي عليها متبقي', JSON.stringify(r.tickets.map((x) => x.bol_no)));
t.ok(tk && tk.total === 10000 && tk.paid === 4000 && tk.remaining === 6000, 'المبلغ: إجمالي ١٠٠٠٠ · مدفوع ٤٠٠٠ · متبقي ٦٠٠٠', tk && JSON.stringify([tk.total, tk.paid, tk.remaining]));
t.ok(tk && tk.due_date === dueSoon && tk.due_src === 'manual', 'الميعاد = ميعاد الصرف المكتوب على الطلب', tk && (tk.due_date + '/' + tk.due_src));
t.ok(tk && tk.status === 'open', 'الحالة مفتوحة (الميعاد لسه ما جاءش)', tk && tk.status);

// ---- ٤) التذكير الجاي قبل الاستحقاق من درجات payremind ----
t.ok(tk && tk.reminder_next && tk.reminder_next.kind === 'before_due', 'فيه تذكير جاي قبل الاستحقاق', tk && JSON.stringify(tk.reminder_next));
t.ok(tk && tk.reminder_next && tk.reminder_next.days_before === 3, 'أقرب درجة قبل الميعاد = ٣ أيام (من ٧/٣/١)', tk && String(tk.reminder_next && tk.reminder_next.days_before));
t.ok(tk && tk.reminder_next && tk.reminder_next.on === DD.addDays(dueSoon, -3), 'تاريخ التذكير = الميعاد ناقص ٣ أيام', tk && tk.reminder_next.on);

// ---- ٥) مفيش إرسال خارجي ----
const src = fs.readFileSync(path.join(__dirname, '..', 'collecttickets.js'), 'utf8');
t.ok(!/require\(['"]\.\/(email|mail|whatsapp|sms|notify|fcm|telegrambot)/.test(src), 'الموديول مابيستدعيش أي إرسال خارجي ولا notify');
t.ok(!/sendMail|sendWhatsApp|wa\.me|twilio/i.test(src), 'مفيش أي نداء إرسال خارجي في الموديول');

// ---- ٢) وعد بالسداد ----
CT.setPromise({ bol_no: 'DZL-T-000001', promise_date: DD.addDays(today, 2), note: 'كلّمنا المحاسب ووعد الخميس' }, { username: 'acc1', role: 'accountant' });
let tk2 = CT.tickets({ date: today }).tickets.find((x) => x.bol_no === 'DZL-T-000001');
t.ok(tk2 && tk2.status === 'promise', 'الحالة بقت «وعد بالسداد»', tk2 && tk2.status);
t.ok(tk2 && tk2.promise_date === DD.addDays(today, 2) && tk2.promise_by === 'acc1', 'تاريخ الوعد ومين سجّله', tk2 && (tk2.promise_date + '/' + tk2.promise_by));

// وعد بتاريخ فات مرفوض
let rejected = false;
try { CT.setPromise({ bol_no: 'DZL-T-000001', promise_date: DD.addDays(today, -1) }, { username: 'acc1', role: 'accountant' }); } catch (e) { rejected = true; }
t.ok(rejected, 'وعد بتاريخ قديم بيترفض');

// وعد جديد بيلغي القديم (وعد واحد ساري لكل بوليصة)
CT.setPromise({ bol_no: 'DZL-T-000001', promise_date: DD.addDays(today, 4), note: 'أجّل للأسبوع الجاي' }, { username: 'acc2', role: 'acc_mgr' });
const active = D.db.prepare("SELECT COUNT(*) c FROM collection_promises WHERE bol_no='DZL-T-000001' AND state='active'").get().c;
t.ok(active === 1, 'وعد واحد ساري بس (القديم اتقفل مش اتمسح)', String(active));

CT.clearPromise({ bol_no: 'DZL-T-000001', note: 'العميل رجع قال مش هيدفع' }, { username: 'acc1', role: 'accountant' });
let tk3 = CT.tickets({ date: today }).tickets.find((x) => x.bol_no === 'DZL-T-000001');
t.ok(tk3 && tk3.status === 'open', 'بعد إلغاء الوعد رجعت مفتوحة', tk3 && tk3.status);

// ---- ٣) متأخرة + عدّاد الإيقاف (٤٥ يوم) ----
const dueLate = DD.addDays(today, -20);
D.db.prepare("UPDATE offers SET pay_due_date=? WHERE code=?").run(dueLate, s.offer);
let tk4 = CT.tickets({ date: today }).tickets.find((x) => x.bol_no === 'DZL-T-000001');
t.ok(tk4 && tk4.status === 'overdue', 'الميعاد فات ⇒ متأخرة', tk4 && tk4.status);
t.ok(tk4 && tk4.days_late === 20, 'متأخر ٢٠ يوم', tk4 && String(tk4.days_late));
t.ok(tk4 && tk4.stop_days === 45, 'حد الإيقاف ٤٥ يوم من collect.cfg', tk4 && String(tk4.stop_days));
t.ok(tk4 && tk4.days_to_stop === 25, 'فاضل ٢٥ يوم للإيقاف (٤٥ − ٢٠)', tk4 && String(tk4.days_to_stop));

// ---- ٢ب) مدفوعة ----
pay(b1, 6000);
const all = CT.tickets({ date: today }).tickets;
const gone = all.find((x) => x.bol_no === 'DZL-T-000001' && x.status !== 'paid');
t.ok(!gone, 'البوليصة اللي اتصفّت خرجت من قايمة المستحق', gone && gone.status);
const paidTk = all.find((x) => x.bol_no === 'DZL-T-000001' && x.status === 'paid');
t.ok(!!paidTk, 'التذكرة بتظهر «مدفوعة» في نفس القايمة', JSON.stringify(all.map((x) => x.bol_no + ':' + x.status)));

// ---- التسميات عربي وإنجليزي ----
t.ok(r.labels && r.labels.open.ar === 'مفتوحة' && r.labels.open.en === 'Open', 'تسميات الحالات عربي وإنجليزي');
t.ok(r.labels && r.labels.promise.ar === 'وعد بالسداد' && r.labels.overdue.en === 'Overdue', 'كل الحالات ليها تسمية بالعربي والإنجليزي');

// ---- الملخص ----
const sm = CT.summary({ date: today });
t.ok(sm && sm.by && sm.by.overdue && typeof sm.by.overdue.count === 'number', 'الملخص بيعدّ بالحالة', JSON.stringify(sm.by));

// ---- التدقيق ----
const aud = D.db.prepare("SELECT COUNT(*) c FROM audit WHERE action IN ('collect_promise_set','collect_promise_clear')").get().c;
t.ok(aud >= 3, 'كل وعد/إلغاء بيتسجل في التدقيق', String(aud));

// ---- ٣ب) الحالات الحدّية ----
// (أ) دفع جزئي تاني على نفس البوليصة: المتبقي بينقص والتذكرة تفضل مفتوحة
const b2 = bol('DZL-T-000002');
pay(b2, 3000);
let r2 = CT.tickets({ date: today });
const tkB2 = r2.tickets.find((x) => x.bol_no === 'DZL-T-000002');
t.ok(tkB2 && tkB2.remaining === 7000, 'دفعة جزئية أولى: متبقي ٧٠٠٠', tkB2 && String(tkB2.remaining));
pay(b2, 2000);
const tkB2b = CT.tickets({ date: today }).tickets.find((x) => x.bol_no === 'DZL-T-000002');
t.ok(tkB2b && tkB2b.remaining === 5000 && tkB2b.status === tkB2.status, 'دفعة جزئية تانية: المتبقي ٥٠٠٠ والحالة ما اتغيرتش', tkB2b && (tkB2b.remaining + '/' + tkB2b.status));

// (ب) بوليصة ملغية وعليها متبقي: مش مطالبة — بتخرج من التذاكر (المرتجع مكانه إشعار دائن)
const b3 = bol('DZL-T-000003');
pay(b3, 1000);
D.db.prepare("UPDATE bols SET status='canceled' WHERE id=?").run(b3.id);
const anyB3 = CT.tickets({ date: today }).tickets.find((x) => x.bol_no === 'DZL-T-000003');
t.ok(!anyB3, 'البوليصة الملغية مش بتظهر كتذكرة تحصيل', anyB3 && anyB3.status);

// (ج) عميل عنده ٣ بوليصات متأخرة: تذكرة لكل بوليصة (النقلة وحدة الحساب) مش واحدة مجمعة
D.db.prepare("UPDATE offers SET pay_due_date=? WHERE code=?").run(DD.addDays(today, -10), s.offer);
const many = ['DZL-T-000011', 'DZL-T-000012', 'DZL-T-000013'].map((n) => bol(n));
many.forEach((b) => pay(b, 1000));
const sameClient = CT.tickets({ date: today }).tickets.filter((x) => many.some((b, i) => 'DZL-T-00001' + (1 + i) === x.bol_no));
t.ok(sameClient.length === 3, '٣ بوليصات متأخرة لنفس العميل = ٣ تذاكر', String(sameClient.length));
t.ok(sameClient.every((x) => x.client === sameClient[0].client), 'التلاتة على نفس العميل', '');
t.ok(sameClient.every((x) => x.status === 'overdue'), 'التلاتة متأخرة', JSON.stringify(sameClient.map((x) => x.status)));

// ---- ٣ج) الـ٤٥ يوم بيتقرا من collect.cfg مش رقم مكتوب ----
const before = CT.tickets({ date: today }).stop_days;
D.setSetting('collect', { service_stop_days: 30, service_stop_mode: 'warn' });
const after = CT.tickets({ date: today });
t.ok(before === 45 && after.stop_days === 30, 'لما الإعداد يتغير لـ٣٠ يوم التذكرة بتتغير معاه (مفيش ٤٥ مكتوبة)', before + ' → ' + after.stop_days);
t.ok(after.stop_mode === 'warn', 'وضع الإيقاف كمان جاي من الإعداد', after.stop_mode);
const tk30 = after.tickets.find((x) => x.bol_no === 'DZL-T-000002');
t.ok(tk30 && tk30.days_to_stop === Math.max(0, 30 - (tk30.days_late || 0)), 'عدّاد الإيقاف اتحسب على ٣٠', tk30 && (tk30.days_late + '/' + tk30.days_to_stop));
D.setSetting('collect', { service_stop_days: 45, service_stop_mode: 'block' });


// ---- ٦) المسار والصلاحيات (الشاشة ظاهرة ≠ الوظيفة شغالة) ----
const mkCtx = (role, url, method, body) => {
  const st = { sent: null, forbidden: null };
  return {
    st,
    req: { url, method: method || 'GET' },
    res: {},
    // الراوتر بياخد p بعد /api (زي payremind: p[0]='pay-reminders')
    p: (() => { const a = String(url).split('?')[0].split('/').filter(Boolean); return a[0] === 'api' ? a.slice(1) : a; })(),
    method: method || 'GET',
    u: { role, username: 'u_' + role },
    send: (res, code, obj) => { st.sent = { code, obj }; return true; },
    readBody: async () => body || {},
    forbid: (m) => { st.forbidden = m; const e = new Error(m); e.status = 403; return e; },
    nf: (m) => { const e = new Error(m); e.status = 404; return e; },
  };
};
(async () => {
  // مسار تاني = false (الراوتر بيكمّل)
  t.ok((await CT.route(mkCtx('admin', '/api/other', 'GET'))) === false, 'مسار مش بتاعي بيرجّع false');

  // السواق ممنوع
  let f = null;
  try { await CT.route(mkCtx('driver', '/api/collect-tickets', 'GET')); } catch (e) { f = e; }
  t.ok(!!(f && f.status === 403), 'السواق ممنوع من تذاكر التحصيل', f && String(f.status));

  // المحاسب بيقرا وبياخد شكل الرد
  const c = mkCtx('accountant', '/api/collect-tickets?date=' + today, 'GET');
  await CT.route(c);
  t.ok(!!(c.st.sent && c.st.sent.code === 200 && Array.isArray(c.st.sent.obj.tickets)), 'المحاسب بياخد قايمة تذاكر', c.st.sent && c.st.sent.code);
  t.ok(!!(c.st.sent && c.st.sent.obj.labels && c.st.sent.obj.labels.overdue.ar === 'متأخرة'), 'الرد فيه التسميات عربي/إنجليزي');

  // الملخص
  const cs = mkCtx('operations', '/api/collect-tickets/summary', 'GET');
  await CT.route(cs);
  t.ok(!!(cs.st.sent && cs.st.sent.obj.by && typeof cs.st.sent.obj.by.overdue.count === 'number'), 'الأوبريشن بياخد الملخص', cs.st.sent && cs.st.sent.code);

  // وعد من غير تاريخ = ٤٠٠
  let bad = null;
  try { await CT.route(mkCtx('accountant', '/api/collect-tickets/promise', 'POST', { bol_no: 'DZL-T-000002' })); } catch (e) { bad = e; }
  t.ok(!!(bad && bad.status === 400), 'وعد من غير تاريخ بيترفض بـ٤٠٠', bad && String(bad.status));

  // المراجع (reviewer) بيقرا ومش بيكتب
  const cr = mkCtx('reviewer', '/api/collect-tickets', 'GET');
  await CT.route(cr);
  t.ok(!!(cr.st.sent && cr.st.sent.code === 200), 'المراجع بيقرا', cr.st.sent && cr.st.sent.code);
  let rw = null;
  try { await CT.route(mkCtx('reviewer', '/api/collect-tickets/promise', 'POST', { bol_no: 'DZL-T-000002', promise_date: DD.addDays(today, 3) })); } catch (e) { rw = e; }
  t.ok(!!(rw && rw.status === 403), 'المراجع مش بيسجل وعد', rw && String(rw.status));

  // وعد صح من المحاسب بينجح وبيغير الحالة
  const cp = mkCtx('accountant', '/api/collect-tickets/promise', 'POST', { bol_no: 'DZL-T-000002', promise_date: DD.addDays(today, 3), note: 'وعد العميل' });
  await CT.route(cp);
  t.ok(!!(cp.st.sent && cp.st.sent.obj.ok === true), 'وعد صحيح بيتسجل من المسار', cp.st.sent && JSON.stringify(cp.st.sent.obj));
  const afterP = CT.tickets({ date: today }).tickets.find((x) => x.bol_no === 'DZL-T-000002');
  t.ok(!!(afterP && afterP.status === 'promise'), 'الحالة اتغيرت لـ«وعد بالسداد» بعد النداء', afterP && afterP.status);

  t.done();
})();
