'use strict';
// test/sec-reviewer-gate-bypass.test.js — SEC-REVIEWER-GATE-BYPASS (2026-12-25، أمر محمد 253221122)
// البوابة كانت عند server.js:2167 جوه apiInner بعد ٧٤ راوتر موديول، فمسارات كتابة قبلها كانت بتعدّي لدور reviewer.
// الغطاء:
//   ١) reviewer على ١٢ مسار كتابة = 403 (كل واحد بالاسم)
//   ٢) reviewer على ٣ قراءات = 200 (ماليات · سجل تدقيق · عمليات)
//   ٣) logout لسه شغال لـreviewer
//   ٤) مفيش دور تاني اتأثر: كل أدوار meta/roles على البوابة + admin سلوكيًا على نفس المسارات
//   ٥) حسابات مراجعة المتاجر (play-review* + review_account=1) سلوكها زي ما كان: البوابة المبكرة مابتلمسهمش
//   ٦) حارس على المصدر: البوابة قبل أول راوت موديول، وسطر _playReview فضل في مكانه القديم
const fs = require('node:fs');
const path = require('node:path');
const { EventEmitter } = require('node:events');

const DIR = process.env.DZ_SECRG_DIR || require('./_drill').mk('secrg');
const ROOT = path.join(__dirname, '..');

function stubModules() {
  try {
    const ep = require.resolve('../envguard');
    require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } };
  } catch (e) { }
  try {
    const pp = require.resolve('../procsafe');
    require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } };
  } catch (e) { }
}

function envFor(dir) {
  process.env.DATA_DIR = dir;
  process.env.NODE_ENV = 'test';
  process.env.ADMIN_PASSWORD = 'Ot!pass1234';
  process.env.FEATURE_2FA = '0';
  process.env.COOKIE_SECURE = '0';
  process.env.BOOTFP_STORE = path.join(dir, 'bootfp.json');
}

fs.mkdirSync(DIR, { recursive: true });
envFor(DIR);
stubModules();

const D = require('../db');
try { D.db.exec('PRAGMA busy_timeout=5000'); } catch (e) { }
try { D.setSetting('twofa_gate_off', '1'); } catch (e) { }   // بوابة الـ2FA مش موضوع الاختبار
try { D.setSetting('portal_login_otp', false); } catch (e) { }   // دخول حساب البوابة بكلمة السر بس في الاختبار

const { server } = require('../server');
const RG = require('../reviewgate');
const M = require('../meta');
const R = require('../roles');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 300) : '')); } else { pass++; console.log('ok ' + l); } };

const cols = (t) => { try { return new Set(D.db.prepare('PRAGMA table_info("' + t + '")').all().map((r) => r.name)); } catch (e) { return new Set(); } };
function ins(t, o) { const have = cols(t); const k = Object.keys(o).filter((x) => have.has(x)); if (!k.length || !have.size) return null; return D.db.prepare('INSERT INTO "' + t + '" (' + k.map((x) => '"' + x + '"').join(',') + ') VALUES (' + k.map(() => '?').join(',') + ')').run(...k.map((x) => o[x])).lastInsertRowid; }
let pn = 0;
function user(name, role, opts) {
  const h = D.hashPw('pw-' + name);
  pn += 1;
  return ins('users', Object.assign({ username: name, name: name, role: role, salt: h.salt, hash: h.hash, active: 1, must_change: 0, email: name + '@gmail.com', email_verified: 1, phone: '0100000' + String(2000 + pn) }, opts || {}));
}

function call(method, url, opt) {
  opt = opt || {};
  return new Promise((resolve) => {
    const req = new EventEmitter();
    req.method = method; req.url = url;
    req.headers = Object.assign({ 'content-type': 'application/json', 'x-requested-with': 'app', 'user-agent': 'secrg-test/1.0' }, opt.headers || {});
    if (opt.cookie) req.headers.cookie = opt.cookie;
    req.socket = { remoteAddress: opt.ip || '9.9.9.9' };
    req.destroy = () => { };
    let done = false;
    const finish = (v) => { if (!done) { done = true; resolve(v); } };
    const res = {
      status: 0, headers: {}, body: '',
      setHeader(k, v) { this.headers[k] = v; },
      getHeader(k) { return this.headers[k]; },
      writeHead(s, h) { this.status = s; if (h) Object.assign(this.headers, h); },
      end(b) { this.body = String(b || ''); let j = null; try { j = JSON.parse(this.body); } catch (e) { } finish({ status: this.status, headers: this.headers, json: j, body: this.body }); },
    };
    server.emit('request', req, res);
    setTimeout(() => { if (opt.body !== undefined) req.emit('data', Buffer.from(JSON.stringify(opt.body))); req.emit('end'); }, 20);
    setTimeout(() => finish({ status: 0, headers: {}, json: null, body: '', timeout: true }), 5000);
  });
}
const login = (name) => call('POST', '/api/login', { body: { username: name, password: 'pw-' + name } });
const cookieOf = (r) => { const sc = r.headers['Set-Cookie'] || r.headers['set-cookie']; const first = Array.isArray(sc) ? sc[0] : sc; return first ? String(first).split(';')[0] : ''; };
const gateMsg = (r) => /للقراءة فقط/.test(String((r.json && r.json.error) || r.body || ''));

