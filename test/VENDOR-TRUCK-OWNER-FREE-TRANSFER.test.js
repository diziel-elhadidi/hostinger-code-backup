'use strict';
// ============================================================================
// P40 · VENDOR-TRUCK-OWNER-FREE-TRANSFER — قرار محمد 318947566 (٣١ ديسمبر ٢٠٢٦):
//   «نقل العربية بين مزودين حر — من غير موظف ومن غير موافقة. المالك بينقل بنفسه،
//    وإشعار للمزود القديم والجديد.»
//   ١) المالك ينقل عربيته من البوابة ⇒ ٢٠٠ والعربية بقت للمزود الجديد فورًا (مفيش انتظار موافقة)
//   ٢) السجل: صف «منتهي» + صف «نشط» بـby_user = المالك نفسه
//   ٣) إشعار للمزود القديم والجديد — إشعار مش استئذان
//   ٤) مالك تاني ما ينقلش عربية مش بتاعته ⇒ ٤٠٣
//   ٥) عربية في الخدمة ما تتنقلش ⇒ ٤٠٩
//   ٦) مفيش أي طلب موافقة اتفتح (link_requests) — النقل مش محتاج مراجعة موظف
//   node test/VENDOR-TRUCK-OWNER-FREE-TRANSFER.test.js
// ============================================================================
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
const drill = require('./_drill');
const DIR = drill.mk('vtown');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { }, install: () => { } } }; } catch (e) { }

let pass = 0, fail = 0;
const ok = (a, b, x) => { const c = typeof a === 'boolean' ? a : b; const n = typeof a === 'boolean' ? b : a; if (c) { pass++; console.log('✓ ' + n); } else { fail++; console.log('✗ ' + n + (x !== undefined ? ' — ' + x : '')); } };

const D = require(path.join(ROOT, 'db.js'));
require(path.join(ROOT, 'vendortrucklinks.js'));
// الإشعارات: بنشوف الاستهداف من غير ما نعتمد على شكل جدول الإشعارات
const NT = require(path.join(ROOT, 'notify'));
const sent = [];
NT.party = (code) => ({ 'SP-OLD': [11], 'SP-NEW': [22] }[code] || []);
NT.notify = (ids, n) => { sent.push({ ids, n }); return (ids || []).length; };

const { server } = require(path.join(ROOT, 'server.js'));
server.listen = (p, h, cb) => { setImmediate(cb); return server; };
const call = require('./_inproc')(server);

const PW = 'Abc12345';
const mkUser = (u, role, party) => { const { salt, hash } = D.hashPw(PW); D.db.prepare('INSERT INTO users(username,role,active,name,salt,hash,phone_verified,party) VALUES(?,?,1,?,?,?,1,?)').run(u, role, u, salt, hash, party || null); return u; };
const ins = (sql, ...a) => D.db.prepare(sql).run(...a);
mkUser('owner1', 'portal', 'OW-1');
mkUser('owner2', 'portal', 'OW-2');
mkUser('ops1', 'operations');
ins("INSERT INTO parties(code,name,type,status,approval) VALUES('SP-OLD','مزود قديم','مورد','نشط','معتمد')");
ins("INSERT INTO parties(code,name,type,status,approval) VALUES('SP-NEW','مزود جديد','مورد','نشط','معتمد')");
ins("INSERT INTO parties(code,name,type,status,approval) VALUES('OW-1','مالك أول','مالك فرد','نشط','معتمد')");
ins("INSERT INTO parties(code,name,type,status,approval) VALUES('OW-2','مالك تاني','مالك فرد','نشط','معتمد')");
ins("INSERT INTO trucks(code,head_plate,status,supplier) VALUES('TR-OWN','OWN-1','نشط','SP-OLD')");
ins("INSERT INTO trucks(code,head_plate,status,supplier) VALUES('TR-BUSY','OWN-2','نشط','SP-OLD')");
ins("INSERT INTO operations(code,truck,status) VALUES('OP-B','TR-BUSY','في الطريق')");
ins("INSERT INTO truck_owner_links(truck,owner_party,share_pct,status,created_at) VALUES('TR-OWN','OW-1',100,'نشط','2026-12-01T08:00:00Z')");
ins("INSERT INTO truck_owner_links(truck,owner_party,share_pct,status,created_at) VALUES('TR-BUSY','OW-1',100,'نشط','2026-12-01T08:00:00Z')");
ins("INSERT INTO vendor_truck_links(truck,supplier,status,from_at,by_user,reason,created_at,updated_at) VALUES('TR-OWN','SP-OLD','نشط','2026-12-01T08:00:00Z','seed','ربط أولي','2026-12-01T08:00:00Z','2026-12-01T08:00:00Z')");
ins("INSERT INTO vendor_truck_links(truck,supplier,status,from_at,by_user,reason,created_at,updated_at) VALUES('TR-BUSY','SP-OLD','نشط','2026-12-01T08:00:00Z','seed','ربط أولي','2026-12-01T08:00:00Z','2026-12-01T08:00:00Z')");

