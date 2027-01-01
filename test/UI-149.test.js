'use strict';
// ============================================================================
// P40 · UI-149 — الويب على مسار الأحداث الجديد: تحويل الضغطة لحدث المرحلة
// السواق على الويب بيضغط «تم التسليم» على نقلة stage_events_on=1 ⇒ قبل كده كان
// ٤٠٩ «حدّث التطبيق» ومفيش شاشة جديدة. بقى يتسجل نفس حدث المرحلة (unload_end).
// اللي مالوش مكافئ حرفي (زي «في التطريق») بيرجع ٤٠٩ زي ما هو — مفيش حدث مخترع.
//   node test/UI-149.test.js
// ============================================================================
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
const drill = require('./_drill');
const DIR = drill.mk('ui149');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { }, install: () => { } } }; } catch (e) { }

let pass = 0, fail = 0;
const ok = (a, b, x) => { const c = typeof a === 'boolean' ? a : b; const n = typeof a === 'boolean' ? b : a; if (c) { pass++; console.log('✓ ' + n); } else { fail++; console.log('✗ ' + n + (x !== undefined ? ' — ' + x : '')); } };

const D = require(path.join(ROOT, 'db.js'));
const DSE = require(path.join(ROOT, 'driver-stage-events'));
const { server } = require(path.join(ROOT, 'server.js'));
server.listen = (p, h, cb) => { setImmediate(cb); return server; };
const call = require('./_inproc')(server);

const PW = 'Abc12345';
const { salt, hash } = D.hashPw(PW);
DSE.ensureSchema(D.db);
D.db.prepare("INSERT INTO parties(code,name,type) VALUES('CD-149','عميل ١٤٩','عميل مباشر')").run();
D.db.prepare("INSERT INTO trucks(code,head_plate,status) VALUES('TR-149','ط ب س 149','متاحة')").run();
D.db.prepare("INSERT INTO users(username,role,active,name,salt,hash,phone_verified) VALUES('01001119911','driver',1,'سواق ١٤٩',?,?,1)").run(salt, hash);
const uid = D.db.prepare("SELECT id FROM users WHERE username='01001119911'").get().id;
D.db.prepare("INSERT INTO drivers(code,name,status,user_id,approval) VALUES('DR-149','سواق ١٤٩','نشط',?,'معتمد')").run(uid);
D.db.prepare("INSERT INTO offers(code,client,from_place,to_place,cargo,status,date) VALUES('OF-149','CD-149','القاهرة','أسيوط','حديد','تم الاتفاق','2026-12-28')").run();
// النقلة الجارية: على المسار الجديد، حالتها «في الطريق» ⇒ الضغطة القديمة = «تم التسليم» = unload_end
D.db.prepare("INSERT INTO operations(code,offer,start_date,status,truck,driver,cargo,tons,stage_events_on,driver_ok,price_mode,approval) VALUES('OP-149-1','OF-149','2026-12-28','في الطريق','TR-149','DR-149','حديد',18,1,'نعم','سعر متفق','معتمد')").run();

const cookieOf = (r) => { const sc = r.headers && (r.headers['Set-Cookie'] || r.headers['set-cookie']); const a = Array.isArray(sc) ? sc : (sc ? [sc] : []); return a.map((x) => String(x).split(';')[0]).join('; '); };
const rows = (code) => D.db.prepare("SELECT * FROM driver_stage_events WHERE trip_code=? AND kind='stage'").all(code);

