'use strict';
// test/seo-speed-geo.test.cjs — UJ-SEO-5 (قياس سرعة مسجّل) + UJ-GEO-7 (بيانات منظمة للموديلات)
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x ? ' — ' + x : '')); } else { pass++; console.log('ok ' + l); } };
const DIR = path.join(os.homedir(), '.dz-test-seo-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'X', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { }, install: () => { } } }; } catch (e) { }
const D = require('../db');
const SP = require('../speed');
const SEO = require('../seo');

(async () => {
  // ---------- UJ-SEO-5 ----------
  const fake = async (p) => ({ status: 200, bytes: p === '/trucks' ? 40000 : 12000, ms: p === '/prices' ? 900 : 40, ok: true });
  const out = await SP.measure({ base: 'http://127.0.0.1:1', fetch: fake });
  ok(out.rows.length === SP.PATHS.length, 'القياس بيغطي كل الصفحات', String(out.rows.length));
  ok(out.all_ok === true, 'كل الصفحات رجعت 200');
  ok(out.rows.every((r) => r.ms >= 0 && r.bytes > 0), 'كل صف فيه زمن وحجم');
  ok(out.rows.find((r) => r.path === '/prices').ms === 900, 'الزمن مسجّل بالملي', String(out.rows.find((r) => r.path === '/prices').ms));
  ok(out.rows.find((r) => r.path === '/trucks').kb === 39.1, 'الحجم بالكيلوبايت', String(out.rows.find((r) => r.path === '/trucks').kb));

  // الميزانية من الإعدادات: صفر = مفيش حكم
  let b = SP.budget();
  ok(b.ms === 0 && b.kb === 0, 'ميزانية افتراضية صفر = مفيش حكم');
  const noSlow = await SP.measure({ base: 'x', fetch: fake });
  ok(noSlow.slow.length === 0, 'من غير ميزانية مفيش صفحة متعلمة «بطيئة»');
  D.setSetting('seo_speed_budget_ms', 500);
  b = SP.budget();
  ok(b.ms === 500, 'الميزانية بتتقرا من الإعدادات');
  const slow = await SP.measure({ base: 'x', fetch: fake });
  ok(slow.slow.length === 1 && slow.slow[0] === '/prices', 'الصفحة اللي عدّت الميزانية بتتعلم', JSON.stringify(slow.slow));

  // فشل صفحة
  const badFetch = async (p) => (p === '/cargo' ? { status: 500, bytes: 10, ms: 20, ok: false } : { status: 200, bytes: 1000, ms: 10, ok: true });
  const failRun = await SP.measure({ base: 'x', fetch: badFetch });
  ok(failRun.all_ok === false && failRun.rows.find((r) => r.path === '/cargo').ok === false, 'صفحة فاشلة بتتسجل مش بتخفي');

  const h = SP.history();
  ok(h.length >= 3, 'التاريخ محفوظ لكل جولة', String(h.length));
  ok(h.every((x) => x.avg_ms >= 0), 'التاريخ فيه متوسط الزمن');
  const last = SP.lastRun();
  ok(last && last.rows.length === SP.PATHS.length, 'آخر جولة بترجع بتفاصيلها');

  const cntBefore = D.db.prepare('SELECT COUNT(*) n FROM seo_speed').get().n;
  ok(cntBefore >= SP.PATHS.length * 3, 'كل قياس بيتخزن صف لكل صفحة', String(cntBefore));

  // راوت
  let outR = null, code = 0;
  const send = (res, c, o) => { code = c; outR = o; };
  const forbid = (m) => { const e = new Error(m); e.status = 403; throw e; };
  const bad = (m) => { const e = new Error(m); e.status = 400; throw e; };
  const handled = await SP.route({ req: {}, res: {}, p: ['seo', 'speed'], method: 'GET', u: { role: 'operations' }, send, forbid, bad });
  ok(handled === true && outR.ok && outR.last, 'GET /api/seo/speed بيرجع آخر جولة والتاريخ');
  let f = false; try { await SP.route({ req: {}, res: {}, p: ['seo', 'speed'], method: 'GET', u: { role: 'client' }, send, forbid, bad }); } catch (e) { f = e.status === 403; }
  ok(f, 'دور مش موظف = 403');

  // ---------- UJ-GEO-7 ----------
  const t = SEO.TRUCKS[0];
  const ld = SEO.vehicleLd(t, 'https://diziel.app');
  ok(Array.isArray(ld['@type']) && ld['@type'].includes('Product') && ld['@type'].includes('Vehicle'), 'البيانات المنظمة Product + Vehicle', JSON.stringify(ld['@type']));
  ok(ld.name === t.n && ld.url === 'https://diziel.app/trucks/' + t.s, 'الاسم والرابط من نفس صفحة النوع');
  ok(!('offers' in ld), 'مفيش Offer بسعر مختلق');
  ok(ld.isRelatedTo && ld.isRelatedTo['@type'] === 'Service', 'مرتبط بخدمة النقل');
  const html = SEO.truckPage('https://diziel.app', t);
  ok(html.includes('application/ld+json'), 'الصفحة فيها JSON-LD');
  ok(html.includes('"Vehicle"') && html.includes('"Product"'), 'البيانات المنظمة ظاهرة في HTML الصفحة');
  ok(html.includes('"FAQPage"'), 'FAQ لسه موجود جنبها');

  console.log('\n' + (fail ? 'FAILED' : 'ALL PASS') + ' — ' + pass + ' ok / ' + fail + ' failed');
  try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) { }
  process.exit(fail ? 1 : 0);
})();
