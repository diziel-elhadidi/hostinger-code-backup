'use strict';
// ============================================================================
// ACCT-DELETE-LEAVES-USER — بند يمنع الإطلاق (قبل أول عميل حقيقي)
// محمد · تليجرام 264518733 · ٢٦ ديسمبر ٢٠٢٦ ٥:٠٠ م
//
// العيب: طلب حذف الحساب بيتعلّم «منفذ» و err فاضي، وصف المستخدم لسه في users
// (مثال برود: del_test_638770 · user_id 232 · طلب id 14 · ١٤ ديسمبر ٢٠٢٦).
// المطلوب: (١) الحذف يشيل أو يجهّل بيانات المستخدم الشخصية فعلًا مع الاحتفاظ بالقيود
//          والفواتير اللي القانون بيطلبها،
//          (٢) «منفذ» ما تتكتبش غير بعد التحقق إن الصف اتشال/اتجهّل،
//          (٣) أي فشل يتكتب في err.
//
// التيست بيفشل على 64f7cf41 (الأب) ويعدّي على الإصلاح.
// ============================================================================
const H = require('./_evharness').boot('acctdel-left');
const { ok, ins, db } = H;
const ADQ = require('../accountdel');

H.T.item = 'ACCT-DELETE-LEAVES-USER';

const PAST = new Date(Date.now() - 86400000).toISOString();
ADQ.ensure();

function req(userId, username) {
  return ins('account_delete_requests', {
    user_id: userId, username: username, party: '', status: 'بانتظار التنفيذ', note: 'تيست ACCT-DELETE-LEAVES-USER',
    at: PAST, due_at: PAST, verified_at: PAST, source: 'staff',
    appr1: 'admin', appr1_at: PAST, appr2: 'ops', appr2_at: PAST
  });
}
const reqRow = (id) => db.prepare('SELECT * FROM account_delete_requests WHERE id=?').get(id);
const uRow = (id) => db.prepare('SELECT * FROM users WHERE id=?').get(id);
const hasVal = (v) => v != null && String(v) !== '';
// «الصف لسه فيه بيانات شخصية» — نفس معنى التحقق المطلوب في البند، مكتوب هنا مستقل عن الكود.
const dirty = (u) => !!u && (
  hasVal(u.email) || hasVal(u.phone) || hasVal(u.hash) || hasVal(u.salt) ||
  hasVal(u.totp_secret) || hasVal(u.totp_recovery) || hasVal(u.google_sub) ||
  hasVal(u.party) || hasVal(u.employee) ||
  (hasVal(u.name) && String(u.name).trim().charAt(0) !== '[') ||
  !/^deleted-\d+$/.test(String(u.username || '')) ||
  Number(u.active) !== 0
);

// ---------- ١) حساب طرف عادي: الصف بيتجهّل فعلًا، والفاتورة والطرف بيفضلوا ----------
{
  ins('parties', { code: 'P-ACCT-1', name: 'عميل حذف اختبار', type: 'عميل مباشر', phone: '01000000009', status: 'نشط' });
  const cid = ins('users', {
    username: 'acct-del-client', name: 'عميل حذف اختبار', role: 'portal', party: 'P-ACCT-1',
    salt: 'salt-x', hash: 'hash-x', active: 1, email: 'client@example.test', phone: '01000000009'
  });
  ins('invoices', { invoice_no: 'INV-ACCT-1', party_code: 'P-ACCT-1', party_name: 'عميل حذف اختبار', issue_date: PAST, status: 'مسددة', total: 5000, created_at: PAST });

  const rid = req(cid, 'acct-del-client');
  const out = ADQ.executeOne(reqRow(rid), 'admin', {});
  const u = uRow(cid);
  const r = reqRow(rid);
  const inv = db.prepare("SELECT COUNT(*) c FROM invoices WHERE invoice_no='INV-ACCT-1'").get().c;
  const party = db.prepare("SELECT * FROM parties WHERE code='P-ACCT-1'").get();

  ok('حساب عادي: التنفيذ نجح', out && out.ok === true, JSON.stringify(out));
  ok('حساب عادي: صف المستخدم اتجهّل (يوزر deleted-<id> · إيميل/موبايل/هاش مقفولين · active=0)', !!u && !dirty(u), JSON.stringify(u));
  ok('حساب عادي: «منفذ» مكتوبة و err فاضي بعد التحقق', !!r.executed_at && String(r.err || '') === '', JSON.stringify({ executed_at: r.executed_at, err: r.err }));
  ok('حساب عادي: صف الطرف فضل والاسم اتعمّى', !!party && String(party.name || '').trim().charAt(0) === '[', JSON.stringify(party && { name: party.name, status: party.status }));
  ok('حساب عادي: الفاتورة فضلت زي ما هي (احتفاظ قانوني)', inv === 1, inv);
  const again = ADQ.executeOne(reqRow(rid), 'admin', {});
  ok('حساب عادي: تنفيذ تاني لنفس الطلب ما بيكررش التنفيذ', again && again.ok === false && /already executed/.test(String(again.why)), JSON.stringify(again));
}

