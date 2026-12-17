'use strict';
// قرار ١٧-١٢: حد الائتمان يعدّله مدير النظام والمدير المالي · أيام السماح تفضل للأدمن بس
require('./_portal1217')(async ({ D, ok, party }) => {
  const port = require('../server').server.address().port;
  const mk = async (role) => { let ck = ''; const h = D.hashPw('Qa!credit-edit-1'); D.db.prepare("INSERT INTO users(username,name,role,salt,hash,active,must_change,review_account,created_at,email) VALUES(?,?,?,?,?,1,0,1,?,?)").run('qa-cr-' + role, role, role, h.salt, h.hash, D.now(), 'qa-cr-' + role + '@example.com');
    const call = async (method, url, data) => { const r = await fetch('http://127.0.0.1:' + port + url, { method, headers: { 'X-Requested-With': 'app', 'Content-Type': 'application/json', cookie: require('./_harness').withGate(ck) }, body: data ? JSON.stringify(data) : undefined }); const c = r.headers.getSetCookie().map((x) => x.split(';')[0]).join('; '); if (c) ck = c; return { status: r.status, j: await r.json().catch(() => null) }; };
    const li = await call('POST', '/api/login', { username: 'qa-cr-' + role, password: 'Qa!credit-edit-1' }); if (li.status !== 200) throw new Error(role + ' login ' + JSON.stringify(li.j)); return call; };
  const cur = () => D.db.prepare('SELECT credit_limit, credit_days FROM parties WHERE code=?').get(party);
  const fin = await mk('fin_mgr'), adm = await mk('admin'), acc = await mk('accountant');
  const put = (c, body) => c('PUT', '/api/parties/' + party, body);
  let r = await put(adm, { credit_limit: 1000 }); ok(r.status === 200 && cur().credit_limit === 1000, 'الأدمن يعدّل', [r.status, r.j]);
  r = await put(fin, { credit_limit: 2000 }); ok(r.status === 200 && cur().credit_limit === 2000, 'المدير المالي يعدّل', [r.status, r.j && r.j.error]);
  r = await put(acc, { credit_limit: 3000 }); ok(r.status === 403 && cur().credit_limit === 2000, 'المحاسب مرفوض', [r.status, r.j && r.j.error]);
  r = await put(fin, { credit_days: 30 }); ok(r.status === 403 && !cur().credit_days, 'أيام السماح للأدمن بس', [r.status, r.j && r.j.error]);
});
