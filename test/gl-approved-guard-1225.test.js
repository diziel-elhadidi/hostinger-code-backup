'use strict';
// ============================================================================
// GL-APPROVED-GUARD-1225 — إثبات حارس القيد المعتمد (بند موجود، مش بند جديد)
//
//   الحارس موجود في gl.js على مستوى الخدمة قبل الفرع ده:
//     updateEntry : أي قيد مش draft  -> 400 «… مينفعش يتعدل. اعمل قيد عكسي»
//     removeDraft : أي قيد مش draft  -> 400 «مينفعش تحذف قيد …»
//     post        : القيد المعكوس مينفعش يترحّل تاني · إعادة ترحيل قيد مرحّل = نفس النتيجة بلا تكرار
//     reverse     : من posted بس (التصحيح = قيد عكسي منفصل، مش تعديل)
//   التيست ده بيثبت السلوك ده ويقفله ضد أي تراجع. **بينجح على الأب df144659 كمان** — لأنه دليل على بند موجود.
//   node test/gl-approved-guard-1225.test.js
// ============================================================================
const H = require('./_evharness').boot('glguard');
const D = H.D;
let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 300) : '')); } else console.log('✓ ' + l); };
const errOf = (r) => String((r.json && (r.json.error || r.json.message)) || r.body || '');

