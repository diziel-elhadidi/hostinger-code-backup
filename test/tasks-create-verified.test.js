'use strict';
// ============================================================================
// test/tasks-create-verified.test.js — إنشاء مهمة من الشاشة كان بيرجع ٥٠٠
//
// العيب (2026-12-19): بوابة قاعدة البيانات tasks_verify_required بترفض أي مهمة
// من غير verified_at، والكود اللي بيعمل الإدخال (server.js) مكانش بيحط verified_at
// ولا verified_by، فكل POST /api/tasks كان بيرمي والرسالة تطلع 500.
// الإصلاح: مسار الإنشاء بيحط verified_at/verified_by تلقائيًا، ورسالة البوابة بتتحوّل 400.
//
// الاختبار ده بيبوّت السيرفر الحقيقي وبيعمل الطلب الحقيقي (مش بيقارن نص):
//   node test/tasks-create-verified.test.js
// ============================================================================
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else console.log('✓ ' + l); };

const DIR = path.join(os.homedir(), '.dz-test-taskscreate');
fs.rmSync(DIR, { recursive: true, force: true });
fs.mkdirSync(DIR, { recursive: true });
fs.writeFileSync(path.join(DIR, '.drill'), '');
process.env.DATA_DIR = DIR;
process.env.NODE_ENV = 'test';
process.env.COOKIE_SECURE = '0';
process.env.ADMIN_PASSWORD = 'Gr!pass1234';
process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try {
  const ep = require.resolve('../envguard');
  require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ANY: true, assertBoot: () => ({ ok: true }), assertNotProdWrite: () => {}, check: () => ({ ok: true }), envOfPath: () => 'test', stampOf: () => ({}), copyCheck: () => ({ allowed: true }), isDrillDir: () => true, drillActive: () => true, envOfCode: () => 'test' } };
} catch (e) {}
try {
  const pp = require.resolve('../procsafe');
  require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => {}, note: () => {} } };
} catch (e) {}

// بديل لمكتبة webauthn لما node_modules مش موجودة في شجرة الاختبار (السيرفر الحقيقي بيستخدمها في مسار تاني خالص)
const Module = require('node:module');
const _origLoad = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === '@simplewebauthn/server') {
    return { verifyRegistrationResponse: () => ({}), verifyAuthenticationResponse: () => ({}), generateRegistrationOptions: () => ({}), generateAuthenticationOptions: () => ({}) };
  }
  return _origLoad.apply(this, arguments);
};

const D = require('../db');
const { server } = require('../server');

const cols = (t) => new Set(D.db.prepare(`PRAGMA table_info("${t}")`).all().map((r) => r.name));
const ins = (t, o) => {
  const have = cols(t);
  const k = Object.keys(o).filter((x) => have.has(x));
  return D.db.prepare(`INSERT INTO "${t}" (${k.map((x) => '"' + x + '"').join(',')}) VALUES (${k.map(() => '?').join(',')})`).run(...k.map((x) => o[x]));
};

// بوابة الإنتاج: العمودين والتريجر اللي على برود (الميجريشن مش موجود في سكيما الاختبار)
(() => {
  const c = cols('tasks');
  if (!c.has('verified_at')) D.db.exec('ALTER TABLE tasks ADD COLUMN verified_at TEXT');
  if (!c.has('verified_by')) D.db.exec('ALTER TABLE tasks ADD COLUMN verified_by TEXT');
  D.db.exec("CREATE TRIGGER IF NOT EXISTS tasks_verify_required BEFORE INSERT ON tasks WHEN NEW.verified_at IS NULL OR TRIM(NEW.verified_at)='' BEGIN SELECT RAISE(ABORT,'مفيش مهمة تتسجل من غير تحقق: verified_at مطلوب'); END");
})();
// إثبات إن البوابة شغالة في القاعدة دي فعلاً: إدخال بدون verified_at لازم يترفض
let gateActive = false;
try { D.db.prepare("INSERT INTO tasks(code,title,status,created_at) VALUES('T-GATE','بلا تحقق','جديدة','2026-12-20')").run(); }
catch (e) { gateActive = /verified_at|تحقق/.test(String(e.message)); }
ok(gateActive, 'بوابة tasks_verify_required شغالة في قاعدة الاختبار');

