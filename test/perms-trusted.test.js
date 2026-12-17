'use strict';
// «عميل موثوق» و«محفظة الوقود» كانوا بيظهروا في شاشة الإدارة ومابيتحفظوش، وأي تعديل صلاحيات كان بيمسحهم
require('./_portal1217')(async ({ D, ok, uid }) => {
  const h = D.hashPw('Qa!adm-trusted-9'); D.db.prepare("INSERT INTO users(username,name,role,salt,hash,active,must_change,review_account,created_at,email) VALUES('qa-adm2','أدمن','admin',?,?,1,0,1,?,'qa-adm2@example.com')").run(h.salt, h.hash, D.now());
  const port = require('../server').server.address().port; let ck = '';
  const adm = async (method, url, data) => { const r = await fetch('http://127.0.0.1:' + port + url, { method, headers: { 'X-Requested-With': 'app', 'Content-Type': 'application/json', cookie: require('./_harness').withGate(ck) }, body: JSON.stringify(data) }); const c = r.headers.getSetCookie().map((x) => x.split(';')[0]).join('; '); if (c) ck = c; return { status: r.status, j: await r.json().catch(() => null) }; };
  await adm('POST', '/api/login', { username: 'qa-adm2', password: 'Qa!adm-trusted-9' });
  const stored = () => JSON.parse(D.db.prepare('SELECT perms FROM users WHERE id=?').get(uid).perms);
  let r = await adm('PUT', '/api/portal-accounts/' + uid, { perms: { request: true, trusted: true, fuel_wallet: true } });
  ok(r.status === 200 && stored().trusted === true && stored().fuel_wallet === true, 'العلامتين بيتحفظوا', [r.status, r.j, stored()]);
  r = await adm('PUT', '/api/portal-accounts/' + uid, { perms: { request: true, map: true } });
  ok(stored().trusted === true && stored().fuel_wallet === true, 'تعديل مابعتهمش مابيمسحهمش', stored());
  r = await adm('PUT', '/api/portal-accounts/' + uid, { perms: { request: true, trusted: false } });
  ok(stored().trusted === false, 'إلغاء صريح بيتنفذ', stored());
});
