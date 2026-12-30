'use strict';
// test/13-ui-carrierspecialty-screen.test.js — CARRIER-SPECIALTY-SCREEN-1230 (٣٠ ديسمبر ٢٠٢٦)
// الشاشة «تخصص الناقلين»: الميزة كانت مبنية على السيرفر (carrierspecialty.js) ومفيش ليها شاشة.
// التيست: (١) الشاشة موجودة ومربوطة وكل نص عربي ليه مفتاح وترجمة.
// (٢) الراوت على قاعدة حقيقية: الحساب من النقلات، الترتيب حسب الخط/البضاعة، إعادة الحساب للمخوّل بس، والتفصيل.
const fs = require('node:fs'), path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const ROOT = path.join(__dirname, '..');
const SRC = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
const CAT = JSON.parse(fs.readFileSync(path.join(ROOT, 'i18n', 'catalog.json'), 'utf8'));
const ENJS = fs.readFileSync(path.join(ROOT, 'public', 'i18n-en.js'), 'utf8');
let pass = 0; const fails = [];
const ok = (n, c, x) => { if (c) { pass++; } else { fails.push(n + (x !== undefined ? ' :: ' + JSON.stringify(x) : '')); } };

const i = SRC.indexOf('async function pageCarrierSpecialty(');
const FN = i > 0 ? SRC.slice(i, SRC.indexOf('\n}', i) + 2) : '';
ok('دالة الشاشة موجودة', !!FN);
ok('الشاشة بتقرا القايمة من السيرفر', /api\('carrierspecialty\/list'/.test(FN));
ok('الشاشة بتجيب تفصيل ناقل', /api\('carrierspecialty\/' \+ encodeURIComponent\(code\)\)/.test(FN));
ok('إعادة الحساب من الشاشة', /api\('carrierspecialty\/rebuild'/.test(FN));
ok('إعادة الحساب مش ظاهرة لكل الأدوار', /canRebuild = \['admin', 'executive', 'ops_mgr'\]/.test(FN));
ok('الفلترة بالخط والبضاعة', /lane=' \+ encodeURIComponent/.test(FN) && /cargo=' \+ encodeURIComponent/.test(FN));
ok('مفيش نداء كتابة على نقلات أو حسابات', !/api\('(operations|ledger|invoices)/.test(FN));
ok('التاب في قايمة السايدبار', /NAV\.push\(\['carrierspecialty', 'تخصص الناقلين'\]\)/.test(SRC));
ok('التاب في مجموعة المبيعات والعملاء', /'payterms', 'carrierspecialty'\]\]/.test(SRC));
ok('الراوت بيترسم', /k === 'carrierspecialty'\) await pageCarrierSpecialty\(main\)/.test(SRC));
ok('الصلاحية = نفس أدوار السيرفر', /k === 'carrierspecialty' \? \['operations', 'ops_mgr', 'admin', 'executive', 'fleet_mgr', 'data'\]\.includes\(m\.user\.role\)/.test(SRC));

const AR = Object.values(CAT.entries).map((v) => v.ar);
const LITS = (FN.match(/'[^'\n]*'/g) || []).map((x) => x.slice(1, -1)).filter((x) => /[\u0600-\u06FF]/.test(x));
ok('كل نص عربي في الشاشة موجود في الكتالوج', LITS.filter((x) => AR.indexOf(x) === -1).length === 0, LITS.filter((x) => AR.indexOf(x) === -1));
ok('كل نص عربي ليه ترجمة إنجليزية', LITS.filter((x) => ENJS.indexOf('"' + x + '"') === -1).length === 0, LITS.filter((x) => ENJS.indexOf('"' + x + '"') === -1));

// ---------- الراوت على قاعدة حقيقية ----------
const mem = new DatabaseSync(':memory:');
let AUDITS = [];
const stub = (m, ex) => { const p = require.resolve(path.join(ROOT, m)); require.cache[p] = { id: p, filename: p, loaded: true, exports: ex }; };
stub('db', { db: mem, audit: (u, a, e, c, d) => AUDITS.push({ u, a, e, c, d }), tx: (f) => f(), noTest: () => '', getSettings: () => ({}) });
const CS = require('../carrierspecialty');
mem.exec(`CREATE TABLE operations (code TEXT PRIMARY KEY, supplier TEXT, broker TEXT, truck TEXT, offer TEXT, cargo TEXT, status TEXT)`);
mem.exec(`CREATE TABLE offers (code TEXT PRIMARY KEY, from_place TEXT, to_place TEXT, cargo TEXT)`);
mem.exec(`CREATE TABLE trucks (code TEXT PRIMARY KEY, supplier TEXT)`);
mem.exec(`INSERT INTO offers VALUES ('OF-A','القاهرة','الإسكندرية','حديد'),('OF-B','القاهرة','أسيوط','أسمنت')`);
mem.exec(`INSERT INTO operations VALUES
 ('OP-1',NULL,'SP-1',NULL,'OF-A',NULL,'تم التسليم'),
 ('OP-2',NULL,'SP-1',NULL,'OF-A',NULL,'تم التسليم'),
 ('OP-3',NULL,'SP-1',NULL,'OF-A',NULL,'تم التسليم'),
 ('OP-4',NULL,'SP-2',NULL,'OF-B',NULL,'تم التسليم'),
 ('OP-5',NULL,'SP-2',NULL,'OF-A',NULL,'ملغاة')`);
const R = (o) => Object.assign({ req: { url: '/' }, res: {}, method: 'GET', u: { role: 'operations', username: 'ops1' }, send: (res, code, body) => { SENT.push({ code, body }); return true; }, readBody: async () => ({}), bad: (m) => Object.assign(new Error(m), { kind: 'bad' }), forbid: (m) => Object.assign(new Error(m), { kind: 'forbid' }), nf: (m) => Object.assign(new Error(m), { kind: 'nf' }) }, o || {});
let SENT = []; const last = () => SENT[SENT.length - 1];
(async () => {
  const rb = await CS.route(R({ p: ['carrierspecialty', 'rebuild'], method: 'POST', u: { role: 'ops_mgr', username: 'm1' } }));
  ok('إعادة الحساب بترجع عدد الناقلين', last().body.ok === true && last().body.suppliers === 2, last().body);
  ok('الحساب بيتسجل في التدقيق', AUDITS.some((a) => a.a === 'carrierspecialty_rebuild'), AUDITS);

  const l = await CS.route(R({ p: ['carrierspecialty', 'list'], method: 'GET' }));
  const list = last().body.list;
  ok('القايمة فيها الناقلين المحسوبين', list.length === 2, list.map((x) => x.supplier));
  const sp1 = list.find((x) => x.supplier === 'SP-1'), sp2 = list.find((x) => x.supplier === 'SP-2');
  ok('SP-1 متخصص خط القاهرة ← الإسكندرية (٣ نقلات)', sp1 && sp1.kind === 'LANE' && sp1.value.indexOf('القاهرة') === 0, sp1);
  ok('SP-2 عنده نقلة واحدة بس = جديد', sp2 && sp2.kind === 'NEW', sp2);
  ok('النقلة الملغاة مش محسوبة (SP-2 نقلاته = ١)', sp2 && sp2.trips === 1, sp2);

  const sep = /LANE_SEP = '([^']+)'/.exec(fs.readFileSync(path.join(ROOT, 'carrierspecialty.js'), 'utf8'))[1];
  const f = await CS.route(R({ p: ['carrierspecialty', 'list'], method: 'GET', req: { url: '/?lane=' + encodeURIComponent('القاهرة' + sep + 'الإسكندرية') } }));
  const ranked = last().body.list;
  ok('الفلترة بالخط بترجع اللي بيغطيه الأول', ranked.length > 0 && ranked[0].supplier === 'SP-1' && ranked[0].score > 0, ranked);

  const d = await CS.route(R({ p: ['carrierspecialty', 'SP-1'], method: 'GET' }));
  ok('تفصيل الناقل بيرجع خطوطه وبضاعته', last().body.row.detail && last().body.row.detail.lanes && Object.keys(last().body.row.detail.lanes).length > 0, last().body.row.detail);

  let e = null; try { await CS.route(R({ p: ['carrierspecialty', 'SP-404'], method: 'GET' })); } catch (x) { e = x; }
  ok('ناقل مش مصنّف = nf', e && e.kind === 'nf', e && e.message);

  e = null; try { await CS.route(R({ p: ['carrierspecialty', 'rebuild'], method: 'POST', u: { role: 'operations', username: 'o1' } })); } catch (x) { e = x; }
  ok('التشغيل مش مسموح له بإعادة الحساب', e && e.kind === 'forbid', e && e.message);

  e = null; try { await CS.route(R({ p: ['carrierspecialty', 'list'], method: 'GET', u: { role: 'driver', username: 'd1' } })); } catch (x) { e = x; }
  ok('السواق ممنوع من الشاشة', e && e.kind === 'forbid', e && e.message);

  e = null; try { await CS.route(R({ p: ['carrierspecialty', 'list'], method: 'GET', u: null })); } catch (x) { e = x; }
  ok('من غير دخول ممنوع', e && e.kind === 'forbid', e && e.message);

  ok('راوت تاني مش بيتخطف', (await CS.route(R({ p: ['payterms', 'terms'], method: 'GET' }))) === false);

  console.log('\n13-ui-carrierspecialty-screen: ' + pass + ' passed, ' + fails.length + ' failed');
  if (fails.length) { for (const f of fails) console.log('x ' + f); process.exit(1); }
})();