(async () => {
  // مستخدم أدمن + جلسة
  const uid = Number(ins('users', { username: 'tc_admin', name: 'مدير اختبار', role: 'admin', active: 1, password: D.hashPw('pw'), email_verified: 1 }).lastInsertRowid);
  const tok = 'tok-tc-' + Math.random().toString(36).slice(2);
  ins('sessions', { token: tok, user_id: uid, expires: new Date(Date.now() + 3600e3).toISOString(), expires_at: new Date(Date.now() + 3600e3).toISOString(), created_at: new Date().toISOString() });
  // موظف مكلّف (المهمة بتحتاج assignee + dept)
  let empId = null;
  let empCode = null;
  try { ins('employees', { code: 'EMP-T1', name: 'موظف اختبار', dept: 'غير مصنّف', active: 1 }); empCode = 'EMP-T1'; } catch (e) { try { empId = Number(ins('employees', { name: 'موظف اختبار', dept: 'غير مصنّف', active: 1 }).lastInsertRowid); empCode = empId; } catch (e2) {} }

  const { Readable } = require('node:stream');
  const callApi = (method, url, body) => {
    const payload = body ? Buffer.from(JSON.stringify(body)) : Buffer.alloc(0);
    const req = Readable.from([payload]);
    req.method = method; req.url = url;
    req.headers = { host: '127.0.0.1', 'content-type': 'application/json', 'x-requested-with': 'app', cookie: 'sid=' + tok };
    req.socket = { remoteAddress: '127.0.0.1' };
    return new Promise((resolve) => {
      const chunks = []; let status = 0; const headers = {};
      const res = {
        statusCode: 200,
        setHeader: (k, v) => { headers[String(k).toLowerCase()] = v; },
        getHeader: (k) => headers[String(k).toLowerCase()],
        removeHeader: () => {},
        writeHead: (st, h) => { status = st; if (h) Object.assign(headers, h); },
        write: (c) => { if (c) chunks.push(Buffer.from(c)); return true; },
        end: (c) => { if (c) chunks.push(Buffer.from(c)); resolve({ status: status || res.statusCode, body: Buffer.concat(chunks).toString('utf8') }); },
        on: () => {}, once: () => {}, emit: () => {}, setHeader_: () => {},
      };
      try { server.emit('request', req, res); } catch (e) { resolve({ status: 0, body: 'THROW ' + e.message }); }
    });
  };
  const call = (p, body) => callApi('POST', p, body);

  const body = { title: 'مهمة اختبار البوابة', dept: 'غير مصنّف', status: 'جديدة', kind: 'وظيفة دور',
    req_text: 'إثبات إن الإنشاء بيعدّي بوابة التحقق', sec_audience: 'الإدارة', sec_sensitive: 'لا', sec_level: 'عادي',
    close_criteria: 'المهمة تتسجل بـverified_at', origin_source: 'اختبار آلي', origin_ref: 'tasks-create-verified',
    target_output: 'صف مهمة واحد', target_receiver: 'الإدارة' };
  if (empCode) body.assignee = empCode;
  let r, j = null;
  try { r = await call('/api/tasks', body); try { j = JSON.parse(r.body); } catch (e) { j = { raw: String(r.body).slice(0, 200) }; } }
  catch (e) { ok(false, 'POST /api/tasks اتنفذ', e.message); }

  ok(!!r && r.status === 200, 'POST /api/tasks بيرجّع 200 (مش 500)', r ? r.status + ' ' + JSON.stringify(j && j.error) : 'no-response');
  const row = D.db.prepare("SELECT * FROM tasks WHERE title='مهمة اختبار البوابة' ORDER BY id DESC LIMIT 1").get();
  ok(!!row, 'المهمة اتسجلت في القاعدة فعلاً');
  if (row) {
    ok(!!String(row.verified_at || '').trim(), 'المهمة اتسجلت بـverified_at (البوابة اتعدّت)', row.verified_at);
    ok(!!String(row.verified_by || '').trim(), 'المهمة اتسجلت بـverified_by', row.verified_by);
  }
  // الرسالة لو البوابة رفضت لازم تبقى 400 مش 500 (الخريطة)
  const src = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
  ok(/مفيش مهمة تتسجل من غير تحقق/.test(src) && /return send\(res, 400/.test(src), 'رسالة بوابة التحقق متحوّلة 400 في server.js');

  console.log(fails ? `\nFAILED=${fails}` : '\nALL PASS');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.log('CRASH ' + e.message); process.exit(1); });
