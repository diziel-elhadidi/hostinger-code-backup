// test/35-UJ-ORG-12.test.js — UJ-ORG-12 (٣٠ ديسمبر ٢٠٢٦): دور السواق
// ملاحظة إثبات: الفحوص اللي بتعضّ (بتفشل قبل الإصلاح) = ١٤ (links في الرئيسية) · ٢٣/٢٥ (حارس فصل المهام على مسار الكتابة —
// الراوت كان ميت فكان بيرجّع «مسار غير معروف»). ١٩/١٩-ب حراسة انحدار: الكود القديم بيرجّع ٤٠٤ هنا كمان.
// البند: «السواق حساب مستقل مربوط بالموبايل، بيتربط بأكتر من عربية بموافقة المالك،
//         ومايعتمدش مدفوعاته (فصل مهام)».
// العيب اللي الاختبار بيمسكه: السواق كان ممنوع يتربط بأكتر من عربية — المنع كان في تلات مواضع
// (driver.js طلب السواق · driver.js إنشاء الستاف · portal.js موافقة المالك). اتشالوا، وفضل
// القيد الصح: عربية واحدة = سواق واحد نشط، وكل عربية إضافية بموافقة المالك.
const H = require('./_evharness').boot('org-12');
const D = require('../db');
const DD = require('../drvduty');
let pass = 0; const fails = [];
const ok = (n, c, x) => { if (c) { pass++; } else { fails.push(n + (x !== undefined ? ' :: ' + JSON.stringify(x) : '')); } };
const links = (drv) => D.db.prepare("SELECT truck, status FROM driver_links WHERE driver=? ORDER BY id").all(drv);
const active = (drv) => links(drv).filter((r) => r.status === 'active').map((r) => r.truck).sort();

