'use strict';
// test/ACCOUNT-PENDING-BLOCKS-FIRST-ORDER-SILENTLY.named.test.cjs
//   العيب: حساب عميل معلّق (سجّل من غير إيميل · التسجيل «بانتظار المراجعة») الإرسال بيتم رفضه بصمت.
//   المطلوب: رفض **بسبب مكتوب** يوصله، مش ٢٠٠ ومش سكوت.
//   التيست ده تشغيل حقيقي على السيرفر (هارنس): عميل معلّق بيبعت طلب فعلًا.
const fs = require('fs'), path = require('path');
const H = require('./_evharness').boot('pendorder');
const D = require('../db');
const OB = require('../onboard');

(async () => {
  const P = 'CL-PEND-ORDER';
  H.ins('parties', { code: P, name: 'عميل معلق', type: 'عميل', status: 'نشط', approval: 'بانتظار الموافقة', phone: '01000000997', client_class: 'شركة' });
  const uid = H.user('clpendorder', 'portal', { party: P });
  D.db.prepare("UPDATE users SET email='' WHERE id=?").run(uid);
  D.db.prepare("INSERT INTO signups(user_id,phone,name,kind,status,created_at) VALUES(?,?,?,?,?,?)").run(uid, '01000000997', 'عميل معلق', 'client', 'بانتظار المراجعة', D.now());

  H.ok('ACCOUNT-PENDING · الحارس شايف الحساب معلّق', OB.needsApprovalBeforeOrder({ id: uid, role: 'portal' }) === true);

  const r = await H.call('POST', '/api/portal/requests', { cookie: H.sess(uid), body: { from_place: 'القاهرة', to_place: 'الجيزة', tons: 10, cargo: 'بضاعة' } });
  const msg = String((r.json && (r.json.error || r.json.message)) || r.body || '');
  H.ok('ACCOUNT-PENDING · الإرسال مرفوض بـ٤٠٠ مش ٢٠٠', r.status === 400, r.status);
  H.ok('ACCOUNT-PENDING · الرفض فيه سبب مكتوب للعميل', /اعتماد الشركة/.test(msg) && msg.length > 30, msg.slice(0, 120));
  H.ok('ACCOUNT-PENDING · مفيش طلب اتسجل', (() => { try { return D.db.prepare("SELECT COUNT(*) c FROM offers WHERE client=?").get(P).c === 0; } catch (e) { return true; } })());

  // بعد الاعتماد الحارس بيقفل
  D.db.prepare("UPDATE signups SET status='معتمد' WHERE user_id=?").run(uid);
  H.ok('ACCOUNT-PENDING · بعد الاعتماد الحارس بيقفل', OB.needsApprovalBeforeOrder({ id: uid, role: 'portal' }) === false);

  // والواجهة: أي رفض في إرسال الطلب بيطلع توست — مش سطر مخفي جوه خطوة مش معروضة
  const app = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
  H.ok('ACCOUNT-PENDING · شاشة الطلب بتطلع رسالة الرفض في توست', /catch \(e\) \{ const _m = dzSilent\(e\) \? '' : tr\(e\.message \|\| ''\); err\.textContent = _m; if \(_m\) toast\(_m, true\); \}/.test(app));

  H.done();
})();
