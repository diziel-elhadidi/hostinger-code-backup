'use strict';
// بند ٣٧ + ٥٧: الصلاحية مقفولة لحد ما تتكتب true · الحسابات القديمة بتتثبت مرة واحدة · دالة واحدة بتقرا users.perms
const run = require('./_portal1217');
run(async ({ D, call, ok, jar, party, uid }) => {
  const P = require('../portal');
  const KEYS = ['accounts', 'driver_phone', 'map', 'request', 'approve_truck', 'fleet', 'quote', 'offers', 'owner'];
  const user = () => D.db.prepare('SELECT * FROM users WHERE id=?').get(uid);
  const set = (perms) => D.db.prepare('UPDATE users SET perms=? WHERE id=?').run(perms, uid);
  const opened = () => KEYS.filter((k) => P.permsOf(user())[k]);
  for (const empty of [null, '{}', '{"kind":"client"}']) { set(empty); ok(!opened().length, 'حساب جديد perms=' + empty + ' مقفول كله', opened()); }
  // 2026-12-17 (قرار محمد): الافتراضي لحساب جديد من التسجيل المعتمد = طلب نقلة + طلباته + فلوسه بس
  { const OB = require('../onboard'); const DP = OB.PORTAL_PERMS ? JSON.parse(OB.PORTAL_PERMS) : { request: true, offers: true, accounts: true };
    set(JSON.stringify(DP));
    ok(opened().sort().join() === ['accounts', 'request', 'offers'].sort().join(), 'الافتراضي: طلب + طلباته + فلوسه، وأي حاجة تانية مقفولة', opened()); }
  set('{}');
  const no = await call('POST', '/api/portal/requests', {});
  ok(no.status === 403, 'طلب نقل من حساب مقفول = 403', [no.status, no.j]);
  ok((await call('GET', '/api/portal/me')).status === 200, 'الدخول و«حسابي» شغالين والحساب مقفول');
  set('{"request":true}');
  const yes = await call('POST', '/api/portal/requests', {});
  ok(yes.status !== 403 && opened().join() === 'request', 'بعد إذن صريح: الطلب بيعدّي الصلاحية، والباقي مقفول', [yes.status, opened()]);

  // الحساب الموجود قبل التغيير: نفس صلاحياته، وصفه ما يتلمسش
  const snap = () => { D.db.prepare("DELETE FROM settings WHERE k='portal_perms_legacy_ids'").run(); if (P.snapshotLegacy) P.snapshotLegacy(); };
  const legacy = [['{}', KEYS], [null, KEYS], ['{"accounts":false}', KEYS.filter((k) => k !== 'accounts')], ['{"member":true,"request":true}', ['driver_phone', 'map', 'request']]];
  for (const [perms, want] of legacy) {
    set(perms); snap();
    ok(opened().join() === want.join() && user().perms === perms, 'حساب موجود ' + perms + ': نفس صلاحياته وصفه زي ما هو', [opened(), user().perms]);
  }
  // اللقطة لو وقعت: السيرفر مايقعش، والكل يتعامل كقديم
  set('{}'); D.db.exec('ALTER TABLE settings RENAME TO settings_x');
  let threw = null; try { P.snapshotLegacy(); } catch (e) { threw = e.message; }
  D.db.exec('ALTER TABLE settings_x RENAME TO settings');
  ok(!threw && opened().join() === KEYS.join(), 'فشل اللقطة: مفيش استثناء والحساب مفتوح زي القديم', [threw, opened()]);
  snap();
  const later = Number(D.db.prepare("INSERT INTO users(username,name,role,salt,hash,party,perms,active,created_at) VALUES('qa-later','بعدين','portal','x','x',?,'{}',1,?)").run(party, D.now()).lastInsertRowid);
  if (P.snapshotLegacy) P.snapshotLegacy();
  ok(!KEYS.some((k) => P.permsOf(D.db.prepare('SELECT * FROM users WHERE id=?').get(later))[k]), 'حساب اتعمل بعد اللقطة مقفول', later);
  D.db.prepare("UPDATE settings SET v='[]' WHERE k='portal_perms_legacy_ids'").run(); if (P.snapshotLegacy) P.snapshotLegacy();
  const made = D.insert('offers', { client: party, from_place: 'القاهرة', to_place: 'أسيوط', cargo: 'أسمنت', tons: 20 }, 'test');
  const rc = typeof made === 'string' ? made : made.code;
  set('{}');
  const det = await call('GET', '/api/portal/requests/' + rc), hm = await call('GET', '/api/portal/home'), tr = await call('GET', '/api/portal/transfer/list'), st = await call('GET', '/api/portal/statement');
  ok(!!rc && det.status === 200 && hm.status === 200 && JSON.stringify(hm.j.requests).includes(rc), 'المقفول بيشوف طلبه (القايمة والتفاصيل)', [rc, det.status, det.j && det.j.error, hm.status]);
  ok(tr.status === 403 && st.status === 403, 'المقفول مايشوفش التحويلات ولا كشف الحساب', [tr.status, st.status]);

  // شاشة الإدارة: المبعوت true بس هو اللي بيتفتح
  const pw = 'Qa!adm' + Date.now(); const h = D.hashPw(pw);
  D.db.prepare("INSERT INTO users(username,name,role,salt,hash,active,must_change,review_account,created_at,email) VALUES('qa-adm','أدمن اختبار','admin',?,?,1,0,1,?,'qa-adm@example.com')").run(h.salt, h.hash, D.now());
  const mine = { ...jar }; for (const k of Object.keys(jar)) delete jar[k];
  // الإدارة من غير هيدر X-App-Area (ده بتاع تطبيق العميل)
  const port = require('../server').server.address().port; let ck = '';
  const adm = async (method, url, data) => { const r = await fetch('http://127.0.0.1:' + port + url, { method, headers: { 'X-Requested-With': 'app', 'Content-Type': 'application/json', cookie: require('./_harness').withGate(ck) }, body: JSON.stringify(data) }); const c = r.headers.getSetCookie().map((x) => x.split(';')[0]).join('; '); if (c) ck = c; return { status: r.status, j: await r.json().catch(() => null) }; };
  const li = await adm('POST', '/api/login', { username: 'qa-adm', password: pw });
  const mk = await adm('POST', '/api/portal-accounts', { party, email: 'qa-new@example.com', perms: { request: true } });
  const nu = mk.j && mk.j.id ? D.db.prepare('SELECT * FROM users WHERE id=?').get(mk.j.id) : null;
  const got = nu ? KEYS.filter((k) => P.permsOf(nu)[k]) : null;
  ok(!!got && got.join() === 'request', 'حساب من الإدارة: request بس', [li.status, mk.status, mk.j && mk.j.error, got]);
  if (nu) {
    await adm('PUT', '/api/portal-accounts/' + nu.id, { perms: { request: true, offers: true, quote: false } });
    const after = KEYS.filter((k) => P.permsOf(D.db.prepare('SELECT * FROM users WHERE id=?').get(nu.id))[k]);
    ok(after.join() === 'request,offers', 'تعديل من الإدارة: offers بتتفتح صراحة', after);
  }
  Object.assign(jar, mine);
  set('{}');
  const sent = await call('POST', '/api/portal/account/delete', { confirm: 'حذف' });
  ok(sent.status === 200, 'الحساب المقفول يقدر يطلب حذف حسابه', [sent.status, sent.j && sent.j.error]);
});