(async () => {
  try {
    // مالك بعربية (حساب بوابة بصلاحية المالك)
    H.ins('parties', { code: 'M-12', name: 'مالك ١٢', type: 'مالك فرد', status: 'نشط' });
    const owner = H.user('o12', 'portal', { party: 'M-12', perms: JSON.stringify({ owner: true }) });
    const ckO = H.sess(owner);
    H.ins('trucks', { code: 'T-12-1', head_plate: 'ن ق ل 1201', owner1: 'M-12', type: 'تريلا', tons: 30, status: 'متاحة', approval: 'معتمد' });
    H.ins('trucks', { code: 'T-12-2', head_plate: 'ن ق ل 1202', owner1: 'M-12', type: 'تريلا', tons: 30, status: 'متاحة', approval: 'معتمد' });
    H.ins('trucks', { code: 'T-12-3', head_plate: 'ن ق ل 1203', owner1: 'M-12', type: 'تريلا', tons: 30, status: 'متاحة', approval: 'معتمد' });

    // سواق ١ (على T-12-1 نشط) وسواق ٢
    H.ins('drivers', { code: 'DRV-12-A', name: 'سواق أ', phone: '01000000120', status: 'نشط', approval: 'معتمد' });
    H.ins('drivers', { code: 'DRV-12-B', name: 'سواق ب', phone: '01000000121', status: 'نشط', approval: 'معتمد' });
    const drvA = H.user('d12a', 'driver', { party: 'DRV-12-A', phone: '01000000120', phone_verified: 1 });
    const drvB = H.user('d12b', 'driver', { party: 'DRV-12-B', phone: '01000000121', phone_verified: 1 });
    D.db.prepare("UPDATE drivers SET user_id=? WHERE code='DRV-12-A'").run(drvA);
    D.db.prepare("UPDATE drivers SET user_id=? WHERE code='DRV-12-B'").run(drvB);
    const ckA = H.sess(drvA), ckB = H.sess(drvB);
    D.db.prepare("INSERT INTO driver_links(driver,truck,party,status,requested_by,requested_at,decided_by,decided_at) VALUES('DRV-12-A','T-12-1','M-12','active','seed',?,?,?)").run(D.now(), 'seed', D.now());
    ok('٠) البداية: السواق على عربية واحدة', JSON.stringify(active('DRV-12-A')) === JSON.stringify(['T-12-1']), active('DRV-12-A'));

    // ١) السواق بيطلب عربية تانية وهو مربوط — كان بيترفض قبل الإصلاح
    const r1 = await H.call('POST', '/api/driver/link', { cookie: ckA, body: { truck: 'ن ق ل 1202' } });
    ok('١) طلب عربية تانية اتقبل (طلب مش ارتباط)', r1.status === 200 && r1.json && r1.json.id > 0 && !r1.json.status, r1.status + ' ' + String(r1.body).slice(0, 120));
    const pend = D.db.prepare("SELECT id,status FROM driver_links WHERE driver='DRV-12-A' AND truck='T-12-2'").get() || { id: 0, status: '—' };
    ok('٢) الطلب متسجل ومستني موافقة المالك', !!pend && pend.status === 'pending', pend);

    // ٢) المالك بيوافق
    const ap = pend.id ? await H.call('POST', '/api/portal/links/' + pend.id + '/approve', { cookie: ckO, body: {} }) : { status: 0, body: 'مفيش طلب' };
    ok('٣) موافقة المالك على العربية التانية', ap.status === 200 && ap.json && ap.json.status === 'active', ap.status + ' ' + String(ap.body).slice(0, 140));
    ok('٤) السواق بقى على عربيتين', JSON.stringify(active('DRV-12-A')) === JSON.stringify(['T-12-1', 'T-12-2']), active('DRV-12-A'));

    // ٣) شاشة السواق بترجّع كل ارتباطاته
    const lk = await H.call('GET', '/api/driver/link', { cookie: ckA });
    ok('٥) /driver/link بيرجّع كل الارتباطات', lk.status === 200 && Array.isArray(lk.json.links) && lk.json.links.length === 2, lk.json && (lk.json.links || []).length);

    // ٤) عربية واحدة = سواق واحد: سواق تاني على نفس العربية ممنوع
    const r2 = await H.call('POST', '/api/driver/link', { cookie: ckB, body: { truck: 'ن ق ل 1201' } });
    ok('٦) عربية مربوطة بسواق تاني ⇒ رفض', r2.status === 400 && /مرتبطة بسائق/.test(String(r2.body)), r2.status + ' ' + String(r2.body).slice(0, 100));

    // ٥) نفس العربية لنفس السواق مكرر ⇒ رفض
    const r3 = await H.call('POST', '/api/driver/link', { cookie: ckA, body: { truck: 'ن ق ل 1201' } });
    ok('٧) طلب مكرر على نفس العربية ⇒ رفض', r3.status === 400 && /نفس الشاحنة/.test(String(r3.body)), r3.status + ' ' + String(r3.body).slice(0, 100));

    // ٦) فصل المهام: السواق مايعتمدش اللي بيخصه
    ok('٨) drvduty: السواق مش معتمد على صفه', DD.canApprove({ id: drvA, role: 'driver', party: 'DRV-12-A' }, 'payments', { driver: 'DRV-12-A' }) === false, 'allowed');
    ok('٩) drvduty: المحاسب يعتمد عادي', DD.canApprove({ id: 999, role: 'accountant', party: '' }, 'payments', { driver: 'DRV-12-A' }) === true, 'denied');
    const SC = require('../scope');
    ok('١٠) scope.canApprove بيرفض اعتماد السواق لصفه', SC.canApprove({ id: drvA, role: 'driver', party: 'DRV-12-A' }, 'operations', { code: 'OP-12', driver: 'DRV-12-A' }) === false, 'allowed');
    ok('١١) ومحاسب على نفس الصف مرفوض لسبب تاني (مش دوره) — القاعدة مش بتفتح', SC.canApprove({ id: 998, role: 'accountant', party: '' }, 'operations', { code: 'OP-12', driver: 'DRV-12-A', created_by: 'x' }) === false, 'allowed');

    // ٧) ارتباطات السواق من الموديول
    ok('١٢) activeLinks بترجّع الاتنين', DD.activeLinks('DRV-12-A').length === 2, DD.activeLinks('DRV-12-A'));
    ok('١٣) truckTaken بتعرف العربية المشغولة', DD.truckTaken('T-12-1') === true && DD.truckTaken('T-12-3') === false, [DD.truckTaken('T-12-1'), DD.truckTaken('T-12-3')]);


    // ================= مراجعة مستقلة (٣٠ ديسمبر): ٦ حالات =================

    // ١) الرئيسية بترجّع كل الارتباطات (كانت واحدة — lkCurrent فيها LIMIT 1)
    const home = await H.call('GET', '/api/driver/home', { cookie: ckA });
    ok('١٤) /driver/home بيرجّع links[] بالاتنين', home.status === 200 && Array.isArray(home.json.links) && home.json.links.length === 2, home.status + ' ' + JSON.stringify((home.json && home.json.links || []).map((x) => x.truck && x.truck.code)));

    // ٢) تسجيل مرحلة على نقلة العربية التانية (مش الأولى بس)
    H.ins('operations', { code: 'OP-12-B', date: '2026-12-30', client: 'M-12', truck: 'T-12-2', driver: 'DRV-12-A', status: 'قيد التنفيذ', stage_events_on: 1, client_ok: 'موافق', approval: 'معتمد', driver_ok: 'نعم' });
    const se = await H.call('POST', '/api/driver/stage-event', { cookie: ckA, body: { client_event_id: 'ce-12-1', trip_code: 'OP-12-B', stage: 'arrive_load', kind: 'stage', action: 'tap', captured_at: new Date().toISOString() } });
    ok('١٥) حدث مرحلة على نقلة العربية التانية', se.status === 200 && se.json && se.json.ok === true, se.status + ' ' + String(se.body).slice(0, 140));
    const evRow = D.db.prepare("SELECT COUNT(*) c FROM driver_stage_events WHERE client_event_id='ce-12-1'").get().c;
    ok('١٦) الحدث اتسجل على الرحلة الصح', evRow === 1, evRow);

    // ٣) IDOR: سواق تاني مايسجّلش حدث على نفس النقلة
    const se2 = await H.call('POST', '/api/driver/stage-event', { cookie: ckB, body: { client_event_id: 'ce-12-2', trip_code: 'OP-12-B', stage: 'arrive_load', kind: 'stage', action: 'tap', captured_at: new Date().toISOString() } });
    ok('١٧) سواق تاني على نفس النقلة ⇒ مرفوض', se2.status === 403 || se2.status === 404, se2.status + ' ' + String(se2.body).slice(0, 100));
    ok('١٨) ومفيش صف اتكتب', D.db.prepare("SELECT COUNT(*) c FROM driver_stage_events WHERE client_event_id='ce-12-2'").get().c === 0, 'اتكتب');

    // ٤) تأكيد عهدة بكود رحلة مش بتاعته ⇒ مرفوض (كان بيرجع لنقلته هو ويكتب الإقرار عليها)
    H.ins('operations', { code: 'OP-12-C', date: '2026-12-30', client: 'M-12', truck: 'T-12-1', driver: 'DRV-12-B', status: 'قيد التنفيذ', approval: 'معتمد', driver_ok: 'نعم' });
    const cc2 = await H.call('POST', '/api/driver/custody-confirm', { cookie: ckB, body: { code: 'OP-12-B', stage: 'قبل التحرك' } });
    ok('١٩) عهدة على رحلة سواق تاني ⇒ مرفوض', cc2.status === 404, cc2.status + ' ' + String(cc2.body).slice(0, 100));
    ok('١٩-ب) ومااتكتبش على نقلته هو', String(D.db.prepare("SELECT COALESCE(custody_confirms,'') c FROM operations WHERE code='OP-12-C'").get().c || '') === '', D.db.prepare("SELECT COALESCE(custody_confirms,'') c FROM operations WHERE code='OP-12-C'").get().c);

    // ٥) فك ربط واحدة مايأثرش على التانية
    const u1 = await H.call('POST', '/api/driver/link/' + D.db.prepare("SELECT id FROM driver_links WHERE driver='DRV-12-A' AND truck='T-12-1'").get().id + '/unlink', { cookie: ckA, body: { reason: 'خلصت شغل العربية دي' } });
    ok('٢٠) طلب فك ربط العربية الأولى', u1.status === 200 && u1.json && u1.json.ok, u1.status + ' ' + String(u1.body).slice(0, 120));
    const ap2 = await H.call('POST', '/api/portal/links/' + D.db.prepare("SELECT id FROM driver_links WHERE driver='DRV-12-A' AND truck='T-12-1'").get().id + '/unlink-approve', { cookie: ckO, body: {} });
    ok('٢١) المالك وافق على الفك', ap2.status === 200 && ap2.json && ap2.json.status === 'ended', ap2.status + ' ' + String(ap2.body).slice(0, 140));
    ok('٢٢) العربية التانية لسه نشطة', JSON.stringify(active('DRV-12-A')) === JSON.stringify(['T-12-2']), active('DRV-12-A'));

    // ٦) حارس drvduty على مسار كتابة: قرار فك الربط — اللي هو السواق مايقررش فيه
    const lkId = D.db.prepare("SELECT id FROM driver_links WHERE driver='DRV-12-A' AND truck='T-12-2'").get().id;
    const rqId = Number(D.db.prepare("INSERT INTO driver_unlinks(link,by_side,by_user,reason,status,admin_needed,created_at) VALUES(?,'driver','x','سبب اختبار','admin_pending',1,?)").run(lkId, D.now()).lastInsertRowid);
    const selfMgr = H.user('m12self', 'admin', { party: 'DRV-12-A' });
    const dec1 = await H.call('POST', '/api/links/' + rqId + '/decide', { cookie: H.sess(selfMgr), body: { ok: true } });
    ok('٢٣) مدير هو نفسه السواق ⇒ مرفوض على مسار الكتابة', dec1.status === 403, dec1.status + ' ' + String(dec1.body).slice(0, 120));
    ok('٢٤) والقرار ماتنفذش', D.db.prepare("SELECT status FROM driver_unlinks WHERE id=?").get(rqId).status === 'admin_pending', D.db.prepare("SELECT status FROM driver_unlinks WHERE id=?").get(rqId).status);
    const otherMgr = H.user('m12mgr', 'admin');
    const dec2 = await H.call('POST', '/api/links/' + rqId + '/decide', { cookie: H.sess(otherMgr), body: { ok: true } });
    ok('٢٥) مدير تاني بيعتمد عادي', dec2.status === 200 && dec2.json && dec2.json.ok === true, dec2.status + ' ' + String(dec2.body).slice(0, 120));

    // ٧) الحارس مش بيمنع السواق من شغله: كتابته على نقلته عدّت فوق (١٥/١٦) — والحارس على الاعتماد بس
    ok('٢٦) drvduty.canApprove بترفض الاعتماد ومش بتلمس التسجيل', DD.canApprove({ id: drvA, role: 'driver', party: 'DRV-12-A' }, 'operations', { driver: 'DRV-12-A' }) === false && D.db.prepare("SELECT COUNT(*) c FROM driver_stage_events WHERE client_event_id='ce-12-1'").get().c === 1, 'ok');

    console.log('\n35-UJ-ORG-12: ' + pass + ' passed, ' + fails.length + ' failed');
    if (fails.length) { for (const f of fails.slice(0, 12)) console.log('x ' + f); process.exitCode = 1; }
    H.done(null, { pass, fail: fails.length });
  } catch (e) { console.log('ERR ' + (e && e.stack || e)); process.exitCode = 1; try { H.done(null, { pass, fail: fails.length }); } catch (x) { } }
})();
