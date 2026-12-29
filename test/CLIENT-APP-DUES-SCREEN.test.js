'use strict';
// CLIENT-APP-DUES-SCREEN — شاشة المستحقات: الراوت شغال وبيرجّع المستحقات والملخص، وبيمنع اللي مش من حقه
const N = require('./_named')('CLIENT-APP-DUES-SCREEN');
const H = require('./_evharness').boot('dues');
const PARTY = 'CD-DUES1';
H.ins('parties', { code: PARTY, name: 'شركة العميل', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', client_class: 'شركة', credit_limit: 500000, credit_days: 30 });
const CK = H.sess(H.user('u_dues_client', 'portal', { party: PARTY, perms: JSON.stringify({ owner: true, accounts: true }) }));
const CKNO = H.sess(H.user('u_dues_noperm', 'portal', { party: PARTY, perms: JSON.stringify({ owner: false, accounts: false }) }));
H.D.bump();

(async () => {
  let r = await H.call('GET', '/api/portal/dues', { cookie: CK });
  N.ok(r.status === 200, 'شاشة المستحقات ⇒ ٢٠٠', r.status + ' ' + String(r.body).slice(0, 180));
  const o = r.json || {};
  N.ok(Array.isArray(o.dues), 'الرد فيه قايمة مستحقات', JSON.stringify(Object.keys(o)).slice(0, 160));
  N.ok('dues_summary' in o, 'وفيه ملخص المستحقات (dues_summary)', JSON.stringify(o.dues_summary).slice(0, 160));
  N.ok(typeof o.enabled === 'boolean', 'وفيه حالة الدفع أونلاين (enabled)', String(o.enabled));
  r = await H.call('GET', '/api/portal/dues', { cookie: CKNO });
  N.ok(r.status === 403, 'حساب من غير صلاحية الحسابات ⇒ ٤٠٣', r.status + ' ' + String(r.body).slice(0, 160));
  N.ok(/صلاحية/.test(String(r.body)), 'والرسالة بتقول إنها محتاجة صلاحية', String(r.body).slice(0, 140));
  N.done();
})().catch((e) => { N.ok(false, 'الفحص وقع', String((e && e.message) || e).split('\n')[0]); N.done(); });
