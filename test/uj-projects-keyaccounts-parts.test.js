'use strict';
// test/uj-projects-keyaccounts-parts.test.js — 2026-12-20 (دفعة تانية)
//   #/projects    — المشاريع (GET /api/projects + /api/tasks)
//   #/keyaccounts — كبار العملاء (UJ-KA-3 · UJ-KA-8 · UJ-KA-10)
//   #/parts       — قطع الغيار (UJ-PT-01 · UJ-PT-02 · UJ-PT-03)
// الفحص: الشاشات موجودة ومربوطة بالراوت والقايمة بصلاحيتها، ومساراتها نفسها بترد بالصلاحية الصح،
// والسلوك اللي بيقوله البند (أولوية الإسناد · الرصيد من الحركات · حد إعادة الطلب) شغال.
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('ok ' + l); } };

const DIR = path.join(os.homedir(), '.dz-test-uj-pkp');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }
try { const ip = require.resolve('../itperms'); require.cache[ip] = { id: ip, filename: ip, loaded: true, exports: { isOwner: (u) => !!u && String(u.username) === 'owner', adminOwnerReady: () => true } }; } catch (e) { }

const D = require('../db');
const APP = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');

const HttpErr = class extends Error { constructor(s, m) { super(m); this.status = s; } };
const forbid = (m = 'غير مسموح') => new HttpErr(403, m), nf = (m = 'غير موجود') => new HttpErr(404, m), bad = (m) => new HttpErr(400, m);
function mkRes() { const r = {}; r.writeHead = (s, h) => { r.status = s; r.headers = h || {}; }; r.end = (b) => { r.body = b; }; return r; }
const send = (res, status, body) => { res.writeHead(status); res.end(body); };
const readBody = async (req) => req._body || {};
const J = (res) => { if (res.body && typeof res.body === 'object') return res.body; try { return JSON.parse(res.body); } catch (e) { return {}; } };
const call = async (fn, ctx) => { try { await fn(ctx); return { threw: null }; } catch (e) { return { threw: e }; } };
const ctx = (p, method, u, body, url) => ({ req: { url: url || ('/api/' + p.join('/')), headers: {}, _body: body || {} }, res: mkRes(), p, method, u, send, readBody, forbid, bad, nf, url: new URL(url || ('https://x/api/' + p.join('/'))) });

