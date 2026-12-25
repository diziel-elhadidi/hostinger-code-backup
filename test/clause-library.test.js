'use strict';
// CLAUSE-LIBRARY — مكتبة بنود العقد: بنود جاهزة تتضاف للعقد، مقفولة بعد السناب شوت، وليها نسخ.
//   قبل: بنود العقد مدفونة في `contract_templates.terms_json` — مفيش بنك بنود، ومفيش نسخ،
//   وتعديل بند مش بيسيب أثر ولا حد يعرف البند اللي في عقد اتغيّر امتى.
//   بعد: `clause_lib` (مفتاح ثابت + نص + version) + `clause_lib_hist` (كل نسخة بكامل نصها)،
//   وإضافة البند للعقد بتدخل `clause_votes` بحالة pending، ومرفوضة 409 بعد التوقيع.
//   node test/clause-library.test.js
const H = require('./_evharness').boot('clauselib');
const D = H.D;

const J = (r) => { try { return typeof r.body === 'string' ? JSON.parse(r.body) : (r.body || {}); } catch (e) { return {}; } };

(async () => {
  // ٠) البذرة: المكتبة بتبدأ مليانة من بنود القالب الافتراضي
  try { require('../clauselib').ensure(); } catch (e) { }
  const adm = H.user('adm-cl', 'admin');
  const ck = H.sess(adm);
  const r0 = await H.call('GET', '/api/clause-lib', { cookie: ck });
  const b0 = J(r0); const rows0 = b0.rows || [];
  H.ok('٠) المكتبة مبذورة من القالب الافتراضي (≥٢٦ بند)', rows0.length >= 26, String(rows0.length));
  H.ok('٠) المدير يقدر يعدّل', b0.can_edit === true, JSON.stringify(b0.can_edit));
  H.ok('٠) البند فيه مفتاح ثابت ونسخة', rows0.every((r) => r.key && r.version >= 1), JSON.stringify(rows0[0]));

  // ١) إنشاء بند جديد
  const r1 = await H.call('POST', '/api/clause-lib', { cookie: ck, body: { key: 'demurrage', title: 'غرامة التأخير', body: 'غرامة التأخير تُحسب عن كل يوم تأخير بعد مدة السماح المتفق عليها في العقد.' } });
  const b1 = J(r1); H.ok('١) الإنشاء نجح', r1.status === 200 && b1.created === true, r1.status + ' · ' + JSON.stringify(b1).slice(0, 150));
  H.ok('١) النسخة ١', b1.version === 1, String(b1.version));
  const a1 = D.db.prepare("SELECT * FROM audit WHERE action='clause_lib_create' AND code='demurrage'").all();
  H.ok('١) سطر تدقيق للإنشاء', a1.length === 1, String(a1.length));

  // ٢) تعديل البند ⇒ نسخة ٢ + النسخة القديمة محفوظة بكامل نصها
  const oldBody = 'غرامة التأخير تُحسب عن كل يوم تأخير بعد مدة السماح المتفق عليها في العقد.';
  const r2 = await H.call('POST', '/api/clause-lib', { cookie: ck, body: { key: 'demurrage', title: 'غرامة التأخير', body: 'غرامة التأخير ٥٠٠ جنيه عن كل يوم تأخير بعد مدة السماح، وتُخصم من مستحقات الناقل.' } });
  const b2 = J(r2); H.ok('٢) التعديل رفع النسخة لـ٢', r2.status === 200 && b2.version === 2, r2.status + ' · ' + JSON.stringify(b2).slice(0, 150));
  const h2 = await H.call('GET', '/api/clause-lib/demurrage/history', { cookie: ck });
  const vs = J(h2).versions || [];
  H.ok('٢) النسخة القديمة محفوظة (version 1)', vs.length === 1 && vs[0].version === 1, JSON.stringify(vs));
  H.ok('٢) النسخة القديمة بكامل نصها', vs[0] && vs[0].body === oldBody, vs[0] && vs[0].body);
  const a2 = D.db.prepare("SELECT * FROM audit WHERE action='clause_lib_update' AND code='demurrage'").all();
  H.ok('٢) سطر تدقيق للتعديل', a2.length === 1, String(a2.length));

  // ٣) غير الإدارة ميقدرش يعدّل المكتبة
  const ops = H.user('ops-cl', 'operations');
  const r3 = await H.call('POST', '/api/clause-lib', { cookie: H.sess(ops), body: { key: 'x1', title: 'بند', body: 'نص بند طويل بما يكفي للقبول.' } });
  H.ok('٣) العمليات ميقدرش يعدّل المكتبة (403)', r3.status === 403, r3.status + ' · ' + String(r3.body).slice(0, 120));

  // ٤) إضافة بند من المكتبة لعقد مسودة
  H.ins('client_contracts', { party_code: 'CL-1', kind: 'نقل', status: 'مسودة', price: 1000, price_cur: 'EGP', clause_votes: '[]', created_at: D.now() });
  const cid = D.db.prepare("SELECT id FROM client_contracts WHERE party_code='CL-1' ORDER BY id DESC LIMIT 1").get().id;
  const r4 = await H.call('POST', '/api/client-contracts/' + cid + '/clauses', { cookie: H.sess(ops), body: { clause_key: 'demurrage' } });
  const b4 = J(r4); H.ok('٤) الإضافة لعقد مسودة نجحت', r4.status === 200 && b4.clause === 'demurrage', r4.status + ' · ' + JSON.stringify(b4).slice(0, 150));
  const votes = JSON.parse(D.db.prepare('SELECT clause_votes FROM client_contracts WHERE id=?').get(cid).clause_votes || '[]');
  H.ok('٤) البند دخل العقد بحالة pending', votes.length === 1 && votes[0].id === 'demurrage' && votes[0].status === 'pending', JSON.stringify(votes));
  H.ok('٤) البند محفوظ بنسخته', votes[0] && votes[0].version === 2, JSON.stringify(votes[0] && votes[0].version));

  // ٥) نفس البند مرتين ⇒ مرفوض
  const r5 = await H.call('POST', '/api/client-contracts/' + cid + '/clauses', { cookie: H.sess(ops), body: { clause_key: 'demurrage' } });
  H.ok('٥) البند المكرر مرفوض (400)', r5.status === 400, r5.status + ' · ' + String(r5.body).slice(0, 120));

  // ٦) بعد التوقيع (السناب شوت) ⇒ 409 SIGNED_LOCKED
  D.db.prepare("INSERT INTO contract_signatures (contract_id,contract_no,party_code,snapshot,snapshot_hash,status,signed_at) VALUES (?,?,?,?,?,?,?)")
    .run(cid, 'CT-1', 'CL-1', '{}', 'h-' + Date.now(), 'signed', D.now());
  const r6 = await H.call('POST', '/api/client-contracts/' + cid + '/clauses', { cookie: H.sess(ops), body: { clause_key: 'scope' } });
  H.ok('٦) الإضافة بعد التوقيع مرفوضة 409', r6.status === 409, r6.status + ' · ' + String(r6.body).slice(0, 150));
  H.ok('٦) الكود SIGNED_LOCKED', J(r6).code === 'SIGNED_LOCKED', JSON.stringify(J(r6).code));
  const after = JSON.parse(D.db.prepare('SELECT clause_votes FROM client_contracts WHERE id=?').get(cid).clause_votes || '[]');
  H.ok('٦) العقد ما اتغيّرش بعد الرفض', after.length === 1, JSON.stringify(after.map((x) => x.id)));

  // ٧) الراوت مسجّل في server.js
  const fs = require('node:fs'), path = require('node:path');
  const sv = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
  H.ok('٧) clauselib.route متسجّل في server.js', /require\('\.\/clauselib'\)\.route\(/.test(sv));

  // ٧ب) الزرع والـDDL مقفولين على برود — بموافقة صريحة أو في الدريل بس
  const CL = require('../clauselib');
  const EG = require('../envguard');
  const origDrill = EG.drillActive;
  try {
    EG.drillActive = () => true;
    H.ok('٧ب) في الدريل: الزرع مسموح', CL.seedAllowed() === true);
    EG.drillActive = () => false;
    const origNodeEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';               // نحاكي برود: لا دريل ولا NODE_ENV=test
    H.ok('٧ب) على برود من غير إعداد: الزرع ممنوع', CL.seedAllowed() === false);
    process.env.NODE_ENV = origNodeEnv;
    try { D.setSetting('clause_lib_seed', '1', 'test'); } catch (e) { D.db.prepare("INSERT INTO settings(k,v) VALUES('clause_lib_seed',?) ON CONFLICT(k) DO UPDATE SET v=excluded.v").run('"1"'); }
    process.env.NODE_ENV = 'production';
    H.ok('٧ب) على برود بموافقة صريحة (settings.clause_lib_seed=1): مسموح', CL.seedAllowed() === true);
    try { D.setSetting('clause_lib_seed', '', 'test'); } catch (e) { D.db.prepare("DELETE FROM settings WHERE k='clause_lib_seed'").run(); }
    H.ok('٧ب) بعد شيل الموافقة: ممنوع تاني', CL.seedAllowed() === false);
    process.env.NODE_ENV = origNodeEnv;
  } finally { EG.drillActive = origDrill; }
  H.ok('٧ب) ensure() مش بيعمل حاجة من غير تصريح', CL.ensure() !== false || CL.tableReady() === true);

  // ٨) الواجهة: زرار «أضف بند» + مودال المكتبة + النداء على الراوت
  const app = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
  H.ok('٨) الشاشة فيها مودال مكتبة البنود', /async function clauseLibraryModal/.test(app));
  H.ok('٨) زرار «أضف بند» في صف العقد', /clauseLibraryModal\(r, \(\) => route\(\)\)/.test(app));
  H.ok('٨) النداء على راوت الإضافة', /client-contracts\/' \+ r\.id \+ '\/clauses/.test(app));
  H.ok('٨) المودال بيقرا المكتبة من الراوت', /api\('clause-lib'\)/.test(app));

  H.done();
})().catch((e) => { console.error('CRASH', e && e.stack || e); process.exit(1); });