// ---------- ٢) بيانات شخصية لسه متعلقة بالحساب بعد «منفذ» ----------
// أكواد استرجاع الـ2FA (هاش + IP) صفوف في user_recovery_codes بمفتاح user_id. الحذف كان بيمسح
// totp_recovery من users وبيسيب الجدول ده — يعني أسرار الحساب عايشة والطلب «منفذ» و err فاضي.
{
  const cid = ins('users', {
    username: 'acct-del-2fa', name: 'حساب بأكواد استرجاع', role: 'operations',
    salt: 'salt-y', hash: 'hash-y', active: 1, email: 'twofa@example.test', phone: '01000000002'
  });
  for (let i = 1; i <= 3; i++) ins('user_recovery_codes', { user_id: cid, hash: 'rc-hash-' + i, salt: 'rc-salt-' + i, batch: 'b1', created_at: PAST, used_ip: '10.0.0.' + i });

  const rid = req(cid, 'acct-del-2fa');
  ADQ.executeOne(reqRow(rid), 'admin', {});
  const r = reqRow(rid);
  const left = db.prepare('SELECT COUNT(*) c FROM user_recovery_codes WHERE user_id=?').get(cid).c;

  ok('أكواد استرجاع الـ2FA: مفيش صف متعلق بالحساب بعد الحذف', left === 0, left);
  ok('أكواد استرجاع الـ2FA: مفيش «منفذ» وفيه بيانات شخصية لسه', !(r.executed_at && left > 0), JSON.stringify({ executed_at: r.executed_at, left, err: r.err }));
  ok('أكواد استرجاع الـ2FA: إما «منفذ» بعد تنضيف حقيقي، أو الحالة واقفة و err فيه السبب',
    (!!r.executed_at && left === 0 && String(r.err || '') === '') || (!r.executed_at && String(r.err || '') !== ''),
    JSON.stringify({ executed_at: r.executed_at, left, err: r.err }));
}

// ---------- ٣) التنضيف نفسه فشل: مفيش «منفذ» و err مكتوب ----------
{
  const blockedId = H.user('acct-del-blocked', 'operations');
  const rid = req(blockedId, 'acct-del-blocked');
  db.exec("CREATE TRIGGER users_block_upd_1226 BEFORE UPDATE ON users WHEN OLD.id=" + blockedId + " BEGIN SELECT RAISE(ABORT,'blocked for test'); END;");
  let out = null, threw = null;
  try { out = ADQ.executeOne(reqRow(rid), 'admin', {}); } catch (e) { threw = e; }
  db.exec('DROP TRIGGER IF EXISTS users_block_upd_1226');
  const r = reqRow(rid);
  const u = uRow(blockedId);

  ok('فشل التنضيف: التنفيذ ما رجعش نجاح', threw !== null || !(out && out.ok === true), JSON.stringify({ threw: threw && threw.message, out: out && out.ok }));
  ok('فشل التنضيف: «منفذ» ما اتكتبتش', !r.executed_at, JSON.stringify({ executed_at: r.executed_at, status: r.status }));
  ok('فشل التنضيف: err مكتوب فيه السبب', String(r.err || '') !== '', JSON.stringify({ err: r.err }));
  ok('فشل التنضيف: صف المستخدم ما اتلمسش (rollback كامل)', !!u && dirty(u), JSON.stringify(u && { username: u.username, active: u.active }));
}

H.done('ACCT-DELETE-LEAVES-USER');
