'use strict';
// ============================================================================
// GL-FOUR-EYES-1225 — حارس الأربع عيون مايسقطش لغياب منشئ
//
//   قبل الفرع ده كان الشرط: `e.status === 'pending' && maker && maker === me`
//   يعني قيد معلّق `created_by` بتاعه فاضي كان بيعدّي الفحص بالكامل، وأي مستخدم يعتمده —
//   بما إنه هو نفسه «المنشئ» المجهول. الحارس المالي مايسقطش لما البيانات تنقص.
//
//   التيست بيثبت الاتنين: الاعتماد المشروع من مستخدم تاني لسه شغال، والاعتماد على قيد بلا منشئ بيترفض.
//   بيفشل على الأب df144659 (الاعتماد بيمشي ويرجّع 200) ويعدّي على instinct/journal-audit-1225.
//   node test/gl-four-eyes-null-maker-1225.test.js
// ============================================================================
const H = require('./_evharness').boot('glfour');
const D = H.D;
let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 300) : '')); } else console.log('✓ ' + l); };
const errOf = (r) => String((r.json && (r.json.error || r.json.message)) || r.body || '');

(async () => {
  const a = H.user('qa-glfour-a', 'admin', { email_verified: 1 });
  const b = H.user('qa-glfour-b', 'admin', { email_verified: 1 });
  const ckA = H.sess(a), ckB = H.sess(b);
  try { D.setSetting('gl_approve_limit', 100); } catch (e) { console.log('WARN gl_approve_limit: ' + e.message); }
  const day = require('../dzday').today();
  const mk = (total, memo) => ({ entry_date: day, memo, lines: [{ account_code: '1100', debit: total }, { account_code: '3000', credit: total }] });
  const row = (id) => D.db.prepare('SELECT * FROM gl_entries WHERE id=?').get(+id);

  // ---------- ١) الضابط الموجب: اعتماد مشروع من مستخدم تاني لسه شغال ----------
  let r = await H.call('POST', '/api/gl/entry', { cookie: ckA, body: mk(700, 'قيد فوق السقف — منشئه معروف') });
  const e1 = (r.json && r.json.no) ? r.json : null;
  ok(!!e1, '١) قيد اتكتب', r.status + ' ' + String(r.body).slice(0, 200));
  r = await H.call('POST', '/api/gl/entry/' + (e1 && e1.id) + '/post', { cookie: ckA });
  ok(r.status === 200 && r.json && r.json.status === 'pending', '١) القيد بقى معلّق', r.status + ' ' + String(r.body).slice(0, 160));
  r = await H.call('POST', '/api/gl/entry/' + (e1 && e1.id) + '/post', { cookie: ckB });
  ok(r.status === 200 && r.json && r.json.status === 'posted', '١) مستخدم تاني عتمده (الأربع عيون شغالة)', r.status + ' ' + String(r.body).slice(0, 160));

  // ---------- ٢) الحالة اللي كانت بتسقط: قيد معلّق بلا منشئ مسجّل ----------
  r = await H.call('POST', '/api/gl/entry', { cookie: ckA, body: mk(700, 'قيد منشئه مجهول') });
  const e2 = (r.json && r.json.no) ? r.json : null;
  ok(!!e2, '٢) القيد التاني اتكتب', r.status + ' ' + String(r.body).slice(0, 200));
  r = await H.call('POST', '/api/gl/entry/' + (e2 && e2.id) + '/post', { cookie: ckA });
  ok(r.status === 200 && r.json && r.json.status === 'pending', '٢) القيد التاني معلّق', r.status + ' ' + String(r.body).slice(0, 160));
  D.db.prepare('UPDATE gl_entries SET created_by=NULL WHERE id=?').run(e2.id);   // المحاكاة: صف معلّق بلا منشئ مسجّل
  ok(row(e2.id) && row(e2.id).created_by == null, '٢) المنشئ بقى فاضي في القاعدة', row(e2.id) && row(e2.id).created_by);

  r = await H.call('POST', '/api/gl/entry/' + (e2 && e2.id) + '/post', { cookie: ckB });
  ok(r.status === 403, '٢) اعتماد قيد بلا منشئ -> 403 (كان 200 على الأب)', r.status + ' ' + String(r.body).slice(0, 200));
  ok(/بلا منشئ/.test(errOf(r)), '٢) والرد بيقول السبب صريح', errOf(r).slice(0, 160));
  ok(row(e2.id) && row(e2.id).status === 'pending', '٢) والقيد فضل معلّق مش مرحّل', row(e2.id) && row(e2.id).status);

  // ---------- ٣) صف pending بـcreated_by موجود بس مختلف عن المعتمد: لسه بيعدي ----------
  D.db.prepare('UPDATE gl_entries SET created_by=? WHERE id=?').run('qa-glfour-a', e2.id);
  r = await H.call('POST', '/api/gl/entry/' + (e2 && e2.id) + '/post', { cookie: ckB });
  ok(r.status === 200 && r.json && r.json.status === 'posted', '٣) بعد ما المنشئ رجع معروف: الاعتماد من تاني بيمشي', r.status + ' ' + String(r.body).slice(0, 160));

  // ---------- ٤) المنشئ نفسه ميعتمدش قيده ----------
  r = await H.call('POST', '/api/gl/entry', { cookie: ckA, body: mk(700, 'قيد يعتمده منشئه') });
  const e3 = (r.json && r.json.no) ? r.json : null;
  r = await H.call('POST', '/api/gl/entry/' + (e3 && e3.id) + '/post', { cookie: ckA });
  ok(r.status === 200 && r.json && r.json.status === 'pending', '٤) القيد التالت معلّق', r.status + ' ' + String(r.body).slice(0, 160));
  r = await H.call('POST', '/api/gl/entry/' + (e3 && e3.id) + '/post', { cookie: ckA });
  ok(r.status === 403, '٤) المنشئ ميعتمدش قيده -> 403', r.status + ' ' + String(r.body).slice(0, 160));
  ok(row(e3.id) && row(e3.id).status === 'pending', '٤) والقيد لسه معلّق', row(e3.id) && row(e3.id).status);

  // خروج بكود فشل لو فيه فحص ✗
  try { H.server.close(); } catch (e) { }
  console.log(fails ? ('\nFAILED: ' + fails) : '\nOK GL-FOUR-EYES-1225');
  process.exit(fails ? 1 : 0);
})();