server.listen(0, '127.0.0.1', async () => {
  try {
    const lg = await call('POST', '/api/login', { body: { username: '01001119911', password: PW } });
    const ck = cookieOf(lg);
    ok(lg.status === 200 && !!ck, '١) دخول السواق بجلسة حقيقية', lg.status);

    // ٢) مكافئ حرفي: «في الطريق» ⇒ unload_end — من غير صور الإيصالات المسار الجديد بيرفض بسبب الصور
    const r1 = await call('POST', '/api/driver/status', { cookie: ck, body: { code: 'OP-149-1', to: 'تم التسليم' } });
    let j1 = {}; try { j1 = JSON.parse(String(r1.body || '{}')); } catch (e) { }
    ok(r1.status === 409 && j1.code === 'PHOTOS_REQUIRED', '٢) الضغطة اتحوّلت لحدث المرحلة — الرفض بقى «صور مطلوبة» مش «حدّث التطبيق»', r1.status + ' ' + j1.code);
    ok(j1.code !== 'STAGE_EVENTS_ACTIVE', '٣) مفيش ٤٠٩ «حدّث التطبيق» على نقلة المسار الجديد', j1.code);

    // ٤) بعد ما الصور تبقى موجودة ⇒ ٢٠٠ + صف حدث مرحلة واحد
    const at = '2026-12-29T10:00:00.000Z';
    D.db.prepare("INSERT INTO driver_stage_events(client_event_id,trip_code,stage,kind,action,captured_at,received_at,payload_json) VALUES('u149-w','OP-149-1','unload_end','photo','upload',?,?,'{\"slot\":\"weigh\"}')").run(at, at);
    D.db.prepare("INSERT INTO driver_stage_events(client_event_id,trip_code,stage,kind,action,captured_at,received_at,payload_json) VALUES('u149-r','OP-149-1','unload_end','photo','upload',?,?,'{\"slot\":\"receipts\"}')").run(at, at);
    // الوزن: نفس الوزن تحميل وتفريغ ⇒ مفيش فرق يستنى قرار
    D.db.prepare("UPDATE operations SET load_weight=18000, unload_weight=18000 WHERE code='OP-149-1'").run();
    const before = rows('OP-149-1').length;
    const r2 = await call('POST', '/api/driver/status', { cookie: ck, body: { code: 'OP-149-1', to: 'تم التسليم' } });
    let j2 = {}; try { j2 = JSON.parse(String(r2.body || '{}')); } catch (e) { }
    const after = rows('OP-149-1');
    const mine = after.filter((r) => String(r.client_event_id || '').startsWith('web-'));
    ok(r2.status === 200, '٤) بعد وجود الصور: ٢٠٠', r2.status + ' ' + String(r2.body).slice(0, 120));
    ok(after.length === before + 1 && mine.length === 1, '٥) اتسجل صف حدث مرحلة واحد في driver_stage_events', 'before=' + before + ' after=' + after.length);
    ok(mine.length === 1 && mine[0].stage === 'unload_end' && mine[0].kind === 'stage' && mine[0].action === 'ok', '٦) الحدث بنفس اسم وقيم الشاشة الجديدة (unload_end · stage · ok)', mine[0] && JSON.stringify({ s: mine[0].stage, k: mine[0].kind, a: mine[0].action }));

    // ٧) اللي مالوش مكافئ حرفي ⇒ ٤٠٩ زي دلوقتي، ومفيش صف مخترع
    // نفس النقلة بعد ما حالتها تبقى «تم التحميل» ⇒ الضغطة القديمة = «في الطريق» = مالوش مكافئ
    D.db.prepare("UPDATE operations SET status='تم التحميل' WHERE code='OP-149-1'").run();
    const before2 = rows('OP-149-1').length;
    const r3 = await call('POST', '/api/driver/status', { cookie: ck, body: { code: 'OP-149-1', to: 'في الطريق' } });
    let j3 = {}; try { j3 = JSON.parse(String(r3.body || '{}')); } catch (e) { }
    ok(r3.status === 409 && j3.code === 'STAGE_EVENTS_ACTIVE', '٧) «في الطريق» مالوش مكافئ ⇒ ٤٠٩ STAGE_EVENTS_ACTIVE', r3.status + ' ' + j3.code);
    ok(rows('OP-149-1').length === before2, '٨) ومفيش أي حدث اتسجل في الحالة دي (مفيش تخمين)', rows('OP-149-1').length);

    // ٩) الحارس على التحويل نفسه: مالوش مكافئ ⇒ null
    ok(DSE.legacyStatusStage('في الطريق') === null && DSE.legacyStatusStage('تم التسليم') === 'unload_end' && DSE.legacyStatusStage('تم التحميل') === 'load_end', '٩) الخريطة حرفية: تم التسليم ⇒ unload_end · تم التحميل ⇒ load_end · غيرهم ⇒ null');
  } catch (e) { fail++; console.log('✗ استثناء: ' + (e && e.message)); }
  console.log('RESULT UI-149 pass=' + pass + ' fail=' + fail);
  try { server.close(); } catch (e) { }
  process.exit(fail ? 1 : 0);
});
