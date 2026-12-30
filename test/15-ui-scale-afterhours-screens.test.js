'use strict';
// test/15-ui-scale-afterhours-screens.test.js — SCALE-INTEGRATION + AFTER-HOURS-MONITOR SCREENS (٣٠ ديسمبر ٢٠٢٦)
// الشاشتين كانوا على السيرفر بس (scaleint.js · afterhours.js) ومفيش شاشة.
// التيست: (١) الشاشتين موجودين ومربوطين وكل نص عربي له مفتاح وترجمة.
// (٢) الراوتات على قاعدة حقيقية: قراءة ميزان بتتقبل/تترفض بحدودها، والنافذة بتتحفظ، والفحص بيرصد اللي خارج الوقت.
const fs = require('node:fs'), path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const ROOT = path.join(__dirname, '..');
const SRC = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
const CAT = JSON.parse(fs.readFileSync(path.join(ROOT, 'i18n', 'catalog.json'), 'utf8'));
const ENJS = fs.readFileSync(path.join(ROOT, 'public', 'i18n-en.js'), 'utf8');
let pass = 0; const fails = [];
const ok = (n, c, x) => { if (c) { pass++; } else { fails.push(n + (x !== undefined ? ' :: ' + JSON.stringify(x) : '')); } };
const AR = Object.values(CAT.entries).map((v) => v.ar);

