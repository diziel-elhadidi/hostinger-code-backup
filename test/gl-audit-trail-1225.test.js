'use strict';
// ============================================================================
// GL-AUDIT-1225 — سجل تدقيق لكل حركة مالية على القيود اليدوية
//
//   gl.js هو الكاتب الوحيد لجدولي gl_entries / gl_lines في الريبو كله (journal.js دفتر مشتق للقراءة فقط).
//   كل عملية كتابة فيه لازم تطلع كمان في جدول التدقيق الموحّد `audit` — بنفس شكل باقي الموديولات
//   (paytransfer.js / invoices.js): مين · إيه · على أي قيد · القيمة قبل وبعد.
//   فوق action_log الموجود، مش بداله.
//
//   الخمس عمليات: create · updateEntry · post · reverse · removeDraft.
//
//   الدليل: على الأب df144659 عدد صفوف audit لـ gl_entries = صفر (الكتابة بتتسجل في action_log بس).
//   node test/gl-audit-trail-1225.test.js
// ============================================================================
const H = require('./_evharness').boot('glaudit');
const D = H.D;
let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 300) : '')); } else console.log('✓ ' + l); };
const rows = () => { try { return D.db.prepare("SELECT * FROM audit WHERE entity='gl_entries' ORDER BY id").all(); } catch (e) { return []; } };
const det = (r) => { try { return JSON.parse((r && r.detail) || '{}') || {}; } catch (e) { return {}; } };

