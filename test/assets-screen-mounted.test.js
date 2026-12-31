'use strict';
// ============================================================================
// test/assets-screen-mounted.test.js — ASSETS-UNMOUNTED (طلع من سويب الانحدار، INFRA-SWEEP-20)
//   العيب: شاشة «الأصول والإهلاك» في القايمة بتنادي GET/POST /api/assets، وassets.js فيه
//   الراوتر والهاندلرز كاملين — بس server.js ماكانش بيوصّله بأي سطر، فكل نداء 404
//   (السويب: «زرار ميت: /api/assets مالوش راوتر»). الإصلاح: سطر توصيل واحد في سلسلة الراوتات.
//   القياس: الراوت بيتنادى على الموديول الحقيقي (نفس اللي server.js بيوصّله) ويرد ٢٠٠/٢٠١.
//   التشغيل: node test/assets-screen-mounted.test.js
// ============================================================================
const path = require('node:path');
const os = require('node:os');
const fs = require('node:fs');
let pass = 0, fail = 0;
const ok = (l, c, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 240) : '')); } else { pass++; console.log('ok ' + l); } };

const DIR = path.join(os.homedir(), '.dz-assets-mount');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'X', assertBoot: () => { }, assert: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

const A = require('../assets');
const SERVER = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
const APP = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');

const call = async (p, method, u, body) => {
  const res = { status: null, payload: null };
  const send = (r, code, payload) => { res.status = code; res.payload = payload; };
  const forbid = (m) => Object.assign(new Error(m || 'ممنوع'), { status: 403 });
  const nf = (m) => Object.assign(new Error(m || 'غير موجود'), { status: 404 });
  const req = { url: '/api/' + p.join('/'), method, headers: {} };
  let ret;
  try { ret = await A.route({ req, res, url: req.url, p, method, u, send, readBody: async () => (body || {}), forbid, nf }); }
  catch (e) { return { status: e.status || 500, payload: null, error: e.message, ret: null }; }
  return { status: res.status, payload: res.payload, ret };
};

(async () => {
  // ١) الموديول متوصّل فعلاً في السيرفر (وده كان العيب)
  ok('server.js بيوصّل راوت assets', /require\('\.\/assets'\)\.route\(/.test(SERVER));
  ok('الشاشة بتنادي /api/assets', /api\('assets'\)/.test(APP) && /api\('assets', \{ method: 'POST'/.test(APP));

  // ٢) قراءة الأصول بحساب مالي — نداء حقيقي على الراوتر
  const acc = { username: 'acc1', role: 'accountant' };
  const l0 = await call(['assets'], 'GET', acc);
  ok('GET /api/assets بحساب مالي ⇒ ٢٠٠', l0.status === 200 && l0.payload && Array.isArray(l0.payload.assets), JSON.stringify({ s: l0.status, e: l0.error }));
  ok('الراوت رجّع true للسيرفر (اتنفذ)', l0.ret === true, String(l0.ret));

  // ٣) إضافة أصل — نفس الجسم اللي الشاشة بتبعته
  const add = await call(['assets'], 'POST', acc, { code: 'FA-TEST-1', name: 'عربية نقل — أصل اختبار', cost: 600000, salvage: 60000, months: 60, start_month: '2026-12' });
  ok('POST /api/assets ⇒ ٢٠١ وأصل بكود', add.status === 201 && !!(add.payload && add.payload.asset && add.payload.asset.asset.code), JSON.stringify({ s: add.status, e: add.error }));
  const code = add.payload && add.payload.asset && add.payload.asset.asset.code;

  // ٤) الأصل ظهر في القايمة، والقيمة الدفترية = التكلفة - المجمع
  const l1 = await call(['assets'], 'GET', acc);
  const found = (l1.payload.assets || []).find((r) => r.asset.code === code);
  ok('الأصل الجديد ظاهر في القايمة', !!found, code);
  ok('القيمة الدفترية = التكلفة − المجمع المرحّل', !!found && Math.abs(found.book_value - (found.asset.cost - found.accumulated)) < 0.01, found && JSON.stringify({ bv: found.book_value, cost: found.asset.cost, acc: found.accumulated }));
  ok('القسط الشهري محسوب من depreciation.js', !!found && found.monthly > 0, found && found.monthly);

  // ٥) أصل واحد + ترحيل قسط شهر
  const one = await call(['assets', code], 'GET', acc);
  ok('GET /api/assets/:code ⇒ ٢٠٠', one.status === 200 && one.payload && one.payload.asset && one.payload.asset.code === code, JSON.stringify({ s: one.status, e: one.error }));
  const post = await call(['assets', code, 'post'], 'POST', acc, { period: '2026-12' });
  ok('POST /api/assets/:code/post ⇒ ٢٠٠ وقسط مرحّل', post.status === 200 && !!(post.payload && post.payload.posted && post.payload.posted.length), JSON.stringify({ s: post.status, p: post.payload && post.payload.posted, e: post.error }));

  // ٦) الصلاحية: دور غير مالي ممنوع
  const no = await call(['assets'], 'GET', { username: 'sales1', role: 'sales' });
  ok('دور غير مالي ⇒ ٤٠٣', no.status === 403, JSON.stringify({ s: no.status, e: no.error }));
  const anon = await call(['assets'], 'GET', null);
  ok('بدون تسجيل دخول ⇒ ٤٠٣', anon.status === 403, JSON.stringify({ s: anon.status, e: anon.error }));

  console.log('\nASSETS mounted: ' + pass + ' ok / ' + fail + ' bad');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('CRASH :: ' + (e && e.stack || e)); process.exit(1); });
