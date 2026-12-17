'use strict';
// توكن التجديد لازم يموت مع أي حاجة بتنهي الجلسات (استرجاع/تغيير باسورد · إيقاف · طلب حذف · خروج من الأجهزة)
require('./_portal1217')(async ({ D, call, ok, jar, uid, pw }) => {
  const AT = require('../authtok'), PWR = require('../pwreset');
  D.db.prepare("UPDATE users SET perms='{\"owner\":true}' WHERE id=?").run(uid);
  const user = () => D.db.prepare('SELECT * FROM users WHERE id=?').get(uid);
  const dead = async (tok) => { const r = await call('POST', '/api/auth/refresh', { refresh_token: tok, device: 'x' }); return [r.status === 401, r.status]; };
  const relogin = async (p) => { for (const k of Object.keys(jar)) delete jar[k]; const r = await call('POST', '/api/login', { username: 'qa-1217', password: p, remember: 1 }); if (r.status !== 200) throw new Error('login ' + r.status + ' ' + JSON.stringify(r.j)); };
  let t = AT.mintRefresh(uid, 'x'); const live = await call('POST', '/api/auth/refresh', { refresh_token: t, device: 'x' });
  ok(live.status === 200, 'التوكن السليم بيتجدد', [live.status, live.j]);
  // استرجاع الباسورد
  t = AT.mintRefresh(uid, 'x'); process.env.DIZIEL_OTP_ECHO_FILE = require('node:path').join(process.env.DATA_DIR, 'echo.txt');
  await PWR.request('qa-1217');
  const code = (require('node:fs').readFileSync(process.env.DIZIEL_OTP_ECHO_FILE, 'utf8').match(/\b\d{6}\b/g) || []).pop();
  const rt = PWR.verify('qa-1217', code); const np = 'Zx9!kTq2mWp7'; const done = await PWR.confirm(rt, np, np);
  let [d, st] = await dead(t); ok(!!(done && done.ok) && d, 'بعد استرجاع الباسورد: التوكن القديم مرفوض', [done, code, st]);
  // الخروج من باقي الأجهزة / تغيير الباسورد من «حسابي»
  await relogin(np); t = AT.mintRefresh(uid, 'x');
  const np2 = 'Vb4#nRq8sLd1'; const ch = await call('POST', '/api/password', { old: np, new: np2 });
  const keeps = async (r, label) => { const x = await call('POST', '/api/auth/refresh', { refresh_token: (r.j || {}).refresh_token, device: 'x' }); ok(!!(r.j || {}).refresh_token && x.status === 200, label + ': الجهاز الحالي استلم توكن تجديد شغال', [r.status, x.status, r.j]); };
  await keeps(ch, 'تغيير الباسورد');
  [d, st] = await dead(t); ok(ch.status === 200 && d, 'بعد تغيير الباسورد: التوكن القديم مرفوض', [ch.status, ch.j, st]);
  // خروج من كل الأجهزة
  t = AT.mintRefresh(uid, 'other');
  const la = await call('POST', '/api/portal/me/logout-all', {});
  [d, st] = await dead(t); ok(la.status === 200 && d, 'خروج من كل الأجهزة: توكن الجهاز التاني مرفوض', [la.status, la.j, st]);
  await keeps(la, 'خروج من كل الأجهزة');
  // طلب حذف الحساب
  await relogin(ch.status === 200 ? np2 : np); t = AT.mintRefresh(uid, 'x');
  const del = await call('POST', '/api/portal/account/delete', { confirm: 'حذف' });
  [d, st] = await dead(t); ok(del.status === 200 && d, 'بعد طلب حذف الحساب: التوكن القديم مرفوض', [del.status, del.j, st]);
  // حساب موقوف (من أي مسار)
  t = AT.mintRefresh(uid, 'x'); D.db.prepare('UPDATE users SET active=0 WHERE id=?').run(uid);
  [d, st] = await dead(t); ok(d, 'حساب موقوف: التجديد مرفوض', st);
});
