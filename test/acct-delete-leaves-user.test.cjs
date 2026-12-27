'use strict';
// ACCT-DELETE-LEAVES-USER: تنفيذ حذف الحساب لازم يشيل صف المستخدم من users
const N = require('./_named')('ACCT-DELETE-LEAVES-USER');
const H = require('./_evharness').boot('acctdel');
(async () => {
  const one = (sql, ...a) => H.D.db.prepare(sql).get(...a);
  H.ins('parties', { code: 'CD-AD1', name: 'عميل حذف', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', client_class: 'فرد' });
  const targetId = H.user('acct_del_target', 'client', { party: 'CD-AD1' });
  N.ok(one('SELECT COUNT(*) c FROM users WHERE id=?', targetId).c === 1, 'فيكستشر المستخدم موجود بالقراءة', targetId);
  N.ok(one('SELECT COUNT(*) c FROM parties WHERE code=?', 'CD-AD1').c === 1, 'فيكستشر الطرف موجود بالقراءة');
  H.user('mgr_one', 'admin'); H.user('mgr_two', 'admin');
  const adminId = H.user('acct_del_admin', 'admin');
  const id = H.ins('account_delete_requests', {
    user_id: targetId, username: 'acct_del_target', party: 'CD-AD1', status: 'بانتظار',
    at: new Date().toISOString(), due_at: '2020-01-01T00:00:00.000Z', source: 'self',
    appr1: 'mgr_one', appr2: 'mgr_two',
  });
  N.ok(one('SELECT COUNT(*) c FROM account_delete_requests WHERE id=?', id).c === 1, 'فيكستشر طلب الحذف موجود بالقراءة', id);
  const ck = H.sess(adminId);
  const r = await H.call('POST', '/api/account-deletion/execute', { cookie: ck, body: { id }, headers: { 'content-type': 'application/json', 'content-length': String(Buffer.byteLength(JSON.stringify({ id }))) } });
  console.log('EXEC ' + r.status + ' ' + String(r.body || '').slice(0, 200));
  N.ok(r.status === 200, 'تنفيذ الحذف رجع ٢٠٠', r.status + ' ' + String(r.body || '').slice(0, 200));
  const row = one('SELECT id,username,name,email,party,active FROM users WHERE id=?', targetId) || {};
  console.log('USERROW ' + JSON.stringify(row));
  N.ok(/^deleted-/.test(String(row.username || '')), 'اسم المستخدم اتحوّل لصيغة محذوفة', row.username);
  N.ok(row.email == null && row.party == null, 'الإيميل والطرف اتفكّوا', { email: row.email, party: row.party });
  N.ok(Number(row.active) === 0, 'الحساب اتقفل', row.active);
  const req = one('SELECT status FROM account_delete_requests WHERE id=?', id) || {};
  console.log('REQSTATUS ' + req.status);
  N.ok(String(req.status || '') === 'منفذ', 'الطلب اتسجل منفذ', req.status);
  N.done();
})();
