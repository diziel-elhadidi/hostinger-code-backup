'use strict';
// test/login-code-exempt.test.js — 2026-12-22
// إعفاء كود الدخول بقى بيانات على الحساب: users.login_code_exempt (+ login_code_exempt_reason / login_code_exempt_at)
// بدل المقارنة بالاسم `String(u.username||'') === 'shot'` في server.js.
// الغطاء:
//   ١) حساب معفي (login_code_exempt='1') بيدخل من غير كود دخول
//   ٢) حساب مش معفي بيطلب كود دخول
//   ٣) حساب اسمه shot ومش معفي بيطلب كود دخول  ← بيثبت إن الاسم مابقاش بيعمل حاجة
//   ٤) ٢٢ ديسمبر ٢٠٢٦ (شرط محمد عبر main): الترحيل مابيكتبش إعفاء لحساب shot خالص —
//      الإعفاء بقى يدوي بس. الأعمدة التلاتة بتتضاف، ومفيش علامة login_code_exempt_seeded بتتكتب.
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { EventEmitter } = require('node:events');
const { spawnSync } = require('node:child_process');

// 2026-12-24 (أمر main): كان مسار ثابت في الـhome، فالأب والولاد بيقفلوا نفس ملف SQLite
// ⇒ «database is locked». بقى دريل باسم فريد لكل تشغيل من test/_drill وبيتشال لوحده.
const DIR = process.env.DZ_LCE_DIR || require('./_drill').mk('lcexempt');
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

// ---------- مرحلة الطفل: الترحيل على قاعدة فيها حساب shot قبل إضافة العمود ----------
if (process.env.DZ_LCE_PHASE) {
  const phase = process.env.DZ_LCE_PHASE;
  fs.mkdirSync(DIR, { recursive: true });
  envFor(DIR);
  stubModules();
  const D = require('../db');   // الترحيل بيشتغل مع تحميل db (قبل أي طلب)
try { D.db.exec('PRAGMA busy_timeout=5000'); } catch (e) { }   // 2026-12-24 (أمر main): مفيش انتظار افتراضي — ٥ ثواني بدل SQLITE_BUSY فوري

  const row = () => D.db.prepare("SELECT username,login_code_exempt,login_code_exempt_reason,login_code_exempt_at FROM users WHERE username='shot'").get();
  const unseed = () => D.db.prepare("DELETE FROM settings WHERE k='login_code_exempt_seeded'").run();
  if (phase === 'seed') {
    const h = D.hashPw('pw-shot');
    D.db.prepare('INSERT INTO users (username,name,role,salt,hash,active,must_change,email,phone) VALUES (?,?,?,?,?,1,0,?,?)')
      .run('shot', 'shot', 'portal', h.salt, h.hash, 'shot@example.com', '01000000001');
    unseed(); D.loginCodeExemptMigrate();   // الترحيل على قاعدة فيها الحساب قبل إضافة العمود
  }
  if (phase === 'marker') {
    process.stdout.write('LCE_MARKER ' + JSON.stringify(D.db.prepare("SELECT v FROM settings WHERE k='login_code_exempt_seeded'").get() || null) + '\n');
  }
  if (phase === 'clear') {
    D.db.prepare("UPDATE users SET login_code_exempt=NULL, login_code_exempt_reason=NULL, login_code_exempt_at=NULL WHERE username='shot'").run();
    D.loginCodeExemptMigrate();             // العلامة موجودة — المفروض مايكتبش الصف تاني
  }
  process.stdout.write('LCE_ROW ' + JSON.stringify(row() || null) + '\n');
  process.exit(0);
}

// ---------- الاختبار الأساسي ----------
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('ok ' + l); } };

// ٤) الترحيل: كتابة الصف مرة واحدة، ومابيرجعش بعد المسح
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
const runPhase = (phase) => {
  const r = spawnSync(process.execPath, [__filename], { cwd: ROOT, env: Object.assign({}, process.env, { DZ_LCE_PHASE: phase, DATA_DIR: DIR, DZ_LCE_DIR: DIR }), encoding: 'utf8', timeout: 120000 });
  const line = String(r.stdout || '').split('\n').find((l) => l.indexOf('LCE_ROW ') === 0);
  return { code: r.status, row: line ? JSON.parse(line.slice(8)) : null, err: String(r.stderr || '').slice(-400) };
};
const seeded = runPhase('seed');
ok(seeded.code === 0 && seeded.row && seeded.row.login_code_exempt === null, '٢٢ ديسمبر: الترحيل مابيكتبش إعفاء لحساب shot', seeded);
ok(!!(seeded.row && !seeded.row.login_code_exempt_reason && !seeded.row.login_code_exempt_at), 'مفيش سبب ولا تاريخ اتحطوا', seeded.row);
const marker = (() => { const r = spawnSync(process.execPath, [__filename], { cwd: ROOT, env: Object.assign({}, process.env, { DZ_LCE_PHASE: 'marker', DATA_DIR: DIR, DZ_LCE_DIR: DIR }), encoding: 'utf8', timeout: 120000 }); const l = String(r.stdout || '').split('\n').find((x) => x.indexOf('LCE_MARKER ') === 0); return l ? JSON.parse(l.slice(11)) : null; })();
ok(marker === null, 'مفيش علامة login_code_exempt_seeded بتتكتب', marker);
const cleared = runPhase('clear');
ok(cleared.code === 0 && cleared.row && cleared.row.login_code_exempt === null, 'وبعد أي إعادة تشغيل برضه مفيش كتابة', cleared);

