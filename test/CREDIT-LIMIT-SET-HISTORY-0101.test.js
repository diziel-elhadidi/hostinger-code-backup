'use strict';
// CREDIT-LIMIT-SET-HISTORY — شاشة حدود الائتمان: تعديل الحد من الشاشة + سجل كل تغيير
// (CREDIT-LIMIT-PER-CLIENT-DEFAULT-ZERO · قرار محمد: الافتراضي صفر، والرفع للشركات الموثوقة بس،
//  وديزل مش بتموّل. التعديل من مدير النظام بس، وكل تغيير بيتسجل: مين · إمتى · من كام لكام.)
const H = require('./_evharness').boot('crlset');

(async () => {
  const D = require('../db');
  H.ins('parties', { code: 'CL-NEW', name: 'عميل جديد', type: 'عميل مباشر', kind: 'client', status: 'نشط' });
  H.ins('parties', { code: 'CL-TRUST', name: 'شركة موثوقة', type: 'عميل مباشر', kind: 'client', status: 'نشط', credit_limit: 40000, credit_days: 30 });
  H.ins('parties', { code: 'CL-NODAYS', name: 'عميل بحد من غير أيام', type: 'عميل مباشر', kind: 'client', status: 'نشط', credit_limit: 20000 });

  const admin = H.user('qa-crl-admin', 'admin', { email_verified: 1 });
  const ops = H.user('qa-crl-ops', 'operations', { email_verified: 1 });
  const ckA = H.sess(admin), ckO = H.sess(ops);
  const rowOf = (code) => D.db.prepare('SELECT code, credit_limit, credit_days FROM parties WHERE code=?').get(code) || {};
  const auditOf = (code) => D.db.prepare("SELECT at, user, action, detail FROM audit WHERE entity='parties' AND code=? AND action IN ('credit_change','credit_limit_set') ORDER BY id DESC").all(code);

  // ١) الافتراضي صفر: عميل جديد = بدون حد
  const r0 = await H.call('GET', '/api/credit-limits', { cookie: ckA });
  const row0 = ((r0.json || {}).rows || []).find((x) => x.code === 'CL-NEW') || {};
  H.ok(Number(row0.limit) === 0 && row0.status === 'بدون حد', '١) العميل الجديد افتراضي صفر', JSON.stringify(row0).slice(0, 140));

  // ٢) غير الأدمن ممنوع يعدّل الحد، والقيمة ما بتتغيّرش
  const r1 = await H.call('POST', '/api/credit-limits/set', { cookie: ckO, body: { client: 'CL-NEW', limit: 9000 } });
  H.ok(r1.status === 403, '٢) غير الأدمن ممنوع (٤٠٣)', r1.status + ' ' + String((r1.json || {}).error || '').slice(0, 80));
  H.ok(Number(rowOf('CL-NEW').credit_limit || 0) === 0, '٢-ب) الحد ما اتغيّرش بعد الرفض', rowOf('CL-NEW').credit_limit);

  // ٣) الأدمن يفتح الحد → يتخزن ويتسجل من كام لكام
  const r2 = await H.call('POST', '/api/credit-limits/set', { cookie: ckA, body: { client: 'CL-NEW', limit: 75000, days: 30, note: 'سجل تجاري وبطاقة ضريبية موثقين' } });
  H.ok(r2.status === 200 && Number(r2.json.after) === 75000, '٣) الأدمن بيحدد الحد (٧٥٠٠٠)', r2.status + ' ' + JSON.stringify(r2.json || {}).slice(0, 120));
  H.ok(Number(rowOf('CL-NEW').credit_limit) === 75000 && Number(rowOf('CL-NEW').credit_days) === 30, '٣-ب) الحد والأيام اتخزنوا', JSON.stringify(rowOf('CL-NEW')));
  const rows1 = auditOf('CL-NEW').map((r) => ({ u: r.user, d: JSON.parse(r.detail || '{}') }));
  const lim1 = rows1.find((x) => x.d.field === 'credit_limit');
  const day1 = rows1.find((x) => x.d.field === 'credit_days');
  H.ok(!!lim1 && Number(lim1.d.from) === 0 && Number(lim1.d.to) === 75000 && lim1.u === 'qa-crl-admin',
    '٣-ج) سطر تدقيق الحد: مين · من ٠ لـ٧٥٠٠٠', JSON.stringify(rows1).slice(0, 200));
  H.ok(!!day1 && Number(day1.d.from) === 0 && Number(day1.d.to) === 30, '٣-د) سطر تدقيق أيام السداد: ٠ ← ٣٠', JSON.stringify(day1 || {}).slice(0, 140));

  // ٤) تغيير تاني → السجل فيه الاتنين، الأحدث الأول
  await H.call('POST', '/api/credit-limits/set', { cookie: ckA, body: { client: 'CL-NEW', limit: 20000, note: 'خفض بعد تأخر سداد' } });
  const hist = await H.call('GET', '/api/credit-limits/history?client=CL-NEW', { cookie: ckA });
  const hs = (hist.json || {}).rows || [];
  H.ok(hist.status === 200 && hs.length === 3, '٤) السجل فيه كل التغييرات (٣: حد + أيام + الحد التاني)', hist.status + ' n=' + hs.length);
  H.ok(hs[0] && Number(hs[0].from) === 75000 && Number(hs[0].to) === 20000 && hs[0].by === 'qa-crl-admin' && String(hs[0].at || '').length >= 10,
    '٤-ب) الأحدث الأول: ٧٥٠٠٠ ← ٢٠٠٠٠ بمين وامتى', JSON.stringify(hs[0] || {}).slice(0, 160));
  H.ok(hs[0] && hs[0].note === 'خفض بعد تأخر سداد', '٤-ج) سبب التغيير متسجل', hs[0] && hs[0].note);

  // ٥) قيمة غلط = ٤٠٠ والحد ما بيتغيّرش
  const bad = await H.call('POST', '/api/credit-limits/set', { cookie: ckA, body: { client: 'CL-NEW', limit: -5 } });
  H.ok(bad.status === 400, '٥) حد سالب مرفوض (٤٠٠)', bad.status);
  H.ok(Number(rowOf('CL-NEW').credit_limit) === 20000, '٥-ب) الحد فضل ٢٠٠٠٠', rowOf('CL-NEW').credit_limit);

  // ٦) القايمة نفسها لسه قراءة بس (أي كتابة على المسار القديم ٤٠٠)
  const ro = await H.call('POST', '/api/credit-limits', { cookie: ckA, body: { client: 'CL-NEW', limit: 1 } });
  H.ok(ro.status === 400, '٦) المسار القديم قراءة بس (٤٠٠)', ro.status);

  // ٧) البوابة: حد ٢٠٠٠٠ وطلب ٢٥٠٠٠ بالأجل = منع على مسار النقلة/العرض · وكاش بيعدّي
  const CG = require('../credit-gate');
  const C = require('../collect');
  const credit = CG.evaluate('CL-NODAYS', 25000, { payTerms: 'آجل ٣٠ يوم' });
  H.ok(credit && credit.over === true && Number(credit.limit) === 20000 && Number(credit.after) === 25000,
    '٧) فوق الحد: over=true · الحد ٢٠٠٠٠ · بعده ٢٥٠٠٠', JSON.stringify(credit || {}).slice(0, 160));
  const blocked = C.blockReason('CL-NODAYS', 25000, { payTerms: 'آجل ٣٠ يوم' });
  H.ok(blocked && blocked.blocked === true && String(blocked.why || '').length > 5, '٧-ب) بوابة الائتمان بتمنع النقلة فوق الحد', JSON.stringify(blocked || {}).slice(0, 200));
  // قرار مسجّل (٢٥ ديسمبر): عميل له أيام سداد متفق عليها ⇒ سطر معلومة، مش وقف. مسجّل هنا صريح عشان
  // يفضل ظاهر ومش يتغيّر بالسكوت — لو محمد قرر إنه يوقف برضه، البوابة تتعدّل مع تعديل التيست.
  const info = C.blockReason('CL-NEW', 25000, { payTerms: 'آجل ٣٠ يوم' });
  H.ok(info && info.blocked === false && info.kind === 'info', '٧-هـ) عميل بأيام سداد متفق عليها: معلومة مش وقف (قرار ٢٥ ديسمبر)', JSON.stringify(info || {}).slice(0, 160));
  const cashB = C.blockReason('CL-NODAYS', 25000, { payTerms: 'كاش' });
  H.ok(cashB && cashB.blocked === false, '٧-ج) نفس الطلب كاش = مسموح', JSON.stringify(cashB || {}).slice(0, 140));
  const srvSrc = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'server.js'), 'utf8');
  H.ok(/_blk && _blk\.blocked/.test(srvSrc), '٧-د) مسار النقلة (server.js creditGate) بيقرا blockReason — قاعدة واحدة مع العرض', '');

  // ٨) المديونية اللي الشاشة بتعرضها = رقم البوابة نفسه
  const debt = CG.debtOf('CL-NEW');
  const listRow = ((await H.call('GET', '/api/credit-limits', { cookie: ckA })).json.rows || []).find((x) => x.code === 'CL-NEW') || {};
  H.ok(debt && Number(listRow.owing) === Number(debt.open) && listRow.debt_source === 'gate',
    '٨) المديونية المعروضة = حساب البوابة', JSON.stringify({ owing: listRow.owing, gate: debt && debt.open, src: listRow.debt_source }));

  H.done();
})().catch((e) => { console.log('CRASH ' + (e && e.stack || e)); process.exit(1); });
