'use strict';
// ============================================================================
// test/uj-div-notify-price.test.js
// TEST-EDIT-CITES-DECISION: 221762140 — «إشعار التحويلة: يتصلح حتى لو مفيش واقعة.
//   العميل يشوف سعره بس، والتشغيل والإدارة يشوفوا السعرين.»
// قاعدة 187: CLIENT-NEVER-SEE-SUPPLIER-PRICE
// العيب اللي التيست ده بيمنعه: notifyDiversion كانت بتجمع التشغيل والعميل في قائمة واحدة
//   وتبعت لهم نص واحد فيه «عميل X / مورد Y» — فسعر المورد كان يوصل للعميل.
//   node test/uj-div-notify-price.test.js
// ============================================================================
const fs = require('node:fs'); const path = require('node:path'); const os = require('node:os');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + x : '')); } else { pass++; console.log('✓ ' + l); } };

const DIR = path.join(os.homedir(), '.dz-test-div-notify');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

const D = require('../db');
D.db.prepare("INSERT INTO offers(code,date,client,from_place,to_place,status) VALUES('OF-DIV-1','2026-12-22','CD-DIV','القاهرة','الإسكندرية','جديد')").run();
D.db.prepare("INSERT INTO operations(code,offer,status,to_place_id,c_cur,s_cur) VALUES('OP-DIV-1','OF-DIV-1','في الطريق',NULL,'EGP','EGP')").run();

// اعتراض على الإشعارات: بنسجّل كل نداء بجمهوره
const sent = [];
const NOTIFY = {
  staffExact: () => [101, 102],
  party: (code) => (String(code) === 'CD-DIV' ? [901] : []),
  notify: (ids, n) => { sent.push({ ids: ids.slice(), title: n.title, body: n.body }); },
  safe: (fn) => { try { fn(); } catch (e) { } },
};
const nPath = require.resolve('../notify'); require.cache[nPath] = { id: nPath, filename: nPath, loaded: true, exports: NOTIFY };
try { const fPath = require.resolve('../notifyfail'); require.cache[fPath] = { id: fPath, filename: fPath, loaded: true, exports: { record: () => { } } }; } catch (e) { }

const TD = require('../tripdiversion');
const SUPPLIER = '9,500';   // رقم المورد اللي مينفعش يوصل للعميل
const CLIENT = '12,000';    // رقم العميل
const full = 'النقلة OP-DIV-1: تحويلة — عميل ' + CLIENT + ' EGP / مورد ' + SUPPLIER + ' EGP. محتاجة اعتماد.';
const clientOnly = 'النقلة OP-DIV-1: التحويلة اتسعّرت — فرق سعرك ' + CLIENT + ' EGP. مستنية اعتماد.';

// ١) مفيش واقعة: لسه لازم يتصلح — العميل مايشوفش رقم المورد
sent.length = 0;
TD.notifyDiversion({ id: 1, op: 'OP-DIV-1' }, 'تحويلة اتسعّرت', full, 'div-price', clientOnly);
const staffMsgs = sent.filter((m) => m.ids.includes(101));
const clientMsgs = sent.filter((m) => m.ids.includes(901));
ok(staffMsgs.length === 1, 'التشغيل/الإدارة واخدين رسالة واحدة', String(staffMsgs.length));
ok(clientMsgs.length === 1, 'العميل واخد رسالة واحدة', String(clientMsgs.length));
ok(staffMsgs[0] && staffMsgs[0].body.includes(SUPPLIER) && staffMsgs[0].body.includes(CLIENT), 'رسالة التشغيل فيها السعرين', staffMsgs[0] && staffMsgs[0].body);
ok(clientMsgs[0] && !clientMsgs[0].body.includes(SUPPLIER), 'رسالة العميل مفيهاش رقم المورد', clientMsgs[0] && clientMsgs[0].body);
ok(clientMsgs[0] && clientMsgs[0].body.includes(CLIENT), 'رسالة العميل فيها سعره', clientMsgs[0] && clientMsgs[0].body);
ok(sent.every((m) => !(m.ids.includes(101) && m.ids.includes(901))), 'مفيش رسالة واحدة بجمهور مختلط (تشغيل + عميل)', JSON.stringify(sent.map((m) => m.ids)));

// ٢) لو مفيش نص للعميل: صفر رسائل للعميل (مش نبعت الكامل احتياطيًا)
sent.length = 0;
TD.notifyDiversion({ id: 2, op: 'OP-DIV-1' }, 'تحويلة اتسعّرت', full, 'div-price');
ok(sent.filter((m) => m.ids.includes(901)).length === 0, 'من غير clientBody: صفر رسائل للعميل', String(sent.length));
ok(sent.filter((m) => m.ids.includes(101)).length === 1, 'من غير clientBody: التشغيل لسه بياخد رسالته', String(sent.length));

console.log(fail ? '\nFAILED ' + fail + ' — ' + pass + ' ناجح' : '\nOK — ' + pass + ' فحص: إشعار التحويلة جمهورين منفصلين، والعميل مايشوفش سعر المورد');
process.exit(fail ? 1 : 0);