// قاعدة نضيفة للاختبار الحقيقي على مسار الدخول
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
envFor(DIR);
stubModules();

// قناة الإرسال: بديل بيقبض الكود بدل SMTP (نفس شكل channels.active())
const SENT = [];
const chPath = require.resolve('../channels');
require.cache[chPath] = { id: chPath, filename: chPath, loaded: true, exports: { CHANNELS: {}, active: () => ({ id: 'email', enabled: () => true, available: () => true, send: async (u, code) => { SENT.push({ email: String(u.email || ''), code: String(code) }); return true; } }) } };

const D = require('../db');   // الترحيل بيعمل الأعمدة مع تحميل db
try { D.db.exec('PRAGMA busy_timeout=5000'); } catch (e) { }   // 2026-12-24 (أمر main): مفيش انتظار افتراضي — ٥ ثواني بدل SQLITE_BUSY فوري

const { server } = require('../server');

const cols = (t) => { try { return new Set(D.db.prepare('PRAGMA table_info("' + t + '")').all().map((r) => r.name)); } catch (e) { return new Set(); } };
function ins(t, o) { const have = cols(t); const k = Object.keys(o).filter((x) => have.has(x)); if (!k.length || !have.size) return null; return D.db.prepare('INSERT INTO "' + t + '" (' + k.map((x) => '"' + x + '"').join(',') + ') VALUES (' + k.map(() => '?').join(',') + ')').run(...k.map((x) => o[x])).lastInsertRowid; }
let pn = 0;
function user(name, role, opts) {
  const h = D.hashPw('pw-' + name);
  pn += 1;
  return ins('users', Object.assign({ username: name, name: name, role: role, salt: h.salt, hash: h.hash, active: 1, must_change: 0, email: name + '@gmail.com', phone: '0100000' + String(1000 + pn) }, opts || {}));
}

function call(method, url, opt) {
  opt = opt || {};
  return new Promise((resolve) => {
    const req = new EventEmitter();
    req.method = method; req.url = url;
    req.headers = Object.assign({ 'content-type': 'application/json', 'x-requested-with': 'app', 'user-agent': 'lce-test/1.0' }, opt.headers || {});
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
const login = (name, ip) => call('POST', '/api/login', { body: { username: name, password: 'pw-' + name }, ip: ip });

(async () => {
  // كود الدخول مطلوب للبوابة (زي ما هو في الإعدادات) — الاختبار بيقيس الإعفاء مش الإعداد نفسه
  D.setSetting('twofa_login_required', true);
  D.setSetting('portal_login_otp', true);
  const hasCols = ['login_code_exempt', 'login_code_exempt_reason', 'login_code_exempt_at'].every((c) => cols('users').has(c));
  ok(hasCols, 'الأعمدة الثلاثة موجودة على users بعد الترحيل');

  user('exempt1', 'portal', { login_code_exempt: '1', login_code_exempt_reason: 'اختبار — حساب تصوير', login_code_exempt_at: '2026-12-22T00:00:00.000Z' });
  user('plain1', 'portal');
  user('shot', 'portal');   // نفس الاسم بالظبط، من غير إعفاء

  const before = SENT.length;
  const r1 = await login('exempt1', '9.9.9.11');
  ok(r1.status === 200 && r1.json && r1.json.ok === true, 'حساب معفي دخل من غير كود دخول', { status: r1.status, body: r1.body.slice(0, 200) });
  ok(SENT.length === before, 'مفيش كود اتبعت للحساب المعفي', SENT.slice(before));

  const r2 = await login('plain1', '9.9.9.12');
  ok(r2.status === 401 && r2.json && r2.json.need_email_otp === true, 'حساب مش معفي بيطلب كود دخول', { status: r2.status, body: r2.body.slice(0, 200) });
  ok(SENT.length === before + 1, 'كود الدخول اتبعت للحساب المش معفي', SENT.slice(before));

  const r3 = await login('shot', '9.9.9.13');
  ok(r3.status === 401 && r3.json && r3.json.need_email_otp === true, 'حساب اسمه shot ومش معفي بيطلب كود — الاسم مابقاش بيعمل حاجة', { status: r3.status, body: r3.body.slice(0, 200) });

  // حارس على المصدر: مفيش مقارنة بالاسم، والقراءة من العمود، والشاشة بتعرض السبب والتاريخ
  const src = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
  ok(!/===\s*'shot'/.test(src), 'server.js مافيهوش مقارنة بالاسم shot');
  // 2026-12-31: القرار اتنقل لـloginpolicy (حساب المراجعة بقى يطلب الكود) — الإعفاء لسه من عمود البيانات نفسه
  ok(/LP\.isExemptFlag\(u\.login_code_exempt\)/.test(src) && /_skipLoginCode = LP\.skipLoginCode\(/.test(src), 'server.js بيقرا الإعفاء من عمود البيانات');
  const tf = fs.readFileSync(path.join(ROOT, 'templates', 'twofa.js'), 'utf8');
  ok(/login_code_exempt_reason/.test(tf) && /login_code_exempt_at/.test(tf), 'الشاشة الإدارية بترجّع السبب والتاريخ');
  const tfui = fs.readFileSync(path.join(ROOT, 'templates', 'twofa.js'), 'utf8');
  ok(/login_code_exempt_reason/.test(tfui) && /معفي من كود الدخول/.test(tfui), 'شاشة الأدمن بتعرض الإعفاء بسببه وتاريخه');

  console.log('login-code-exempt: ' + pass + ' pass, ' + fail + ' fail');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('x crash — ' + (e && e.stack || e)); process.exit(1); });
