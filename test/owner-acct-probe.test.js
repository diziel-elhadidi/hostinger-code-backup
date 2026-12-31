'use strict';
// test/owner-acct-probe.test.js — «هل المالك يقدر يسجّل حساب استلام من الـAPI؟» (٣١ ديسمبر ٢٠٢٦)
// نداءات HTTP حقيقية على السيرفر: تسجيل الحساب من الأدمن، ثم الموافقة التانية من المالك، ثم القراءة.
const H = require('./_evharness').boot('owneracct');
const D = H.D;
let pass = 0, fail = 0;
const t = (l, f) => { try { f(); console.log('✓ ' + l); pass++; } catch (e) { console.log('✗ ' + l + ' — ' + e.message); fail++; } };
(async () => {
  H.ins('parties', { code: 'OW-PA', name: 'مالك حساب استلام', type: 'مالك فرد', status: 'نشط', approval: 'معتمد', client_class: 'فرد', phone: '01000007777', created_at: D.now() });
  const ADMIN = H.sess(H.user('adm_pa', 'admin'));
  const OW_ID = H.user('ow_pa', 'portal', { party: 'OW-PA' });
  try { D.db.prepare('UPDATE users SET prefs=? WHERE id=?').run(JSON.stringify({ member: true, owner: true, accounts: true }), OW_ID); D.bump(); } catch (e) {}
  const OWNER = H.sess(OW_ID);

  const before = await H.call('GET', '/api/owner-accounts', { cookie: ADMIN });
  console.log('  قبل: ' + JSON.stringify((before.json || {}).accounts || []).slice(0, 120));

  const post = await H.call('POST', '/api/owner-accounts', { cookie: ADMIN, body: { owner_code: 'OW-PA', label: 'حساب استلام QA', channel: 'bank', bank: 'بنك اختبار', account_no: 'QA-1230-TEST' } });
  console.log('  تسجيل: ' + post.status + ' ' + String(post.body || '').slice(0, 200));
  t('تسجيل الحساب من الـAPI = ٢٠٠ وبرجّع id', () => { if (post.status !== 200 || !(post.json || {}).id) throw new Error(post.status + ' ' + String(post.body).slice(0, 200)); });
  const id = (post.json || {}).id;

  const after = await H.call('GET', '/api/owner-accounts?owner=OW-PA', { cookie: ADMIN });
  const row = ((after.json || {}).accounts || []).find((x) => String(x.id) === String(id)) || null;
  t('الحساب بيظهر في القراءة بعد التسجيل', () => { if (!row) throw new Error(JSON.stringify((after.json || {}).accounts || []).slice(0, 200)); });
  t('الحساب بيتسجل مش مفعّل (active=0) لحد الموافقة التانية', () => { if (!row || Number(row.active) !== 0) throw new Error(JSON.stringify(row)); });

  const selfApprove = await H.call('POST', '/api/owner-accounts/' + id + '/approve2', { cookie: ADMIN });
  console.log('  موافقة الأدمن اللي سجّل: ' + selfApprove.status + ' ' + String(selfApprove.body || '').slice(0, 160));
  t('اللي سجّل الحساب مايعتمدوش بنفسه', () => { if (selfApprove.status === 200) throw new Error('عدّى — اعتماد ذاتي'); });

  const owApprove = await H.call('POST', '/api/owner-accounts/' + id + '/approve2', { cookie: OWNER });
  console.log('  موافقة المالك: ' + owApprove.status + ' ' + String(owApprove.body || '').slice(0, 160));
  // قرار main ٣١ ديسمبر: التفعيل شغل الإدارة — المالك مايعتمدش بنفسه (حماية من تحويل فلوسه لحساب تاني)
  t('الموافقة التانية من المالك = ٤٠٣ (التفعيل شغل الإدارة بقرار)', () => {
    if (owApprove.status !== 403) throw new Error('المالك قدر يعتمد حسابه: ' + owApprove.status);
    if (!/غير متاحة لنوع حسابك/.test(String(owApprove.body || ''))) throw new Error('رسالة غير متوقعة: ' + String(owApprove.body).slice(0, 160));
  });
  const fin = await H.call('GET', '/api/owner-accounts?owner=OW-PA', { cookie: ADMIN });
  const row2 = ((fin.json || {}).accounts || []).find((x) => String(x.id) === String(id)) || null;
  t('الحساب فضل مستني اعتماد الإدارة (active=0) — والواجهة بتقول كده للمالك', () => { if (!row2 || Number(row2.active) !== 0) throw new Error(JSON.stringify(row2)); });

  // الواجهة: المالك مايتعرضلوش زرار «موافقة تانية» — بيتقاله مستني اعتماد الإدارة
  { const fs2 = require('node:fs'); const path2 = require('node:path');
    const app = fs2.readFileSync(path2.join(__dirname, '..', 'public', 'app.js'), 'utf8');
    t('الواجهة: زرار «موافقة تانية» مش بيظهر لدور البوابة', () => {
      if (!/const can2 = !isPortalRole && canWrite && waiting2/.test(app)) throw new Error('الزرار لسه بيظهر للمالك');
    });
    t('الواجهة: المالك بيشوف «مستني اعتماد الإدارة»', () => {
      if (!/مستني اعتماد الإدارة/.test(app)) throw new Error('مفيش نص انتظار الاعتماد');
    }); }

  console.log('\nالنتيجة: نجح ' + pass + ' · فشل ' + fail);
  process.exit(fail ? 1 : 0);
})();
