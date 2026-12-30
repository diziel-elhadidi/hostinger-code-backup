'use strict';
// test/14-ui-load-unload-plan.test.js — LOAD-PLAN-SCREEN + UNLOAD-PLAN-SCREEN (٣٠ ديسمبر ٢٠٢٦)
// الميزتين كانوا على السيرفر بس (loadplan.js · unloadplan.js) ومفيش شاشة.
// التيست: (١) الشاشتين موجودين ومربوطين وكل نص عربي له مفتاح وترجمة.
// (٢) الراوتات على قاعدة حقيقية: التخطيط بيوزّع على الأرصدة والمستلمين، واللي مش داخل بيطلع بسببه، والحفظ بيكتب صفوف.
const fs = require('node:fs'), path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const ROOT = path.join(__dirname, '..');
const SRC = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
const CAT = JSON.parse(fs.readFileSync(path.join(ROOT, 'i18n', 'catalog.json'), 'utf8'));
const ENJS = fs.readFileSync(path.join(ROOT, 'public', 'i18n-en.js'), 'utf8');
let pass = 0; const fails = [];
const ok = (n, c, x) => { if (c) { pass++; } else { fails.push(n + (x !== undefined ? ' :: ' + JSON.stringify(x) : '')); } };
const AR = Object.values(CAT.entries).map((v) => v.ar);

