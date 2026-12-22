'use strict';
// test/wb-05-partner-client-phones.test.js — WB-05: أرقام العملاء ما تتفتحش لأي حساب شريك.
// القاعدة (قرار محمد): التواصل محادثة داخل النظام. صلاحية «تليفونات العملاء» اتشالت من قائمة منح
// الشركاء نهائيًا، والأرقام بتتمسح من أي رد شريك — حتى لو فيه منحة قديمة بالاسم ده في القاعدة.
// التشغيل: node test/wb-05-partner-client-phones.test.js
const H = require('./_evharness').boot('wb05');
const PG = require('../partnergrants');

(async () => {
  // ١) الصلاحية نفسها مش موجودة في قايمة المنح
  H.ok('قايمة منح الشركاء مفيهاش «تليفونات العملاء» (client_phones)', !('client_phones' in PG.SENSITIVE), JSON.stringify(Object.keys(PG.SENSITIVE)));

  // ٢) إخفاء الأرقام بيدور حتى لو المنحة القديمة لسه في الصف
  const legacy = { sections: { clients: 'manage', suppliers: 'manage' }, sensitive: { client_phones: true, profits: true, bank_accounts: true }, fin_manage: true, expires_at: Date.now() + 864e5 };
  const rows = [{ code: 'CL-1', name: 'عميل الاختبار', type: 'عميل مباشر', phone: '01000000999', phone2: '01000000998', bank: 'بنك' }];
  const out = PG.redact(['parties'], legacy, JSON.parse(JSON.stringify(rows)));
  const cl = (Array.isArray(out) ? out : [out])[0] || {};
  H.ok('منحة قديمة client_phones: رقم العميل بيتشال', cl.phone == null, JSON.stringify(cl));
  H.ok('منحة قديمة client_phones: الرقم التاني بيتشال', cl.phone2 == null, JSON.stringify(cl));

  // ٣) الحفظ ما بيسجّلش المنحة القديمة لو حد بعتها
  H.ins('users', { username: 'qa-partner', name: 'شريك الاختبار', role: PG.ROLE, active: 1, must_change: 0, email: 'qa-partner@example.test', email_verified: 1 });
  const pid = H.db.prepare("SELECT id FROM users WHERE username='qa-partner'").get().id;
  PG.save('qa-owner', pid, { sections: { clients: 'manage' }, sensitive: { client_phones: true }, fin_manage: false });
  const g = PG.rowFor(pid) || {};
  H.ok('الحفظ بيرفض تسجيل client_phones', !(g.sensitive && g.sensitive.client_phones), JSON.stringify(g.sensitive));

  // ٤) على الراوت الحقيقي: شريك عنده «العملاء: إدارة» يشوف العميل من غير رقم
  H.ins('parties', { code: 'CL-1', name: 'عميل الاختبار', type: 'عميل مباشر', phone: '01000000999', phone2: '01000000998' });
  const ck = H.sess(pid);
  const r = await H.call('GET', '/api/parties', { cookie: ck });
  H.ok('GET parties للشريك بيرد 200', r.status === 200, r.status + ' ' + String(r.body).slice(0, 200));
  const list = Array.isArray(r.json) ? r.json : ((r.json || {}).rows || (r.json || {}).parties || []);
  const row = list.find((x) => x && x.code === 'CL-1') || {};
  H.ok('الشريك شاف صف العميل', !!row.code, JSON.stringify(list).slice(0, 300));
  H.ok('رد الشريك مفيهوش رقم العميل', row.phone == null && row.phone2 == null, JSON.stringify(row).slice(0, 300));
  H.ok('رد الشريك مفيهوش الرقم كام نص', String(r.body).indexOf('01000000999') === -1 && String(r.body).indexOf('01000000998') === -1, String(r.body).slice(0, 300));

  H.done();
})().catch((e) => { console.log('FAIL crash: ' + (e && e.stack || e)); process.exit(1); });
