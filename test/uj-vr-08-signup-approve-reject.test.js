'use strict';
// ============================================================================
// UJ-VR-08 — اعتماد الحساب أو رفضه (قرار الإدارة)
//   node test/uj-vr-08-signup-approve-reject.test.js
//
// اللي البند بيقيسه: قرار الإدارة على طلب التسجيل بيتم مرة واحدة، وبيغيّر الحالة
// فعليًا (الاعتماد بيحوّل المتقدم لحساب شغّال، والرفض بيوقّف الحساب ويقفل جلساته)،
// وكل قرار متسجل باسم الموظف، واللي مش مخوّل مايقدرش يقرر، والرفض لازم يكون بسببه.
// ============================================================================
const H = require('./_evharness').boot('vr08');
const D = H.D;
const ok = H.ok;
const row = (sql, ...a) => D.db.prepare(sql).get(...a);
const all = (sql, ...a) => D.db.prepare(sql).all(...a);

async function makeSupplier(n, phone) {
  const r = await H.call('POST', '/api/signup', { body: { kind: 'supplier', name: 'مورد اعتماد ' + n, phone, email: 'vr08-' + n + '@example.test', password: 'Passw0rd!x', accept_terms: true, supplier_class: 'عام' } });
  const u = row("SELECT * FROM users WHERE email=?", 'vr08-' + n + '@example.test');
  const s = u ? row('SELECT * FROM signups WHERE user_id=? ORDER BY id DESC LIMIT 1', u.id) : null;
  return { r, u, s, docs: s ? all('SELECT * FROM signup_docs WHERE signup_id=? ORDER BY id', s.id) : [] };
}
const approveDocs = async (sid, adminCk) => {
  for (const d of all('SELECT * FROM signup_docs WHERE signup_id=?', sid)) {
    if (!d.stored) await H.call('POST', '/api/signups/' + sid + '/docs/' + d.id + '/approve', { cookie: adminCk, body: {} }).catch(() => {});
  }
};