for (const [fn, pre] of [['pageScaleReadings', 'scaleint'], ['pageAfterHours', 'afterhours']]) {
  const i = SRC.indexOf('async function ' + fn + '(');
  const body = i > 0 ? SRC.slice(i, SRC.indexOf('\n}\n', i) + 2) : '';
  ok('دالة الشاشة موجودة: ' + fn, !!body);
  ok('الشاشة بتقرا من راوتها (' + pre + ')', body.indexOf("api('" + pre) >= 0);
  const LITS = (body.match(/'[^'\n]*'/g) || []).map((x) => x.slice(1, -1)).filter((x) => /[\u0600-\u06FF]/.test(x));
  ok('كل نص عربي له مفتاح (' + pre + ')', LITS.filter((x) => AR.indexOf(x) === -1).length === 0, LITS.filter((x) => AR.indexOf(x) === -1));
  ok('كل نص عربي له ترجمة (' + pre + ')', LITS.filter((x) => ENJS.indexOf('"' + x + '"') === -1).length === 0, LITS.filter((x) => ENJS.indexOf('"' + x + '"') === -1));
  ok('مفيش نداء كتابة على حسابات (' + pre + ')', !/api\('(ledger|invoices|payments)/.test(body));
}
ok('الشاشة بتعرض حالة التكامل', /api\('scaleint\/status'\)/.test(SRC));
ok('الشاشة بتقرا قراءات النقلة', /api\('scaleint\/readings\/'/.test(SRC));
ok('الشاشة بتدخل قراءة ميزان', /api\('scaleint\/ingest'/.test(SRC));
ok('الفحص بيتحفظ من الشاشة', /api\('afterhours\/scan'/.test(SRC) && /save: !!save/.test(SRC));
ok('أوقات التشغيل للمخوّل بس', /canSet = \['admin', 'executive', 'ops_mgr'\]/.test(SRC));
ok('التابين في القايمة', /NAV\.push\(\['scaleint', 'قراءات الميزان'\], \['afterhours', 'متابعة بعد المواعيد'\]\)/.test(SRC));
ok('التابين في مجموعة التشغيل', /'scaleint', 'afterhours', 'route-index'/.test(SRC));
ok('الراوتر بيرسم الاتنين', /k === 'scaleint'\) await pageScaleReadings\(main\)/.test(SRC) && /k === 'afterhours'\) await pageAfterHours\(main\)/.test(SRC));
ok('صلاحية الميزان = نفس السيرفر', /k === 'scaleint' \? \['operations', 'ops_mgr', 'admin', 'executive', 'accountant', 'data'\]\.includes\(m\.user\.role\)/.test(SRC));
ok('صلاحية المتابعة = نفس السيرفر', /k === 'afterhours' \? \['operations', 'ops_mgr', 'admin', 'executive', 'followup'\]\.includes\(m\.user\.role\)/.test(SRC));

// ---------- الراوتات على قاعدة حقيقية ----------
const mem = new DatabaseSync(':memory:');
let AUDITS = [], SETTINGS = {};
const stub = (m, ex) => { const p = require.resolve(path.join(ROOT, m)); require.cache[p] = { id: p, filename: p, loaded: true, exports: ex }; };
stub('db', { db: mem, audit: (u, a, e, c, d) => AUDITS.push({ u, a, e, c, d }), tx: (f) => f(), noTest: () => '', getSettings: () => SETTINGS, setSetting: (k, v) => { SETTINGS[k] = v; } });
const SI = require('../scaleint'), AH = require('../afterhours');
let SENT = []; const last = () => SENT[SENT.length - 1];
const R = (o) => Object.assign({ req: { url: '/' }, res: {}, method: 'GET', u: { role: 'operations', username: 'ops1' }, send: (res, code, body) => { SENT.push({ code, body }); return true; }, readBody: async () => ({}), bad: (m) => Object.assign(new Error(m), { kind: 'bad' }), forbid: (m) => Object.assign(new Error(m), { kind: 'forbid' }), nf: (m) => Object.assign(new Error(m), { kind: 'nf' }) }, o || {});
(async () => {
  // الميزان
  const ing = await SI.route(R({ p: ['scaleint', 'ingest'], method: 'POST', readBody: async () => ({ ticket: 'T-1', operation: 'OP-1', side: 'LOAD', unit: 'طن', gross: 40, tare: 15, expected_tons: 25 }) }));
  ok('قراءة مطابقة للوزن المسجل بتتقبل', last().body.verdict.accepted === true, last().body.verdict);
  ok('الصافي محسوب (٤٠ − ١٥ = ٢٥)', Math.abs(last().body.reading.net_ton - 25) < 0.01, last().body.reading);
  ok('القبول بيتسجل في التدقيق', AUDITS.some((a) => a.a === 'scaleint_ingest'), AUDITS);
  const bad1 = await SI.route(R({ p: ['scaleint', 'ingest'], method: 'POST', readBody: async () => ({ ticket: 'T-2', operation: 'OP-1', side: 'LOAD', unit: 'طن', gross: 60, tare: 15, expected_tons: 25 }) }));
  ok('قراءة بعيدة عن المسجل بتترفض بسببه', last().body.verdict.accepted === false && !!last().body.verdict.code, last().body.verdict);
  const dup = await SI.route(R({ p: ['scaleint', 'ingest'], method: 'POST', readBody: async () => ({ ticket: 'T-1', operation: 'OP-1', side: 'LOAD', unit: 'طن', gross: 40, tare: 15 }) }));
  ok('نفس التذكرة تاني بتترفض (تكرار)', last().body.verdict.accepted === false, last().body.verdict);
  const rd = await SI.route(R({ p: ['scaleint', 'readings', 'op-1'], method: 'GET' }));
  ok('قراءات النقلة بترجع بالصافي والحالة', last().body.count >= 2 && last().body.rows.every((r) => r.net_ton != null && r.accepted != null), last().body.rows.length);
  const st = await SI.route(R({ p: ['scaleint', 'status'], method: 'GET' }));
  ok('حالة التكامل فيها آخر تحميل وعدد المقبول/المرفوض', !!last().body.last_load && last().body.counts && last().body.counts.accepted >= 1, last().body);
  let e = null; try { await SI.route(R({ p: ['scaleint', 'status'], method: 'GET', u: { role: 'driver', username: 'd1' } })); } catch (x) { e = x; }
  ok('السواق ممنوع من قراءات الميزان', e && e.kind === 'forbid', e && e.message);

  // المتابعة بعد المواعيد
  const w = await AH.route(R({ p: ['afterhours', 'window'], method: 'GET' }));
  ok('أوقات التشغيل بترجع من/إلى', !!last().body.window && !!last().body.window.from && !!last().body.window.to, last().body.window);
  const ws = await AH.route(R({ p: ['afterhours', 'window'], method: 'POST', u: { role: 'ops_mgr', username: 'm1' }, readBody: async () => ({ from: '08:00', to: '18:00' }) }));
  ok('حفظ أوقات التشغيل بيتم للمخوّل', last().body.ok === true && SETTINGS.ops_window.from === '08:00', SETTINGS.ops_window);
  ok('تغيير الأوقات بيتسجل في التدقيق', AUDITS.some((a) => a.a === 'afterhours_window'), AUDITS.map((a) => a.a));
  e = null; try { await AH.route(R({ p: ['afterhours', 'window'], method: 'POST', u: { role: 'operations', username: 'o1' }, readBody: async () => ({ from: '08:00', to: '18:00' }) })); } catch (x) { e = x; }
  ok('التشغيل مش مسموح له يغيّر الأوقات', e && e.kind === 'forbid', e && e.message);
  e = null; try { await AH.route(R({ p: ['afterhours', 'window'], method: 'POST', u: { role: 'admin', username: 'a1' }, readBody: async () => ({ from: 'xx' }) })); } catch (x) { e = x; }
  ok('وقت بصيغة غلط = bad', e && e.kind === 'bad', e && e.message);

  const sc = await AH.route(R({ p: ['afterhours', 'scan'], method: 'POST', readBody: async () => ({ date: '2026-12-30', window: { from: '08:00', to: '18:00', tz_offset_minutes: 120 }, events: [
    { operation: 'OP-1', kind: 'MOVE', at: '2026-12-30T23:00:00+02:00' },
    { operation: 'OP-1', kind: 'MOVE', at: '2026-12-30T23:30:00+02:00' },
    { operation: 'OP-2', kind: 'PING', at: '2026-12-30T10:00:00+02:00' },
    { operation: 'OP-3', kind: 'MOVE', at: '2026-12-30T23:00:00+02:00', approved_by: 'u9' }] }) }));
  const alerts = last().body.alerts;
  ok('الفحص بيرصد اللي خارج الوقت بس (OP-1)', alerts.length === 1 && alerts[0].operation === 'OP-1', alerts.map((a) => a.operation));
  ok('عدد الأحداث والخطورة وسبب التنبيه موجودين', alerts[0].count === 2 && alerts[0].severity === 'HIGH' && !!alerts[0].detail_ar && !!alerts[0].detail_en, alerts[0]);
  ok('الحدث جوه الوقت مش تنبيه (OP-2)', !alerts.some((a) => a.operation === 'OP-2'), alerts.map((a) => a.operation));
  ok('الموافقة المكتوبة مش تنبيه (OP-3)', !alerts.some((a) => a.operation === 'OP-3'), alerts.map((a) => a.operation));
  const scs = await AH.route(R({ p: ['afterhours', 'scan'], method: 'POST', readBody: async () => ({ date: '2026-12-30', save: true, window: { from: '08:00', to: '18:00', tz_offset_minutes: 120 }, events: [{ operation: 'OP-1', kind: 'MOVE', at: '2026-12-30T23:00:00+02:00' }] }) }));
  const savedRows = await AH.route(R({ p: ['afterhours', 'alerts', '2026-12-30'], method: 'GET' }));
  ok('الحفظ بيكتب التنبيهات والقراءة بترجعها', last().body.count === 1 && last().body.rows[0].operation === 'OP-1', last().body.rows);
  e = null; try { await AH.route(R({ p: ['afterhours', 'scan'], method: 'POST', u: { role: 'driver', username: 'd1' }, readBody: async () => ({}) })); } catch (x) { e = x; }
  ok('السواق ممنوع من المتابعة', e && e.kind === 'forbid', e && e.message);

  console.log('\n15-ui-scale-afterhours-screens: ' + pass + ' passed, ' + fails.length + ' failed');
  if (fails.length) { for (const f of fails) console.log('x ' + f); process.exit(1); }
})();