(async () => {
  // ============ ١) الشاشات والربط ============
  ok(/async function pageProjects\(main\)/.test(APP), 'المشاريع: الشاشة pageProjects موجودة');
  ok(/api\('projects'\)/.test(APP) && /api\('tasks'\)/.test(APP), 'المشاريع: بتقرا من /api/projects و/api/tasks');
  ok(/async function pageKeyAccounts\(main\)/.test(APP), 'كبار العملاء: الشاشة موجودة');
  ok(/api\('key-accounts\/report'\)/.test(APP) && /api\('key-accounts\/tiers'\)/.test(APP) && /key-accounts\/priority\?client=/.test(APP), 'كبار العملاء: المسارات التلاتة مستخدمة');
  ok(/async function pageParts\(main\)/.test(APP), 'قطع الغيار: الشاشة موجودة');
  ok(/api\('parts'\)/.test(APP) && /api\('parts\/reorder'\)/.test(APP) && /parts\/moves\?item=/.test(APP) && /'parts\/items'/.test(APP) && /'parts\/issue'/.test(APP) && /'parts\/receive'/.test(APP), 'قطع الغيار: مسارات العرض والحركة مستخدمة');

  ok(/k === 'projects'\) \{ if \(parts\[1\] \|\|/.test(APP) && /await pageProjects\(main\)/.test(APP), 'الراوت: #/projects للشاشة، و#/projects/<كود> أو ?table=1 لشاشة الكيان');
  ok(/k === 'keyaccounts'\) await pageKeyAccounts\(main\)/.test(APP), 'الراوت: #/keyaccounts');
  ok(/k === 'parts'\) await pageParts\(main\)/.test(APP), 'الراوت: #/parts');

  ok(/\['projects', 'المشاريع'\]/.test(APP) && /\['keyaccounts', 'كبار العملاء'\]/.test(APP) && /\['parts', 'قطع الغيار'\]/.test(APP), 'القايمة: التلاتة مسجلين');
const _opsK = ((APP.match(/\['التشغيل',\s*\[([^\]]*)\]/) || [])[1] || '').split(',').map(x => x.trim().replace(/^'|'$/g, ''));
  const _salK = ((APP.match(/\['المبيعات والعملاء',\s*\[([^\]]*)\]/) || [])[1] || '').split(',').map(x => x.trim().replace(/^'|'$/g, ''));
  // ٣١/١٢/٢٠٢٦ (قرار محمد عبر main): تصنيف الكود هو الصح — المشاريع وقطع الغيار تحت «التشغيل»،
// وكبار العملاء تحت «المبيعات والعملاء». الفحص القديم كان بيثبّت ترتيب أول ٤/٣ مفاتيح في القايمة،
// والترتيب ده اتغيّر بعد كده (daily و project_members اتضافوا). الفحص بقى على العضوية مش الترتيب.
  ok(_opsK.includes('projects') && _opsK.includes('parts') && _salK.includes('keyaccounts'), 'القايمة: المشاريع وقطع الغيار تحت التشغيل، وكبار العملاء تحت المبيعات', { ops: _opsK.slice(0, 6), sales: _salK.slice(0, 4) });
  ok(/k === 'keyaccounts' \? \(!!m\.user\.is_owner \|\| \['admin', 'executive', 'sales'/.test(APP), 'الصلاحية: كبار العملاء زي canRead في keyaccounts.js');
  ok(/k === 'parts' \? \(!!m\.user\.is_owner \|\| \['admin', 'executive', 'operations'/.test(APP), 'الصلاحية: قطع الغيار زي canRead في parts.js');

  ['projects', 'keyaccounts'].forEach((n) => ok(!fs.existsSync(path.join(__dirname, '..', 'public', n + '.html')), 'مفيش public/' + n + '.html (الشاشة جوه app.js)'));
  // public/parts.html قديم وموجود أصلًا في الشجرة — بياخد ٤٠٤ لأي مستخدم مسجل، والشاشة الجديدة جوه app.js هي اللي بتوصل للمخزون.
  ok(/k === 'parts'\) await pageParts\(main\)/.test(APP), 'قطع الغيار: الشاشة جوه app.js (مش معتمدة على public/parts.html القديم)');

  // ============ ٢) كبار العملاء — السلوك ============
  const KA = require('../keyaccounts');
  KA.ensure();
  try { D.db.prepare("INSERT INTO parties(code,name,type,status,tier) VALUES(?,?,?,?,?)").run('CL-K1', 'شركة كبيرة', 'عميل', 'نشط', 'VIP'); } catch (e) { }
  try { D.db.prepare("INSERT INTO parties(code,name,type,status,tier) VALUES(?,?,?,?,?)").run('CL-N1', 'عميل عادي', 'عميل', 'نشط', ''); } catch (e) { }

  let rep = KA.report();
  ok(Array.isArray(rep.rows) && rep.rows.length === 0 && rep.tiers.length === 0, 'كبار العملاء: مفيش تصنيفات → تقرير فاضي (مش أصفار مضللة)', { rows: rep.rows.length, tiers: rep.tiers });
  ok(KA.priorityRank('CL-K1') === 9, 'كبار العملاء: من غير تصنيفات مفيش عميل كبير (٩ — عقد priorityOf)', KA.priorityRank('CL-K1'));

  await KA.route(ctx(['key-accounts', 'tiers'], 'POST', { username: 'owner', role: 'admin' }, { name: 'VIP', priority: 1 }));   // المالك بيعرّف التصنيف
  rep = KA.report();
  ok(rep.tiers.includes('VIP'), 'كبار العملاء: التصنيف اتضاف من مسار الشاشة', rep.tiers);
  ok(rep.rows.length === 1 && rep.rows[0].client === 'CL-K1', 'كبار العملاء: العميل المتصنّف بس هو اللي في التقرير', rep.rows.map(r => r.client));
  ok(rep.totals.clients === 1, 'كبار العملاء: الإجماليات متطابقة مع الصفوف', rep.totals);
  ok(KA.priorityRank('CL-K1') === 1 && KA.priorityRank('CL-N1') === 9, 'كبار العملاء: أولوية الإسناد ١ للكبير و٩ للعادي', [KA.priorityRank('CL-K1'), KA.priorityRank('CL-N1')]);
  const ord = KA.orderForAssignment([{ client: 'CL-N1' }, { client: 'CL-K1' }], (r) => r.client);
  ok(ord[0].client === 'CL-K1', 'كبار العملاء: طابور الإسناد بيبدأ بالكبير', ord.map(r => r.client));

  let r = await call(KA.route, ctx(['key-accounts', 'report'], 'GET', { username: 'x', role: 'driver' }));
  ok(!!r.threw && r.threw.status === 403, 'كبار العملاء: السواق ممنوع من التقرير (٤٠٣)', r.threw && r.threw.status);
  r = await call(KA.route, ctx(['key-accounts', 'report'], 'GET', { username: 's', role: 'sales' }));
  ok(!r.threw, 'كبار العملاء: المبيعات بتقرا التقرير');
  r = await call(KA.route, ctx(['key-accounts', 'tiers'], 'POST', { username: 's', role: 'sales' }, { name: 'X' }));
  ok(!!r.threw && r.threw.status === 403, 'كبار العملاء: المبيعات مش بتكتب تصنيفات (٤٠٣)', r.threw && r.threw.status);

  // ============ ٣) قطع الغيار — السلوك ============
  const P = require('../parts');
  P.ensure();
  const store = { username: 'store', role: 'operations' };
  // 2026-12-24: الصنف والحركة بقوا لازم يتبعوا مخزن (parts.js:183 و208) — التيست بيزرع المخزن الأول
  P.saveWarehouse({ code: 'WH-01', name: 'المخزن الرئيسي', owner: 'ديزل' }, store);
  const whId = P.warehouses()[0].id;
  P.saveItem({ code: 'FLT-01', name: 'فلتر زيت', unit: 'قطعة', min_qty: 5, reorder_qty: 10, warehouse_id: whId }, store);
  ok(P.itemOf(whId, 'FLT-01') && P.stockOf(whId, 'FLT-01').qty === 0, 'قطع الغيار: الصنف اتسجل والرصيد صفر (مفيش رصيد مكتوب بإيد)', P.stockOf(whId, 'FLT-01'));
  P.move({ warehouse_id: whId, item: 'FLT-01', kind: 'in', qty: 4, unit_cost: 120 }, store);
  ok(P.stockOf(whId, 'FLT-01').qty === 4, 'قطع الغيار: التوريد زوّد الرصيد لـ٤', P.stockOf(whId, 'FLT-01').qty);
  ok(P.items({})[0].below_min === true && P.reorderList().length === 1, 'قطع الغيار: ٤ ≤ الحد ٥ → ظهر في قايمة إعادة الطلب', P.reorderList());
  let thrown = null; try { P.move({ warehouse_id: whId, item: 'FLT-01', kind: 'out', qty: 9 }, store); } catch (e) { thrown = e; }
  ok(!!thrown && /الرصيد المتاح/.test(thrown.message), 'قطع الغيار: صرف أكبر من الرصيد مرفوض', thrown && thrown.message);
  const mv = P.move({ warehouse_id: whId, item: 'FLT-01', kind: 'out', qty: 2, truck: 'TR-1', operation: 'OP-1' }, store);
  ok(mv.stock === 2 && mv.below_min === true, 'قطع الغيار: الصرف قلّل الرصيد ولسه تحت الحد', mv);
  const moves = P.movesOf(whId, 'FLT-01', 10);
  ok(moves.length === 2 && moves[0].by === 'store', 'قطع الغيار: الحركة مسجّلة باسم اللي صرف', moves.map(m => m.by));

  r = await call(P.route, ctx(['parts'], 'GET', { username: 'd', role: 'driver' }));
  ok(!!r.threw && r.threw.status === 403, 'قطع الغيار: السواق ممنوع (٤٠٣)', r.threw && r.threw.status);
  const c2 = ctx(['parts'], 'GET', { username: 'a', role: 'accountant' });
  r = await call(P.route, c2);
  ok(!r.threw && c2.res.status === 200, 'قطع الغيار: المحاسب بيقرا المخزون');
  ok(J(c2.res).can_write === false, 'قطع الغيار: المحاسب can_write=false (قراءة بس)', J(c2.res).can_write);
  r = await call(P.route, ctx(['parts', 'items'], 'POST', { username: 'a', role: 'accountant' }, { code: 'X', name: 'Y' }));
  ok(!!r.threw && r.threw.status === 403, 'قطع الغيار: المحاسب مش بيعدّل المخزون (٤٠٣)', r.threw && r.threw.status);

  // تنبيه إعادة الطلب كان بيوّدي على /parts.html اللي بياخد ٤٠٤ لأي مستخدم مسجل — بقى يوّدي على الشاشة الجديدة
  const PARTS_SRC = fs.readFileSync(path.join(__dirname, '..', 'parts.js'), 'utf8');
  ok(/\/staff\/#\/parts/.test(PARTS_SRC) && /\/portal\/#\/parts/.test(PARTS_SRC) && !/url: '\/parts\.html'/.test(PARTS_SRC), 'قطع الغيار: تنبيه حد إعادة الطلب بيفتح #/parts مش /parts.html');

  // ============ ٤) المشاريع — المسار بيرجع صفوف ============
  ok(/\bprojects\b/.test(fs.readFileSync(path.join(__dirname, '..', 'schema.sql'), 'utf8')), 'المشاريع: جدول projects موجود في الـschema');
  ok(/projects: \{ title:'المشاريع'/.test(fs.readFileSync(path.join(__dirname, '..', 'meta.js'), 'utf8')), 'المشاريع: الكيان معرّف في meta (بيانات الـAPI هي الحقول)');

  console.log('\nالمشاريع · كبار العملاء · قطع الغيار: ' + pass + ' ناجح، ' + fail + ' فاشل');
  process.exit(fail ? 1 : 0);
})();