(async () => {
  const u = H.user('qa-glaudit', 'admin', { email_verified: 1 });
  const ck = H.sess(u);
  try { D.setSetting('gl_approve_limit', 10000); } catch (e) { console.log('WARN gl_approve_limit: ' + e.message); }
  const day = require('../dzday').today();
  const mk = (total, memo) => ({ entry_date: day, memo, lines: [{ account_code: '1100', debit: total }, { account_code: '3000', credit: total }] });

  // ---------- ١) إنشاء قيد ----------
  let r = await H.call('POST', '/api/gl/entry', { cookie: ck, body: mk(250, 'قيد تدقيق ١') });
  const e1 = (r.json && r.json.no) ? r.json : null;
  ok(!!e1, '١) القيد اتكتب', r.status + ' ' + String(r.body).slice(0, 200));
  let a = rows();
  ok(a.length === 1, '١) صف تدقيق واحد بعد الإنشاء', a.length);
  ok(a[0] && a[0].action === 'create', '١) الإجراء = create', a[0] && a[0].action);
  ok(a[0] && a[0].code === (e1 && e1.no), '١) على أي قيد = ' + ((e1 && e1.no) || '—'), a[0] && a[0].code);
  ok(a[0] && a[0].user === 'qa-glaudit', '١) مين = اسم المستخدم اللي كتب', a[0] && a[0].user);
  ok(!!(a[0] && a[0].at), '١) ووقت مسجّل', a[0] && a[0].at);
  ok(a[0] && det(a[0]).before === null, '١) before = null للإنشاء', a[0] && a[0].detail);
  ok(a[0] && det(a[0]).after && det(a[0]).after.total === 250, '١) after.total = ٢٥٠', a[0] && a[0].detail);
  ok(a[0] && det(a[0]).after && det(a[0]).after.status === 'draft', '١) after.status = draft', a[0] && a[0].detail);

  // ---------- ٢) تعديل قيد (مسودة) ----------
  r = await H.call('POST', '/api/gl/entry/' + (e1 && e1.id) + '/update', { cookie: ck, body: mk(400, 'قيد تدقيق ١ — بعد التعديل') });
  ok(r.status === 200, '٢) التعديل نجح', r.status + ' ' + String(r.body).slice(0, 200));
  a = rows();
  const up = a.filter((x) => x.action === 'update');
  ok(up.length === 1, '٢) صف تدقيق واحد للتعديل', up.length);
  ok(up[0] && up[0].code === (e1 && e1.no), '٢) على نفس القيد', up[0] && up[0].code);
  ok(up[0] && det(up[0]).before && det(up[0]).before.total === 250, '٢) before.total = ٢٥٠ (القيمة القديمة مش نسخة من الجديدة)', up[0] && up[0].detail);
  ok(up[0] && det(up[0]).after && det(up[0]).after.total === 400, '٢) after.total = ٤٠٠', up[0] && up[0].detail);
  ok(up[0] && det(up[0]).before && det(up[0]).before.debit === 250 && det(up[0]).after && det(up[0]).after.debit === 400, '٢) مجموع المدين قبل/بعد', up[0] && up[0].detail);
  ok(up[0] && det(up[0]).after && det(up[0]).after.memo && /بعد التعديل/.test(det(up[0]).after.memo), '٢) الوصف الجديد مسجّل', up[0] && det(up[0]).after.memo);

  // ---------- ٣) ترحيل / اعتماد ----------
  r = await H.call('POST', '/api/gl/entry/' + (e1 && e1.id) + '/post', { cookie: ck });
  ok(r.status === 200 && r.json && r.json.status === 'posted', '٣) الترحيل نجح', r.status + ' ' + String(r.body).slice(0, 200));
  a = rows();
  const po = a.filter((x) => x.action === 'post');
  ok(po.length === 1, '٣) صف تدقيق واحد للترحيل', po.length);
  ok(po[0] && det(po[0]).before && det(po[0]).before.status === 'draft', '٣) before.status = draft', po[0] && po[0].detail);
  ok(po[0] && det(po[0]).after && det(po[0]).after.status === 'posted', '٣) after.status = posted', po[0] && po[0].detail);
  ok(po[0] && det(po[0]).after && det(po[0]).after.total === 400, '٣) after.total = ٤٠٠', po[0] && po[0].detail);

  // ---------- ٤) عكس قيد مرحّل ----------
  r = await H.call('POST', '/api/gl/entry/' + (e1 && e1.id) + '/reverse', { cookie: ck, body: { reason: 'تصحيح تدقيق' } });
  const rev = (r.json && r.json.no) ? r.json : null;
  ok(r.status === 200 && !!rev, '٤) العكس نجح', r.status + ' ' + String(r.body).slice(0, 200));
  a = rows();
  const rv = a.filter((x) => x.action === 'reverse');
  ok(rv.length === 1, '٤) صف تدقيق واحد للعكس', rv.length);
  ok(rv[0] && rv[0].code === (e1 && e1.no), '٤) على القيد الأصلي (مش العكسي)', rv[0] && rv[0].code);
  ok(rv[0] && det(rv[0]).after && det(rv[0]).after.reversal_no === (rev && rev.no), '٤) رقم القيد العكسي مسجّل', rv[0] && rv[0].detail);
  ok(rv[0] && det(rv[0]).after && /تصحيح تدقيق/.test(String(det(rv[0]).after.reason)), '٤) سبب العكس مسجّل', rv[0] && det(rv[0]).detail);

  // ---------- ٥) حذف مسودة ----------
  r = await H.call('POST', '/api/gl/entry', { cookie: ck, body: mk(75, 'قيد للتحذف') });
  const e2 = (r.json && r.json.no) ? r.json : null;
  ok(!!e2, '٥) القيد التاني اتكتب', r.status + ' ' + String(r.body).slice(0, 200));
  r = await H.call('POST', '/api/gl/entry/' + (e2 && e2.id) + '/delete', { cookie: ck });
  ok(r.status === 200 && r.json && r.json.ok === true, '٥) الحذف نجح', r.status + ' ' + String(r.body).slice(0, 200));
  a = rows();
  const dl = a.filter((x) => x.action === 'delete');
  ok(dl.length === 1, '٥) صف تدقيق واحد للحذف', dl.length);
  ok(dl[0] && dl[0].code === (e2 && e2.no), '٥) على أي قيد محذوف = ' + ((e2 && e2.no) || '—'), dl[0] && dl[0].code);
  ok(dl[0] && det(dl[0]).before && det(dl[0]).before.total === 75, '٥) before.total = ٧٥ (القيمة قبل الحذف)', dl[0] && dl[0].detail);
  ok(dl[0] && det(dl[0]).after === null, '٥) after = null بعد الحذف', dl[0] && dl[0].detail);

  // ---------- ٦) الإجمالي: كل عملية كتابة ليها صف، ومفيش صف زيادة ----------
  a = rows();
  const acts = a.map((x) => x.action).join(',');
  const cnt = (k) => a.filter((x) => x.action === k).length;
  ok(a.length === 6 && cnt('create') === 2 && cnt('update') === 1 && cnt('post') === 1 && cnt('reverse') === 1 && cnt('delete') === 1, '٦) صف تدقيق لكل حركة كتابة: ٢ إنشاء + تعديل + ترحيل + عكس + حذف', a.length + ' [' + acts + ']');
  ok(a.every((x) => !!x.at && !!x.user && !!x.code), '٦) كل صف فيه وقت ومستخدم وقيد', JSON.stringify(a.map((x) => [x.action, x.user, x.code])));

  // ---------- ٧) action_log ما اتشالش (التدقيق فوقه مش بداله) ----------
  let al = 0;
  try { al = D.db.prepare("SELECT COUNT(*) c FROM action_log WHERE entity='gl_entries'").get().c; } catch (e) { al = -1; }
  ok(al >= 5, '٧) action_log لسه بيسجل نفس الحركات', al);

  // خروج بكود فشل لو فيه فحص ✗ — H.done بيعد فحوص الهارنس بس، والفحوص هنا محلية
  try { H.server.close(); } catch (e) { }
  console.log(fails ? ('\nFAILED: ' + fails) : ('\nOK GL-AUDIT-1225'));
  process.exit(fails ? 1 : 0);
})();
