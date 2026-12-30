'use strict';
// test/UJ-CLIENT-15.test.js — UJ-CLIENT-15
// إلغاء الطلب من بوابة العميل: فترة سماح ١٠ دقايق بيتلغي فيها ذاتيًا · بعدها بيتحوّل واتساب ·
// رحلة الإدارة المفتوحة بتحدد المستحق · بعد الاتفاق بيتسجل طلب إلغاء · المقفول مايتلغيش تاني.
// التشغيل: node test/UJ-CLIENT-15.test.js
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('PASS UJ-CLIENT-15 · ' + l); } else { fail++; console.log('FAIL UJ-CLIENT-15 · ' + l + (x !== undefined ? ' :: ' + JSON.stringify(x) : '')); } };
const DIR = path.join(os.homedir(), '.dz-test-uj-client-15-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }
require(path.join(ROOT, 'db'));
const P = require(path.join(ROOT, 'portal'));
ok(typeof P.cancelRule === 'function', 'قاعدة الإلغاء موجودة في بوابة العميل (cancelRule)');

const fresh = P.cancelRule({ status: 'قيد التسعير', created_at: new Date().toISOString() });
ok(fresh.ok === true && fresh.minutes_left >= 0, 'طلب جديد بيتلغي ذاتيًا جوه فترة السماح', fresh);
const old = P.cancelRule({ status: 'قيد التسعير', created_at: new Date(Date.now() - 11 * 60000).toISOString() });
ok(old.ok === false && old.reason === 'window' && /واتساب/.test(String(old.error || '')), 'بعد ١٠ دقايق مفيش إلغاء ذاتي — بيحوّله للواتساب', old.reason);
const trip = P.cancelRule({ status: 'قيد التسعير', created_at: new Date().toISOString(), has_open_trip: true });
ok(trip.ok === false && trip.reason === 'trip_open', 'رحلة الإدارة المفتوحة ⇒ التشغيل بيحدد المستحق', trip.reason);
const agreed = P.cancelRule({ status: 'تم الاتفاق', created_at: new Date().toISOString(), accepted_quotes: 1 });
ok(agreed.ok === false && agreed.cancel_requested === true, 'بعد الاتفاق ⇒ طلب إلغاء بيتسجل ويتحوّل للتشغيل', agreed.reason);
const closed = P.cancelRule({ status: 'ملغي', created_at: new Date().toISOString() });
ok(closed.ok === false && closed.reason === 'closed' && closed.code === 400, 'طلب مقفول مايتلغيش تاني', closed.reason);

console.log('\n' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
