'use strict';
// test/ua-block-login.test.js — ٢٣ ديسمبر ٢٠٢٦ (أمر محمد عبر main)
// العميل القديم `diziel-ai-staff/1` بيترفض على /api/login بـ٤٠٣، من غير أي كتابة في audit
// ومن غير زيادة عدّاد المحاولات. وأي UA تاني بيكمل مساره الطبيعي (مش ٤٠٣).
const H = require('./_evharness').boot('uablock');
let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 200) : '')); } else console.log('✓ ' + l); };
const count = (t) => { try { return H.db.prepare('SELECT count(*) c FROM ' + t).get().c; } catch (e) { return -1; } };

(async () => {
  const fails0 = count('login_fails'), acct0 = count('login_acct'), aud0 = count('audit');
  const rOld = await H.call('POST', '/api/login', { headers: { 'user-agent': 'diziel-ai-staff/1' }, body: { username: 'nobody', password: 'wrong' } });
  ok(rOld.status === 403, '(١) UA diziel-ai-staff/1 => 403', 'status ' + rOld.status + ' body=' + String(rOld.body || '').slice(0, 120));
  ok(/قديمة/.test(String(rOld.body || '')) || /old|قديم/i.test(String(rOld.body || '')), '(١) الرد بيقول إن النسخة قديمة', String(rOld.body || '').slice(0, 120));
  ok(count('login_fails') === fails0, '(٢) login_fails ما زادش', fails0 + ' -> ' + count('login_fails'));
  ok(count('login_acct') === acct0, '(٢) login_acct ما زادش', acct0 + ' -> ' + count('login_acct'));
  ok(count('audit') === aud0, '(٢) مفيش صف audit جديد', aud0 + ' -> ' + count('audit'));

  const rNew = await H.call('POST', '/api/login', { headers: { 'user-agent': 'Mozilla/5.0 (X11; Linux x86_64) Chrome/159.0.0.0' }, body: { username: 'nobody', password: 'wrong' } });
  ok(rNew.status !== 403, '(٣) UA متصفح مش بيترفض بـ403', 'status ' + rNew.status);
  ok(rNew.status === 401 || rNew.status === 400, '(٣) UA متصفح بيرجع 401/400 زي العادي', 'status ' + rNew.status);

  console.log('');
  try { H.server.close(); } catch (e) { console.log('WARN close: ' + (e && e.message)); }
  if (fails) { console.log('FAILED — ' + fails + ' فحص'); process.exit(1); }
  console.log('OK ua-block-login — كل الفحوص خضراء');
  process.exit(0);
})();