(async () => {
try {
  const admin = H.user('vr08admin', 'admin');
  const adminCk = H.sess(admin);
  const sales = H.user('vr08sales', 'sales');
  const salesCk = H.sess(sales);

  // ---------- ١) الاعتماد ----------
  const a = await makeSupplier('ok', '01070000001');
  ok(!!a.s && a.s.status === 'بانتظار المراجعة', '١) الطلب بيتسجل «بانتظار المراجعة»', a.s && a.s.status);
  const list = await H.call('GET', '/api/signups', { cookie: adminCk });
  ok(list.status === 200 && (list.json || []).some((x) => x.id === a.s.id), '٢) الإدارة بتشوف الطلب في قايمة المراجعة', list.status);
  const denied = await H.call('POST', '/api/signups/' + a.s.id + '/approve', { cookie: salesCk, body: { supplier_class: 'عام' } });
  ok(denied.status === 403, '٣) اللي مش مخوّل مايعتمدش (٤٠٣)', denied.status);
  const early = await H.call('POST', '/api/signups/' + a.s.id + '/approve', { cookie: adminCk, body: { supplier_class: 'عام' } });
  ok(early.status === 400, '٤) الاعتماد ومستنداته ناقصة = ٤٠٠ (الحارس شغال)', early.status + ' ' + String((early.json || {}).error || '').slice(0, 120));
  // الإدارة بتعتمد المستندات (الرفع + الاعتماد) وبعدها تعتمد الطلب
  const PDF = 'data:application/pdf;base64,' + Buffer.from('%PDF-1.4\n%%EOF\n').toString('base64');
  const userCk = null;
  for (const d of a.docs) {
    // رفع باسم المتقدم نفسه يحتاج جلسته؛ الهارنس بيحاكي الرفع بكتابة الصف مباشرة (نفس ما بيعمله مسار الرفع)
    D.db.prepare("UPDATE signup_docs SET stored='x.pdf', name='x.pdf', mime='application/pdf', size=10, uploaded_at=?, status='مرفوع' WHERE id=?").run(D.now(), d.id);
    await H.call('POST', '/api/signups/' + a.s.id + '/docs/' + d.id + '/approve', { cookie: adminCk, body: {} });
  }
  const ap = await H.call('POST', '/api/signups/' + a.s.id + '/approve', { cookie: adminCk, body: { supplier_class: 'عام' } });
  ok(ap.status === 200 && !!ap.json.ref, '٥) الاعتماد بعد اعتماد المستندات بيمشي ويرجّع كود السجل', ap.status + ' ' + JSON.stringify(ap.json || {}).slice(0, 120));
  const s1 = row('SELECT * FROM signups WHERE id=?', a.s.id);
  ok(s1.status === 'معتمد' && s1.decided_by === 'vr08admin', '٦) الطلب بقى «معتمد» باسم الموظف', s1.status + ' / ' + s1.decided_by);
  const u1 = row('SELECT * FROM users WHERE id=?', a.u.id);
  ok(u1.role !== 'applicant' && !!u1.party, '٧) الحساب اتحوّل من «متقدم» لحساب طرف شغّال', u1.role + ' / ' + u1.party);
  const audA = row("SELECT * FROM audit WHERE action='signup_approve' AND code=?", String(a.s.id));
  ok(!!audA, '٨) الاعتماد متسجل في سجل التدقيق', !!audA);
  const twice = await H.call('POST', '/api/signups/' + a.s.id + '/approve', { cookie: adminCk, body: { supplier_class: 'عام' } });
  ok(twice.status === 400 && /تم البت/.test(twice.json.error || ''), '٩) اعتماد تاني لنفس الطلب = ٤٠٠ «تم البت»', twice.status + ' ' + (twice.json && twice.json.error));

  // ---------- ٢) الرفض ----------
  const b = await makeSupplier('no', '01070000002');
  const noNote = await H.call('POST', '/api/signups/' + b.s.id + '/reject', { cookie: adminCk, body: {} });
  ok(noNote.status === 400 && /سبب/.test(noNote.json.error || ''), '١٠) رفض من غير سبب مكتوب = ٤٠٠', noNote.status + ' ' + (noNote.json && noNote.json.error));
  // جلسة للمتقدم قبل الرفض (نشوف إن الرفض بيقفلها)
  const tok = 'ev-rj-' + Math.random().toString(36).slice(2);
  H.ins('sessions', { token: tok, user_id: b.u.id, expires: Date.now() + 86400000 });
  const rj = await H.call('POST', '/api/signups/' + b.s.id + '/reject', { cookie: adminCk, body: { note: 'المستندات مش مطابقة' } });
  ok(rj.status === 200, '١١) الرفض بسبب مكتوب بيمشي', rj.status + ' ' + JSON.stringify(rj.json || {}).slice(0, 100));
  const s2 = row('SELECT * FROM signups WHERE id=?', b.s.id);
  const u2 = row('SELECT * FROM users WHERE id=?', b.u.id);
  ok(s2.status === 'مرفوض' && /مش مطابقة/.test(String(s2.reason || '')), '١٢) الطلب بقى «مرفوض» والسبب محفوظ', s2 && (s2.status + ' / ' + s2.reason));
  ok(!u2.active, '١٣) حساب المرفوض بيتوقف (active=0)', u2 && u2.active);
  const sessLeft = all('SELECT token FROM sessions WHERE user_id=?', b.u.id).length;
  ok(sessLeft === 0, '١٤) جلسات المرفوض اتقفلت', sessLeft);
  const audR = row("SELECT * FROM audit WHERE action='signup_reject' AND code=?", String(b.s.id));
  ok(!!audR, '١٥) الرفض متسجل في سجل التدقيق', !!audR);
  const appr = await H.call('POST', '/api/signups/' + b.s.id + '/approve', { cookie: adminCk, body: { supplier_class: 'عام' } });
  ok(appr.status === 400, '١٦) مايتعمدش طلب اترفض قبل كده (٤٠٠)', appr.status);
} catch (e) {
  ok(false, 'استثناء غير متوقع', e && e.stack || e);
}
H.done();
})();
