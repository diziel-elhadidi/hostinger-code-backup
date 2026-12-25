'use strict';
// alert-throttle-hourly.test.js — ALERT-THROTTLE-HOURLY
// التنبيه المفتوح كان بيتقفل ويتفتح صف جديد كل ساعة بدل تذكير على نفس الصف — فالمشكلة الواحدة
// كانت بتتحول لسلسلة صفوف، والعدّاد (repeats) مابيوصفش الواقع. المطلوب: التذكير على نفس الصف.
const path = require('node:path'), fs = require('node:fs'), os = require('node:os');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('PASS ' + l); } else { fail++; console.log('FAIL ' + l + (x !== undefined ? ' :: ' + JSON.stringify(x) : '')); } };
const DIR = path.join(os.homedir(), '.dz-test-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
fs.writeFileSync(path.join(DIR, '.drill'), '');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }
const D = require(path.join(ROOT, 'db'));
const A = require(path.join(ROOT, 'monitor', 'alert'));
const tg = require(path.join(ROOT, 'monitor', 'tg'));
let calls = 0;
tg.send = async () => { calls++; return { ok: true, via: 'test' }; };
A.ensure(D);
const count = () => D.db.prepare('SELECT count(*) c FROM ops_alerts').get().c;
const openRows = (k) => D.db.prepare('SELECT * FROM ops_alerts WHERE key=? AND closed_at IS NULL').all(k);

(async () => {
  const t0 = 1700000000000;
  const r1 = await A.send({ D, key: 'k:1', title: 'عطل', body: 'تفاصيل', now: t0, dedupe_minutes: 60, env: {}, fetch: async () => ({}) });
  ok(r1.sent === true && calls === 1, 'أول تنبيه بيتبعت وصف واحد بيتفتح', { r1, calls });
  const r2 = await A.send({ D, key: 'k:1', title: 'عطل', body: 'تفاصيل', now: t0 + 10 * 60000, dedupe_minutes: 60, env: {}, fetch: async () => ({}) });
  ok(r2.deduped === true && r2.alert_id === r1.alert_id && calls === 1, 'جوه التهدئة: مفيش إرسال ولا صف جديد', { r2, calls });
  const r3 = await A.send({ D, key: 'k:1', title: 'عطل', body: 'تفاصيل', now: t0 + 2 * 3600000, dedupe_minutes: 60, env: {}, fetch: async () => ({}) });
  ok(r3.sent === true && calls === 2, 'بعد التهدئة بيتبعت تذكير', { r3, calls });
  ok(r3.reminder === true && r3.alert_id === r1.alert_id, 'التذكير على **نفس الصف** مش صف جديد', r3);
  ok(count() === 1, 'عدد صفوف التنبيه = ١ (مش صف لكل ساعة)', count());
  ok(openRows('k:1').length === 1, 'والصف لسه مفتوح واحد', openRows('k:1').length);
  const row = D.db.prepare('SELECT * FROM ops_alerts WHERE id=?').get(r1.alert_id);
  ok(row.repeats === 2, 'وعدّاد التكرار بقى ٢ (الأول + تذكير)', row.repeats);
  ok(row.closed_at === null, 'والصف ماقفلش — المشكلة لسه قايمة', row.closed_at);
  const r4 = await A.send({ D, key: 'k:1', title: 'عطل', body: 'تفاصيل', now: t0 + 4 * 3600000, dedupe_minutes: 60, env: {}, fetch: async () => ({}) });
  ok(r4.alert_id === r1.alert_id && D.db.prepare('SELECT repeats FROM ops_alerts WHERE id=?').get(r1.alert_id).repeats === 3, 'تذكير تالت كمان على نفس الصف', r4);
  A.close(D, 'k:1', t0 + 5 * 3600000);
  const r5 = await A.send({ D, key: 'k:1', title: 'عطل جديد', body: '', now: t0 + 6 * 3600000, dedupe_minutes: 60, env: {}, fetch: async () => ({}) });
  ok(r5.alert_id !== r1.alert_id && count() === 2, 'بعد الإغلاق: المشكلة الجديدة بتفتح صف جديد', { r5, count: count() });
  console.log('\n' + pass + ' ✓ / ' + fail + ' ✗');
  fs.rmSync(DIR, { recursive: true, force: true });
  process.exit(fail ? 1 : 0);
})();
