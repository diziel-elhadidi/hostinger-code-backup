'use strict';
// بند ٤٧ — الأربع قرارات: أ مهام للموظفين بس · ب health · ج ملفات داخلية · د دفعة من غير رابط
require('./_portal1217')(async ({ ok }) => {
  const D = require('../db'), crypto = require('node:crypto'), port = require('../server').server.address().port, gate = require('./_harness').withGate;
  const J = { 'content-type': 'application/json', 'x-requested-with': 'app' };
  const req = async (method, p, ck = '', body) => { const r = await fetch('http://127.0.0.1:' + port + p, { method, redirect: 'manual', headers: Object.assign({ cookie: gate(ck) }, J), body }); return { status: r.status, text: await r.text(), cookies: r.headers.getSetCookie() }; };
  D.setSetting('portal_login_otp', false); D.setSetting('staff_login_otp', false);
  const h = D.hashPw('Qa!sweep-47-pass');
  const P = D.insert('parties', { name: 'طرف فحص', type: 'عميل مباشر', phone: '01000000047', approval: 'معتمد' }, 'test'); const party = typeof P === 'string' ? P : P.code; D.db.prepare("UPDATE parties SET status='نشط'").run();
  const login = async (un, role) => { D.db.prepare("INSERT INTO users(username,name,role,salt,hash,party,perms,must_change,active,review_account,created_at,email) VALUES(?,?,?,?,?,?,'{}',0,1,1,?,?)").run(un, un, role, h.salt, h.hash, role === 'portal' ? party : null, D.now(), un + '@example.com'); const r = await req('POST', '/api/login', '', JSON.stringify({ username: un, password: 'Qa!sweep-47-pass' })); return r.cookies.map((c) => c.split(';')[0]).join('; '); };
  const ext = await login('qa-47-portal', 'portal'), staff = await login('qa-47-staff', 'data');
  ok(!!ext && !!staff, 'دخول الحسابين', [ext.length, staff.length]);
  const n = () => D.db.prepare('SELECT COUNT(*) c FROM tasks').get().c;
  // 2026-12-20: المهمة الآلية بتتخلق على كتابة كيان معروف (مسار التعديل الآلي)، مش على أي مسار وهمي.
  const pb = (nm) => JSON.stringify({ name: nm, type: 'عميل مباشر', phone: '0100000' + Math.floor(Math.random() * 9000 + 1000) });
  let a = n(); for (let i = 0; i < 3; i++) await req('POST', '/api/parties', ext, pb('طرف خارجي ' + i)); ok(n() === a, 'أ: كتابة الحساب الخارجي ما بتعملش مهام', n() - a);
  a = n(); const rq = await req('POST', '/api/parties', staff, pb('طرف موظف')); ok(n() === a + 1, 'أ: الموظف لسه بتتعمل له مهمة', [n() - a, rq.status]);
  const anon = JSON.parse((await req('GET', '/api/health')).text), inn = JSON.parse((await req('GET', '/api/health', staff)).text), outIn = JSON.parse((await req('GET', '/api/health', ext)).text);
  ok(typeof anon.ok === 'boolean' && !!anon.status && !anon.checks, 'ب: الغريب ياخد الحالة بس', Object.keys(anon));
  ok(!!(inn.checks && inn.checks.db && 'db_mb' in inn.checks.db), 'ب: الموظف لا يزال يرى الأرقام', Object.keys(inn));
  ok(!outIn.checks, 'ب: الحساب الخارجي من غير أرقام', Object.keys(outIn));
  for (const p of ['/agents-roster.json', '/aihq-agents.json', '/%2Fagents-roster.json', '/plan4.html', '/proto/client.html', '/partner-preview/flutter.js.map', '/site-preview-v1/hq/', '/site-preview-v1/hq/hq-db.json', '/site-preview-v1/x/..%2fhq/hq-db.json']) {
    const x = await req('GET', p), e = await req('GET', p, ext); ok([401, 403, 404].includes(x.status) && [401, 403, 404].includes(e.status), 'ج: مقفول على الغريب والخارجي ' + p, [x.status, e.status]); }
  for (const p of ['/agents-roster.json', '/aihq-agents.json', '/plan4.html', '/site-preview-v1/hq/hq-db.json']) { const s = await req('GET', p, staff); ok(s.status === 200, 'ج: الموظف بيفتحه ' + p, s.status); }
  for (const p of ['/share.html', '/report.html', '/site-preview-v1/', '/']) { const x = await req('GET', p); ok(x.status === 200, 'ج: العام زي ما هو ' + p, x.status); }
  // د: callback موقّع من غير رابط دفع
  const EK = require('../easykash'); D.setSetting('easykash_hmac_secret', 'qa-only-secret');
  const b = { ProductCode: 'QA-NOLINK', Amount: '500.00', ProductType: 'Direct Pay', PaymentMethod: 'Card', status: 'PAID', easykashRef: 'QA-EK-47', customerReference: 'bol-999-deposit' };
  b.signatureHash = crypto.createHmac('sha512', 'qa-only-secret').update(['ProductCode', 'Amount', 'ProductType', 'PaymentMethod', 'status', 'easykashRef', 'customerReference'].map((k) => b[k]).join('')).digest('hex');
  const c = await req('POST', '/api/pay/easykash/callback', '', JSON.stringify(b));
  const row = D.db.prepare("SELECT status FROM bol_payments WHERE ref='QA-EK-47'").get();
  ok(c.status === 200 && row && row.status === 'معلقة', 'د: من غير رابط = معلقة للمراجعة', [c.status, row && row.status, c.text.slice(0, 80), !!EK]);
});