(async () => {
  const u = H.user('qa-glguard', 'admin', { email_verified: 1 });
  const ck = H.sess(u);
  const day = require('../dzday').today();
  const mk = (total, memo) => ({ entry_date: day, memo, lines: [{ account_code: '1100', debit: total }, { account_code: '3000', credit: total }] });
  const row = (id) => D.db.prepare('SELECT * FROM gl_entries WHERE id=?').get(+id);
  const lineCount = (id) => D.db.prepare('SELECT COUNT(*) c FROM gl_lines WHERE entry_id=?').get(+id).c;

  try { D.setSetting('gl_approve_limit', 10000); } catch (e) { console.log('WARN gl_approve_limit: ' + e.message); }

  // ---------- قيد مرحّل (معتمد) ----------
  let r = await H.call('POST', '/api/gl/entry', { cookie: ck, body: mk(500, 'قيد معتمد') });
  const e = (r.json && r.json.no) ? r.json : null;
  ok(!!e, '٠) قيد اتكتب', r.status + ' ' + String(r.body).slice(0, 200));
  r = await H.call('POST', '/api/gl/entry/' + (e && e.id) + '/post', { cookie: ck });
  ok(r.status === 200 && r.json && r.json.status === 'posted', '٠) القيد بقى posted (معتمد)', r.status + ' ' + String(r.body).slice(0, 200));
  const postedTotal = row(e && e.id) ? row(e.id).total : null;
  const postedLines = lineCount(e && e.id);

  // ---------- ١) تعديل قيد معتمد = ٤٠٠ مش ٥٠٠ ----------
  r = await H.call('POST', '/api/gl/entry/' + (e && e.id) + '/update', { cookie: ck, body: mk(900, 'محاولة تعديل') });
  ok(r.status === 400, '١) تعديل قيد معتمد -> 400 (مش 500)', r.status);
  ok(/مينفعش يتعدل/.test(errOf(r)), '١) الرد واضح: «مينفعش يتعدل»', errOf(r).slice(0, 160));
  ok(/قيد عكسي/.test(errOf(r)), '١) والرد بيقول الطريق الصح: قيد عكسي', errOf(r).slice(0, 160));
  ok(row(e && e.id) && row(e.id).total === postedTotal, '١) القيد ما اتغيرش في القاعدة', postedTotal + ' -> ' + (row(e && e.id) ? row(e.id).total : null));
  ok(lineCount(e && e.id) === postedLines, '١) سطور القيد زي ما هي', postedLines + ' -> ' + lineCount(e && e.id));

  // ---------- ٢) حذف قيد معتمد = ٤٠٠ ----------
  r = await H.call('POST', '/api/gl/entry/' + (e && e.id) + '/delete', { cookie: ck });
  ok(r.status === 400, '٢) حذف قيد معتمد -> 400 (مش 500)', r.status);
  ok(/مينفعش تحذف/.test(errOf(r)), '٢) الرد واضح: «مينفعش تحذف»', errOf(r).slice(0, 160));
  ok(!!row(e && e.id), '٢) القيد لسه موجود', e && e.id);

  // ---------- ٣) إعادة ترحيل قيد مرحّل: مفيش تكرار ولا ترحيل تاني ----------
  const before = D.db.prepare("SELECT COUNT(*) c FROM gl_entries WHERE status='posted'").get().c;
  r = await H.call('POST', '/api/gl/entry/' + (e && e.id) + '/post', { cookie: ck });
  const after = D.db.prepare("SELECT COUNT(*) c FROM gl_entries WHERE status='posted'").get().c;
  ok(r.status === 200 && r.json && r.json.status === 'posted', '٣) إعادة الترحيل بترجع نفس القيد posted', r.status + ' ' + String(r.body).slice(0, 160));
  ok(before === after, '٣) ومفيش قيد جديد اتولد', before + ' -> ' + after);

  // ---------- ٤) العكس مسموح من posted (مسار التصحيح) ----------
  r = await H.call('POST', '/api/gl/entry/' + (e && e.id) + '/reverse', { cookie: ck, body: { reason: 'تصحيح' } });
  ok(r.status === 200 && r.json && r.json.no && r.json.status === 'posted', '٤) العكس من posted مسموح وبينتج قيد عكسي مرحّل', r.status + ' ' + String(r.body).slice(0, 200));
  ok(row(e && e.id) && row(e.id).status === 'reversed', '٤) والأصلي بقى reversed', row(e && e.id) ? row(e.id).status : null);
  r = await H.call('POST', '/api/gl/entry/' + (e && e.id) + '/reverse', { cookie: ck, body: { reason: 'تاني' } });
  ok(r.status === 400, '٤) عكس قيد معكوس -> 400', r.status);
  r = await H.call('POST', '/api/gl/entry/' + (e && e.id) + '/post', { cookie: ck });
  ok(r.status === 400, '٤) ترحيل قيد معكوس -> 400', r.status);

  // ---------- ٥) قيد بانتظار الاعتماد: مينفعش يتعدل ولا يتحذف ----------
  try { D.setSetting('gl_approve_limit', 100); } catch (e) { }
  r = await H.call('POST', '/api/gl/entry', { cookie: ck, body: mk(700, 'قيد فوق السقف') });
  const p = (r.json && r.json.no) ? r.json : null;
  ok(!!p, '٥) القيد فوق السقف اتكتب', r.status + ' ' + String(r.body).slice(0, 200));
  r = await H.call('POST', '/api/gl/entry/' + (p && p.id) + '/post', { cookie: ck });
  ok(r.status === 200 && r.json && r.json.status === 'pending', '٥) فوق السقف -> بانتظار الاعتماد', r.status + ' ' + String(r.body).slice(0, 200));
  r = await H.call('POST', '/api/gl/entry/' + (p && p.id) + '/update', { cookie: ck, body: mk(710, 'تعديل المعلّق') });
  ok(r.status === 400 && /بانتظار الاعتماد/.test(errOf(r)), '٥) تعديل قيد معلّق -> 400 «بانتظار الاعتماد»', r.status + ' ' + errOf(r).slice(0, 160));
  r = await H.call('POST', '/api/gl/entry/' + (p && p.id) + '/delete', { cookie: ck });
  ok(r.status === 400, '٥) حذف قيد معلّق -> 400', r.status);
  r = await H.call('POST', '/api/gl/entry/' + (p && p.id) + '/post', { cookie: ck });
  ok(r.status === 403, '٥) نفس المنشئ ميعتمدش قيده (الأربع عيون) -> 403', r.status + ' ' + errOf(r).slice(0, 160));

  // ---------- ٦) المسودة لسه بتتعدل (الحارس مش بيقفل الشغل العادي) ----------
  r = await H.call('POST', '/api/gl/entry', { cookie: ck, body: mk(50, 'مسودة') });
  const dft = (r.json && r.json.no) ? r.json : null;
  r = await H.call('POST', '/api/gl/entry/' + (dft && dft.id) + '/update', { cookie: ck, body: mk(60, 'مسودة معدلة') });
  ok(r.status === 200 && r.json && r.json.total === 60, '٦) تعديل المسودة مسموح', r.status + ' ' + String(r.body).slice(0, 200));
  r = await H.call('POST', '/api/gl/entry/' + (dft && dft.id) + '/delete', { cookie: ck });
  ok(r.status === 200, '٦) وحذف المسودة مسموح', r.status + ' ' + String(r.body).slice(0, 200));

  // خروج بكود فشل لو فيه فحص ✗ — H.done بيعد فحوص الهارنس بس، والفحوص هنا محلية
  try { H.server.close(); } catch (e) { }
  console.log(fails ? ('\nFAILED: ' + fails) : ('\nOK GL-APPROVED-GUARD-1225'));
  process.exit(fails ? 1 : 0);
})();