// الـ١٢ مسار اللي كانت بتعدّي البوابة (أمر محمد 253221122)
const WRITES = [
  ['POST', '/api/links/settlement', { truck: 'TR-1' }],
  ['POST', '/api/links/docs', { doc_id: 1, subject_type: 'truck', subject_code: 'TR-1', kind: 'رخصة' }],
  ['POST', '/api/links/request', { kind: 'driver_truck', driver: 'DR-1', truck: 'TR-1' }],
  ['POST', '/api/links/decide', { id: 1, ok: true }],
  ['POST', '/api/weigh/save', { code: 'OP-1', side: 'load', gross: 30, tare: 10 }],
  ['POST', '/api/weigh/skip', { code: 'OP-1', reason: 'اختبار البوابة' }],
  ['DELETE', '/api/weigh/part/1', undefined],
  ['POST', '/api/agreements/code', { ref: 'AG-1' }],
  ['POST', '/api/agreements/verify', { ref: 'AG-1', code: '123456' }],
  ['POST', '/api/truck-licences/TR-1/review', { action: 'approve' }],
  ['POST', '/api/agent-targets', { action: 'target', agent: 'AG-1' }],
  ['POST', '/api/staff/account-delete-request', {}],
];
const READS = ['/api/ledger', '/api/audit', '/api/operations'];