const cookieOf = (r) => { const sc = r.headers && (r.headers['Set-Cookie'] || r.headers['set-cookie']); const a = Array.isArray(sc) ? sc : (sc ? [sc] : []); return a.map((x) => String(x).split(';')[0]).join('; '); };
const login = async (u) => cookieOf(await call('POST', '/api/login', { body: { username: u, password: PW } }));
const supplierOf = (code) => { const r = D.db.prepare('SELECT supplier FROM trucks WHERE code=?').get(code); return r ? r.supplier : null; };

server.listen(0, '127.0.0.1', async () => {
  try {
    const ck1 = await login('owner1');
    ok(!!ck1, '٠) دخول المالك بجلسة حقيقية');
    sent.length = 0;
    const r1 = await call('POST', '/api/portal/trucks/TR-OWN/transfer', { cookie: ck1, body: { supplier: 'SP-NEW' } });
    ok(r1.status === 200, '١) المالك نقل عربيته بنفسه ⇒ ٢٠٠', r1.status + ' ' + String(r1.body).slice(0, 200));
    ok(supplierOf('TR-OWN') === 'SP-NEW', '١ب) العربية بقت للمزود الجديد فورًا (مفيش انتظار موافقة)', supplierOf('TR-OWN'));

    const h = D.db.prepare("SELECT supplier,status,by_user,from_at FROM vendor_truck_links WHERE truck='TR-OWN' ORDER BY id").all();
    const ended = h.filter((x) => x.status === 'منتهي'), act = h.filter((x) => x.status === 'نشط');
    ok(ended.length === 1 && ended[0].supplier === 'SP-OLD', '٢) الربط القديم اتقفل «منتهي»', JSON.stringify(ended));
    ok(act.length === 1 && act[0].supplier === 'SP-NEW' && act[0].by_user === 'owner1', '٢ب) الربط الجديد نشط ومكتوب مين عمله (المالك)', JSON.stringify(act));

    const toOld = sent.filter((x) => (x.ids || []).includes(11)), toNew = sent.filter((x) => (x.ids || []).includes(22));
    ok(toOld.length >= 1 && /خرجت/.test(toOld[0].n.title), '٣) المزود القديم اتبعتله إشعار خروج', JSON.stringify(toOld.map((x) => x.n.title)));
    ok(toNew.length >= 1 && /اتضافت/.test(toNew[0].n.title), '٣ب) المزود الجديد اتبعتله إشعار استلام', JSON.stringify(toNew.map((x) => x.n.title)));

    const ck2 = await login('owner2');
    const r2 = await call('POST', '/api/portal/trucks/TR-OWN/transfer', { cookie: ck2, body: { supplier: 'SP-OLD' } });
    ok(r2.status === 403, '٤) مالك تاني على نفس العربية ⇒ ٤٠٣', r2.status);

    const ck3 = await login('owner1');
    const r3 = await call('POST', '/api/portal/trucks/TR-BUSY/transfer', { cookie: ck3, body: { supplier: 'SP-NEW' } });
    ok(r3.status === 409, '٥) عربية في الخدمة مااتنقلتش ⇒ ٤٠٩', r3.status);
    ok(supplierOf('TR-BUSY') === 'SP-OLD', '٥ب) المزود فضل زي ما هو', supplierOf('TR-BUSY'));

    let reqs = -1; try { reqs = D.db.prepare("SELECT count(*) c FROM link_requests").get().c; } catch (e) { reqs = 0; }
    ok(reqs === 0, '٦) مفيش طلب موافقة/مراجعة اتفتح — النقل حر', reqs);
  } catch (e) { fail++; console.log('✗ استثناء: ' + (e && e.message)); }
  console.log('RESULT VENDOR-TRUCK-OWNER-FREE-TRANSFER pass=' + pass + ' fail=' + fail);
  process.exit(fail ? 1 : 0);
});