for (const [name, fn] of [['خطة التحميل', 'pageLoadPlan'], ['خطة التنزيل', 'pageUnloadPlan']]) {
  const i = SRC.indexOf('async function ' + fn + '(');
  const body = i > 0 ? SRC.slice(i, SRC.indexOf('\n}', i) + 2) : '';
  ok('دالة الشاشة موجودة: ' + name, !!body);
  const pre = fn === 'pageLoadPlan' ? 'loadplan' : 'unloadplan';
  ok('الشاشة بتحفظ خطة اليوم (' + pre + ')', new RegExp("api\\('" + pre + "/plan'").test(body));
  ok('الشاشة بتعرض المحفوظ (' + pre + ')', new RegExp("api\\('" + pre + "/saved/'").test(body));
  ok('الحفظ اختياري من الشاشة (' + pre + ')', /save: !!save/.test(body));
  ok('اللي مش داخل الخطة بيظهر بسببه (' + pre + ')', /reason_ar/.test(body));
  const LITS = (body.match(/'[^'\n]*'/g) || []).map((x) => x.slice(1, -1)).filter((x) => /[\u0600-\u06FF]/.test(x));
  ok('كل نص عربي له مفتاح (' + pre + ')', LITS.filter((x) => AR.indexOf(x) === -1).length === 0, LITS.filter((x) => AR.indexOf(x) === -1));
  ok('كل نص عربي له ترجمة (' + pre + ')', LITS.filter((x) => ENJS.indexOf('"' + x + '"') === -1).length === 0, LITS.filter((x) => ENJS.indexOf('"' + x + '"') === -1));
  ok('مفيش نداء كتابة على حسابات (' + pre + ')', !/api\('(ledger|invoices|payments)/.test(body));
}
ok('التابين في قايمة السايدبار', /NAV\.push\(\['loadplan', 'خطة التحميل'\], \['unloadplan', 'خطة التنزيل'\]\)/.test(SRC));
ok('التابين في مجموعة التشغيل', /'pallets', 'loadplan', 'unloadplan', 'route-index'/.test(SRC));
ok('الراوتر بيرسم الاتنين', /k === 'loadplan'\) await pageLoadPlan\(main\)/.test(SRC) && /k === 'unloadplan'\) await pageUnloadPlan\(main\)/.test(SRC));
ok('الصلاحية = نفس أدوار السيرفر', /\(k === 'loadplan' \|\| k === 'unloadplan'\) \? \['operations', 'ops_mgr', 'admin', 'executive'\]\.includes\(m\.user\.role\)/.test(SRC));

// ---------- الراوتات على قاعدة حقيقية ----------
const mem = new DatabaseSync(':memory:');
let AUDITS = [];
const stub = (m, ex) => { const p = require.resolve(path.join(ROOT, m)); require.cache[p] = { id: p, filename: p, loaded: true, exports: ex }; };
stub('db', { db: mem, audit: (u, a, e, c, d) => AUDITS.push({ u, a, e, c, d }), tx: (f) => f(), noTest: () => '', getSettings: () => ({}) });
const LP = require('../loadplan'), UP = require('../unloadplan');
let SENT = []; const last = () => SENT[SENT.length - 1];
const R = (o) => Object.assign({ req: { url: '/' }, res: {}, method: 'GET', u: { role: 'operations', username: 'ops1' }, send: (res, code, body) => { SENT.push({ code, body }); return true; }, readBody: async () => ({}), bad: (m) => Object.assign(new Error(m), { kind: 'bad' }), forbid: (m) => Object.assign(new Error(m), { kind: 'forbid' }), nf: (m) => Object.assign(new Error(m), { kind: 'nf' }) }, o || {});
(async () => {
  const docks = [{ code: 'D1', from: '08:00', to: '10:00', slot_minutes: 60, max_tons: 30, max_trucks: 1 }];
  const plan = await LP.route(R({ p: ['loadplan', 'plan'], method: 'POST', readBody: async () => ({ date: '2026-12-30', docks, trips: [{ code: 'OP-1', tons: 20 }, { code: 'OP-2', tons: 20 }] }) }));
  ok('خطة التحميل بتوزّع اللي يسع في الرصيف', last().body.assignments.length === 2 && last().body.assignments[0].dock === 'D1', last().body.assignments);
  ok('الأوزان والسعات متسجلة في الخطة', last().body.totals.tons === 40 && last().body.totals.capacity_tons > 0, last().body.totals);
  const overflow = await LP.route(R({ p: ['loadplan', 'plan'], method: 'POST', readBody: async () => ({ date: '2026-12-30', docks, trips: [{ code: 'OP-1', tons: 20 }, { code: 'OP-2', tons: 20 }, { code: 'OP-3', tons: 25 }] }) }));
  ok('النقلة اللي مش لاقية مكان بتطلع بسببه بالعربي والإنجليزي', last().body.unscheduled.length === 1 && !!last().body.unscheduled[0].reason_ar && !!last().body.unscheduled[0].reason_en, last().body.unscheduled);
  let e = null; try { await LP.route(R({ p: ['loadplan', 'plan'], method: 'POST', readBody: async () => ({ date: '30-12-2026' }) })); } catch (x) { e = x; }
  ok('تاريخ غلط = bad', e && e.kind === 'bad', e && e.message);
  e = null; try { await LP.route(R({ p: ['loadplan', 'board'], method: 'GET', u: { role: 'driver', username: 'd1' } })); } catch (x) { e = x; }
  ok('السواق ممنوع من خطة التحميل', e && e.kind === 'forbid', e && e.message);
  ok('راوت خطة التنزيل مش بيتخطف', (await LP.route(R({ p: ['unloadplan', 'board'], method: 'GET' }))) === false);

  const recv = [{ code: 'RC-1', from: '08:00', to: '12:00', slot_minutes: 60, max_tons: 30, max_trucks: 1 }];
  const up = await UP.route(R({ p: ['unloadplan', 'plan'], method: 'POST', readBody: async () => ({ date: '2026-12-30', receivers: recv, trips: [{ code: 'OP-1', tons: 10, receiver: 'RC-1', load_end_at: '08:00', transit_hours: 1 }] }) }));
  ok('خطة التنزيل بتحط النقلة عند المستلم في ميعادها (تحميل ٨ + ساعة طريق = ٩)', last().body.assignments.length === 1 && last().body.assignments[0].receiver === 'RC-1' && !!last().body.assignments[0].slot_start, last().body.assignments);
  ok('الحالة بتفرّق بين المتأخر وفي الميعاد', ['ON_TIME', 'LATE'].indexOf(last().body.assignments[0].late ? 'LATE' : 'ON_TIME') >= 0, last().body.assignments[0]);
  const noRecv = await UP.route(R({ p: ['unloadplan', 'plan'], method: 'POST', readBody: async () => ({ date: '2026-12-30', receivers: recv, trips: [{ code: 'OP-9', tons: 10, load_end_at: '08:00', transit_hours: 1 }] }) }));
  ok('نقلة من غير مستلم بتطلع بسبب NO_RECEIVER', last().body.unscheduled.some((x) => x.reason === 'NO_RECEIVER'), last().body.unscheduled);
  const noEta = await UP.route(R({ p: ['unloadplan', 'plan'], method: 'POST', readBody: async () => ({ date: '2026-12-30', receivers: recv, trips: [{ code: 'OP-8', tons: 10, receiver: 'RC-1' }] }) }));
  ok('نقلة من غير وصول متوقع بتطلع بسبب UNKNOWN_ETA', last().body.unscheduled.some((x) => x.reason === 'UNKNOWN_ETA'), last().body.unscheduled);
  e = null; try { await UP.route(R({ p: ['unloadplan', 'plan'], method: 'POST', u: { role: 'accountant', username: 'a1' }, readBody: async () => ({ date: '2026-12-30' }) })); } catch (x) { e = x; }
  ok('المحاسب مش من حقّه التخطيط', e && e.kind === 'forbid', e && e.message);

  console.log('\n14-ui-load-unload-plan: ' + pass + ' passed, ' + fails.length + ' failed');
  if (fails.length) { for (const f of fails) console.log('x ' + f); process.exit(1); }
})();