(async () => {
  user('rev1', 'reviewer');
  user('adm1', 'admin');
  user('play-review-1', 'portal', { review_account: 1 });
  user('play-review-2', 'portal', { review_account: 0 });
  user('plain1', 'portal', { review_account: 1 });   // العلامة لوحدها من غير الاسم = مش بوابة

  // ---- ١) الدخول ----
  const rv = await login('rev1');
  const ck = cookieOf(rv);
  ok(rv.status === 200 && !!ck, 'reviewer بيدخل وبياخد جلسة', { status: rv.status, body: String(rv.body || '').slice(0, 200) });

  // ---- ٢) ١٢ مسار كتابة = 403 ----
  for (const [m, u, body] of WRITES) {
    const r = await call(m, u, { cookie: ck, body: body });
    ok(r.status === 403 && gateMsg(r), 'reviewer ' + m + ' ' + u + ' = 403', { status: r.status, body: String(r.body || '').slice(0, 160) });
  }

  // ---- ٣) القراءة لسه شغالة = 200 ----
  for (const u of READS) {
    const r = await call('GET', u, { cookie: ck });
    ok(r.status === 200, 'reviewer GET ' + u + ' = 200', { status: r.status, body: String(r.body || '').slice(0, 160) });
  }

  // ---- ٤) logout شغال + مسارات الجلسة مستثناة ----
  const lo = await call('POST', '/api/logout', { cookie: ck });
  ok(lo.status === 200 && !gateMsg(lo), 'reviewer POST /api/logout لسه شغال', { status: lo.status, body: String(lo.body || '').slice(0, 160) });
  const tf = await call('POST', '/api/2fa', { cookie: ck, body: {} });
  ok(!(tf.status === 403 && gateMsg(tf)), 'مسارات الجلسة (2fa) مش بتتقفل ببوابة المراجع', { status: tf.status, body: String(tf.body || '').slice(0, 160) });
  const rf = await call('POST', '/api/auth/refresh', { cookie: ck, body: {} });
  ok(!(rf.status === 403 && gateMsg(rf)), 'مسارات الجلسة (refresh) مش بتتقفل ببوابة المراجع', { status: rf.status, body: String(rf.body || '').slice(0, 160) });
  const sg = await call('POST', '/api/signup', { cookie: ck, body: { name: 'x' } });
  // 2026-12-30: قفل البيئة (401 «البيئة دي مقفولة») رد الحارس برضه — المهم إن التسجيل ما اتمش.
  const sgEnvLocked = sg.status === 401 && /البيئة دي مقفولة|environment is locked/i.test(String(sg.body || ''));
  ok((sg.status === 403 && gateMsg(sg)) || sgEnvLocked, 'reviewer مابيفتحش حساب جديد (signup اتقفل)', { status: sg.status, body: String(sg.body || '').slice(0, 160) });
  ok(sg.status !== 200 && sg.status !== 201, 'تسجيل حساب reviewer ما نجحش بأي حال', sg.status);

  // ---- ٥) مفيش دور تاني اتأثر: البوابة نفسها ----
  const roles = new Set([].concat(Object.keys(M.ROLES || {}), R.BASE || [], Object.keys(R.LEAD || {}), R.EXT || [], R.NAMED || []));
  const affected = [];
  for (const role of roles) {
    if (String(role) === 'reviewer') continue;
    if (RG.blocks({ id: 1, username: 'someone', role: role }, 'POST', ['links', 'settlement'])) affected.push(role);
  }
  ok(roles.size >= 15, 'قايمة الأدوار اتقرأت من الكود', { count: roles.size });
  ok(affected.length === 0, 'مفيش دور تاني البوابة بتوقفه على مسار كتابة', affected);

  // ---- ٦) مفيش دور تاني اتأثر: سلوكيًا (admin على نفس المسارات) ----
  const ad = await login('adm1');
  const ack = cookieOf(ad);
  ok(ad.status === 200 && !!ack, 'admin بيدخل', { status: ad.status });
  const admWrites = [];
  for (const [m, u, body] of WRITES) {
    const r = await call(m, u, { cookie: ack, body: body });
    if (r.status === 403 && gateMsg(r)) admWrites.push(m + ' ' + u);
  }
  ok(admWrites.length === 0, 'admin مبيتقفلش ببوابة المراجع على أي مسار', admWrites);

  // ---- ٧) حسابات مراجعة المتاجر: سلوكها زي ما كان بالحرف (قرار محمد ٢٥ ديسمبر) ----
  const q = (n) => D.db.prepare('SELECT id,username,role FROM users WHERE username=?').get(n);
  const pr1 = q('play-review-1'), pr2 = q('play-review-2'), pl1 = q('plain1');
  ok(RG.blocks(pr1, 'POST', ['links', 'request']) === false, 'البوابة المبكرة مابتلمسش play-review — مراجعة جوجل بلاي تمشي مسارها');
  ok(RG.isPlayReview(pr1) === true, 'play-review-1 + review_account=1 = حساب مراجعة متاجر');
  ok(RG.isPlayReview(pr2) === false, 'نفس الاسم من غير العلامة = مش حساب مراجعة');
  ok(RG.isPlayReview(pl1) === false, 'العلامة من غير الاسم = مش حساب مراجعة');
  ok(RG.blocks(q('rev1'), 'GET', ['ledger']) === false, 'reviewer GET = مفتوح');
  ok(RG.blocks(null, 'POST', ['links', 'settlement']) === false, 'بدون جلسة البوابة مابتقررش (401 من بوابة الجلسة)');

  // سلوكيًا: play-review لسه بيكتب على مسار قبل البوابة القديمة، ولسه مقفول على مسار بعدها
  const prl = await login('play-review-1');
  const pck = cookieOf(prl);
  ok(prl.status === 200 && !!pck, 'play-review بيدخل', { status: prl.status, body: String(prl.body || '').slice(0, 160) });
  const pre = await call('POST', '/api/links/settlement', { cookie: pck, body: { truck: 'TR-1' } });
  ok(!(pre.status === 403 && gateMsg(pre)), 'play-review لسه بيكتب على مسار قبل البوابة القديمة زي ما كان', { status: pre.status, body: String(pre.body || '').slice(0, 160) });
  const post = await call('POST', '/api/portal/credit-ack', { cookie: pck, body: {} });
  ok(post.status === 403 && gateMsg(post), 'play-review لسه مقفول على المسارات بعد البوابة القديمة', { status: post.status, body: String(post.body || '').slice(0, 160) });

  // ---- ٨) حارس على المصدر ----
  const src = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
  const gateAt = src.indexOf("require('./reviewgate').blocks(");
  const firstRouter = src.indexOf("require('./licinput').route(");
  ok(gateAt > 0, 'server.js بينادي بوابة reviewgate');
  ok(firstRouter > 0 && gateAt < firstRouter, 'البوابة قبل أول راوت موديول في apiInner', { gateAt: gateAt, firstRouter: firstRouter });
  const playAt = src.indexOf('const _playReview =');
  ok(playAt > firstRouter, 'سطر _playReview فضل في مكانه القديم بعد الراوترات (مراجعة المتاجر زي ما كانت)', { playAt: playAt, firstRouter: firstRouter });
  ok(RG.blocks({ id: 1, username: 'someone', role: 'portal' }, 'POST', ['links', 'request']) === false, 'البوابة المبكرة لدور reviewer بس');

  console.log('SEC-REVIEWER-GATE-BYPASS: ' + pass + ' pass, ' + fail + ' fail');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('x crash — ' + ((e && e.stack) || e)); process.exit(1); });
