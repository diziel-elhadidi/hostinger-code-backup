'use strict';
// ============================================================================
// test/gl-four-eyes-bypass.test.js — GL-FOUR-EYES-BYPASS
//   العيب: gl.js post() كان بيفحص فصل المهام بشرط `maker && maker === me`،
//   فقيد منشئه فاضي (created_by = NULL) كان بيفلت من الشرط ويترحّل من أي حد — ثغرة فلوس.
//   الحل: fail-closed — قيد «بانتظار الاعتماد» من غير منشئ معروف مايترحّلش.
//   node test/gl-four-eyes-bypass.test.js
// ============================================================================
const D0 = require('./_drill').mk('gl4eyes');
process.env.DATA_DIR = D0;
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('PASS ' + n); } else { fail++; console.log('FAIL ' + n + (x ? ' :: ' + x : '')); } };
const D = require('../db');
const GL = require('../gl');

const U1 = { username: 'maker1', role: 'admin' };
const U2 = { username: 'approver2', role: 'admin' };
const body = (total) => ({ entry_date: '2026-12-20', memo: 'قيد اختبار فصل المهام', currency: 'EGP', lines: [
  { account_code: '1100', debit: total, credit: 0, note: 'مدين' },
  { account_code: '3000', debit: 0, credit: total, note: 'دائن' },
] });
const statusOf = (id) => { try { return D.db.prepare('SELECT status, created_by, posted_by FROM gl_entries WHERE id=?').get(+id); } catch (e) { return null; } };
const throws403 = (fn) => { try { fn(); return { threw: false }; } catch (e) { return { threw: true, code: e && (e.status || e.statusCode || e.code), msg: String((e && e.message) || e) }; } };

(async () => {
  try {
    GL.ensure();
    D.setSetting('gl_approve_limit', 1000);   // فوق السقف ⇒ draft بيروح pending

    // ١) المسار الطبيعي: منشئ + معتمد مختلفين
    const c1 = GL.create(body(5000), U1);
    const p1 = GL.post(c1.id, U1);            // المنشئ يسلّم للاعتماد
    ok('١) القيد راح بانتظار الاعتماد', statusOf(c1.id).status === 'pending', JSON.stringify(statusOf(c1.id)));
    ok('١) المنشئ نفسه مينفعش يعتمد', throws403(() => GL.post(c1.id, U1)).code === 403);
    const done1 = GL.post(c1.id, U2);
    ok('١) معتمد مختلف بيرحّل عادي', statusOf(c1.id).status === 'posted' && done1.status === 'posted', JSON.stringify(statusOf(c1.id)));

    // ٢) الثغرة نفسها: قيد بانتظار الاعتماد ومنشئه فاضي
    const c2 = GL.create(body(7000), U1);
    D.db.prepare("UPDATE gl_entries SET status='pending', created_by=NULL WHERE id=?").run(c2.id);
    const r2 = throws403(() => GL.post(c2.id, U2));
    ok('٢) قيد من غير منشئ مايترحّلش (fail-closed)', r2.threw && r2.code === 403, JSON.stringify(r2));
    ok('٢) القيد فضل بانتظار الاعتماد', statusOf(c2.id).status === 'pending', JSON.stringify(statusOf(c2.id)));
    ok('٢) مفيش posted_by اتكتب', !statusOf(c2.id).posted_by, JSON.stringify(statusOf(c2.id)));
    ok('٢) الرسالة بتقول السبب (منشئ)', /منشئ/.test(String(r2.msg || '')), r2.msg);

    // ٣) منشئ مسجّل + معتمد مختلف ⇒ لسه شغال (مفيش انحدار)
    D.db.prepare("UPDATE gl_entries SET created_by=? WHERE id=?").run('maker1', c2.id);
    ok('٣) بعد ما المنشئ اتسجل، معتمد مختلف بيرحّل', GL.post(c2.id, U2).status === 'posted', JSON.stringify(statusOf(c2.id)));

    // ٤) مسودة صغيرة تحت السقف لسه بتترحّل مباشرة
    const c3 = GL.create(body(300), U1);
    ok('٤) قيد تحت السقف بيترحّل من المنشئ', GL.post(c3.id, U1).status === 'posted', JSON.stringify(statusOf(c3.id)));

    console.log('gl-four-eyes-bypass: ' + pass + ' pass, ' + fail + ' fail');
    process.exit(fail ? 1 : 0);
  } catch (e) { console.log('SETUP_FAIL ' + (e && e.stack || e)); process.exit(1); }
})();
