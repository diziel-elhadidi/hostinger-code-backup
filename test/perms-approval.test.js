'use strict';
// مراجعة 04 + قراري ٢ و٣: الاعتماد بيمنح العميل «طلب نقل» بس · المالك الفرد بيشوف فلوسه هو بس · فشل اللقطة مابيوقعش السيرفر
require('./_portal1217')(async ({ D, ok, party, uid }) => {
  const P = require('../portal'), OB = require('../onboard');
  const KEYS = ['accounts', 'driver_phone', 'map', 'request', 'approve_truck', 'fleet', 'quote', 'offers', 'owner'];
  const open = (id) => KEYS.filter((k) => P.permsOf(D.db.prepare('SELECT * FROM users WHERE id=?').get(id))[k]);
  const port = require('../server').server.address().port;
  const client = () => { let ck = ''; return async (method, url, data, app) => { const r = await fetch('http://127.0.0.1:' + port + url, { method, headers: { 'X-Requested-With': 'app', ...(app ? { 'X-App-Area': 'client' } : {}), 'Content-Type': 'application/json', cookie: require('./_harness').withGate(ck) }, body: data ? JSON.stringify(data) : undefined }); const c = r.headers.getSetCookie().map((x) => x.split(';')[0]).join('; '); if (c) ck = c; return { status: r.status, j: await r.json().catch(() => null) }; }; };
  const h = D.hashPw('Qa!adm-approve-9'); D.db.prepare("INSERT INTO users(username,name,role,salt,hash,active,must_change,review_account,created_at,email) VALUES('qa-adm3','أدمن','admin',?,?,1,0,1,?,'qa-adm3@example.com')").run(h.salt, h.hash, D.now());
  const adm = client(); await adm('POST', '/api/login', { username: 'qa-adm3', password: 'Qa!adm-approve-9' });
  const approve = async (kind, phone, type) => {
    const ph = D.hashPw('Qa!new-user-77');
    const id = OB.createApplicant({ kind, name: 'متقدم ' + phone, phone, username: phone, salt: ph.salt, hash: ph.hash, bad: (m) => { throw new Error(m); }, HttpErr: Error });
    const sid = OB.signupOf(id).id;
    D.db.prepare("UPDATE signup_docs SET status=?, stored='x', name='d.pdf', mime='application/pdf', size=1 WHERE signup_id=?").run(OB.DOC.ok, sid);
    const r = await adm('POST', '/api/signups/' + sid + '/approve', { type, supplier_class: 'فرد' });
    const c = client(); const li = await c('POST', '/api/login', { username: phone, password: 'Qa!new-user-77' }, kind === 'client');
    return { id, r, li, c };
  };
  const cl = await approve('client', '01000000031', 'عميل مباشر');
  ok(cl.r.status === 200 && open(cl.id).join() === 'request', 'عميل معتمد: «طلب نقل» بس', [cl.r.status, cl.r.j, cl.r.status === 200 && open(cl.id)]);
  const rq = await cl.c('POST', '/api/portal/requests', {}, true), st = await cl.c('GET', '/api/portal/statement', null, true);
  ok(rq.status !== 403 && st.status === 403, 'يقدر يطلب، والمالي مقفول', [rq.status, st.status]);
  const ow = await approve('supplier', '01000000032', 'مالك فرد');
  ok(ow.r.status === 200 && open(ow.id).join() === 'accounts', 'مالك فرد: رؤية الحسابات بس', [ow.r.status, ow.r.j, ow.r.status === 200 && open(ow.id)]);
  const mine = D.db.prepare('SELECT party FROM users WHERE id=?').get(ow.id).party;
  const s1 = await ow.c('GET', '/api/portal/statement'), s2 = await ow.c('GET', '/api/portal/statement?party=' + party + '&code=' + party);
  ok(s1.status === 200 && s2.status === 200 && JSON.stringify(s2.j) === JSON.stringify(s1.j) && !JSON.stringify(s2.j).includes(party), 'المالك بيشوف كشفه هو، وتمرير كود طرف تاني مابيغيرش حاجة', [mine, s1.status, s2.status, s1.j && s1.j.error]);

  // عضو قديم من غير مفتاحي السائق والخريطة: لسه مفتوحين له
  D.db.prepare("UPDATE users SET perms='{\"member\":true}' WHERE id=?").run(uid);
  D.db.prepare("DELETE FROM settings WHERE k='portal_perms_legacy_ids'").run(); P.snapshotLegacy();
  ok(open(uid).join() === 'driver_phone,map', 'عضو قديم محتفظ بالسائق والخريطة', open(uid));
  // فشل كتابة اللقطة: من غير استثناء، والكل يتعامل كقديم مفتوح
  D.db.prepare("UPDATE users SET perms='{}' WHERE id=?").run(uid);
  D.db.prepare("DELETE FROM settings WHERE k='portal_perms_legacy_ids'").run();
  D.db.exec("CREATE TRIGGER qa_block BEFORE INSERT ON settings WHEN NEW.k='portal_perms_legacy_ids' BEGIN SELECT RAISE(ABORT,'qa'); END");
  let threw = null; try { P.snapshotLegacy(); } catch (e) { threw = e.message; }
  ok(!threw && open(uid).length === KEYS.length, 'فشل اللقطة: السيرفر يكمل والحساب مفتوح كالقديم', [threw, open(uid)]);
  D.db.exec('DROP TRIGGER qa_block');
});
