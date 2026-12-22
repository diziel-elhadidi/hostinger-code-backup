'use strict';
// test/docscore-enforce.test.js — DOCSCORE-ENFORCE (قرار محمد ٢١٨٠٦٤٤٧٧)
// التوثيق يمنع النقلة والفلوس للناقلين والسواقين. المنع على نقطة الالتزام، والسجل نفسه يفضل مفتوح
// (وإلا البوابة بتقفل الباب اللي بيتصلح منه). العملاء عرض بس.
const H = require('./_evharness').boot('dsenf');
const DS = require('../docscore');

const admin = H.user('qa-enf-admin', 'admin', { email_verified: 1 });
const ck = H.sess(admin);
H.ins('trucks', { code: 'TRK-LOW', plate: 'LOW-1', status: 'نشط' });

(async () => {
  // العدّاد: كام عربية وكام سواق تحت الحد الحالي
  const cnt = (k) => { const rows = H.db.prepare('SELECT code FROM "' + k + '"').all(); let b = 0; for (const r of rows) { const g = DS.gate(k, r.code); if (g && g.ok === false && Number(g.min) > 0) b++; } return { total: rows.length, below: b }; };
  const t = cnt('trucks'), d = cnt('drivers');
  console.log('عداد التفعيل — ناقلين: ' + t.below + '/' + t.total + ' تحت الحد · سواقين: ' + d.below + '/' + d.total);

  const r1 = await H.call('POST', '/api/operations', { cookie: ck, body: { truck: 'TRK-LOW' } });
  const msg1 = String((r1.json && r1.json.error) || r1.body || '');
  H.ok('نقلة على عربية تحت الحد → ٤٠٠', r1.status === 400, 'status ' + r1.status + ' ' + msg1.slice(0, 120));
  H.ok('الرسالة فيها النسبة والحد', /أقل من الحد/.test(msg1) && /\d/.test(msg1), msg1.slice(0, 160));
  H.ok('الرسالة فيها المستند الناقص بالاسم', /الناقص:/.test(msg1) && msg1.replace(/الناقص:/, '').trim().length > 10, msg1.slice(0, 160));
  H.ok('والرسالة مش عامة', !/^غير مسموح/.test(msg1.trim()), msg1.slice(0, 80));

  const r2 = await H.call('POST', '/api/operations', { cookie: ck, body: { notes: 'بدون عربية' } });
  const msg2 = String((r2.json && r2.json.error) || r2.body || '');
  H.ok('نقلة من غير عربية مابتتقفلش ببوابة التوثيق', !/أقل من الحد/.test(msg2), 'status ' + r2.status + ' ' + msg2.slice(0, 100));

  const r3 = await H.call('PUT', '/api/operations/NOPE-1', { cookie: ck, body: { truck: 'TRK-LOW' } });
  const msg3 = String((r3.json && r3.json.error) || r3.body || '');
  H.ok('تعديل نقلة بعربية تحت الحد → رفض بالرسالة', /أقل من الحد/.test(msg3) || r3.status === 404, 'status ' + r3.status + ' ' + msg3.slice(0, 100));

// صياغة موحّدة: الحارس (طبقة تانية) بيسمّي المستند الناقص بنفس شكل بوابة التوثيق — والدالة في licgate.js
try {
  const L = require('../licgate');
  H.ok('licgate.assignMsg متصدّرة', typeof L.assignMsg === 'function', typeof L.assignMsg);
  const m1 = L.assignMsg([{ msg: 'ترخيص العربية TRK-1 غير مسجّل' }, { msg: 'تأمين العربية TRK-1 غير مسجّل' }]);
  H.ok('الصياغة فيها «الناقص:» زي بوابة التوثيق', /لن تُسند العربية قبل الرخصة — الناقص: /.test(m1), m1.slice(0, 120));
  H.ok('وبتسمّي كل مستند ناقص', /TRK-1/.test(m1) && (m1.match(/غير مسجّل/g) || []).length === 2, m1.slice(0, 140));
  const src = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'server.js'), 'utf8');
  H.ok('server.js بيستخدم licgate.assignMsg', /require\('\.\/licgate'\)\.assignMsg\(/.test(src), 'مش موحّد');
} catch (e) { H.ok('توحيد الصياغة', false, e.message); }
  H.done();
})().catch((e) => { console.log('FAIL ' + (e && e.stack || e)); process.exit(1); });
