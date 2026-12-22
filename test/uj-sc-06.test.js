'use strict';
// ============================================================================
// UJ-SC-06 — «من شاف إيه»: قراءة السجلات الحساسة بتتسجل وتظهر في /api/actlog
//   node test/uj-sc-06.test.js
//
// العيب اللي بيتقفل: مفيش أي تسجيل لمشاهدة السجلات الحساسة (viewlog.js مكانش موجود أصلًا)،
// و/api/actlog كان بيوري «مين عمل إيه» بس — مش «مين شاف إيه».
// الشروط: تسجيل مرة واحدة لكل نافذة ١٠ دقايق · قراءة بس (مفيش تغيير بيانات) · السجلات الحساسة بس ·
// وأي راوت قديم يفضل شغال زي ما هو.
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { EventEmitter } = require('node:events');

let pass = 0, fail = 0;
const t = async (label, fn) => { try { await fn(); console.log('✓ ' + label); pass++; } catch (e) { console.log('✗ ' + label + ' — ' + e.message); fail++; } };
const ok = (c, m) => { if (!c) throw new Error(m || 'شرط مش متحقق'); };

const DIR = path.join(os.homedir(), '.dz-test-sc06');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.COOKIE_SECURE = '0';
process.env.ADMIN_PASSWORD = 'Sc06!pass1234'; process.env.FEATURE_2FA = '0'; process.env.DIZIEL_BREAKGLASS = '1';
process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

const D = require('../db');
const VL = require('../viewlog');
const { server } = require('../server');

const cols = (tb) => new Set(D.db.prepare(`PRAGMA table_info("${tb}")`).all().map(r => r.name));
function ins(tb, o) { const have = cols(tb); const k = Object.keys(o).filter(x => have.has(x)); return D.db.prepare(`INSERT INTO "${tb}" (${k.map(x => '"' + x + '"').join(',')}) VALUES (${k.map(() => '?').join(',')})`).run(...k.map(x => o[x])).lastInsertRowid; }
function user(name, role, opts) { const h = D.hashPw('pw-' + name); return ins('users', Object.assign({ username: name, name: name, role, salt: h.salt, hash: h.hash, active: 1, must_change: 0, email: name + '@diziel-staff.com', email_verified: 1, phone_verified: 1 }, opts || {})); }
function sess(uid) { const tok = 'tok-' + uid + '-' + Math.random().toString(36).slice(2); ins('sessions', { token: tok, user_id: uid, expires: Date.now() + 86400000 }); return tok; }
function call(method, url, opt) {
  opt = opt || {};
  return new Promise((resolve) => {
    const req = new EventEmitter();
    req.method = method; req.url = url;
    req.headers = Object.assign({ 'content-type': 'application/json', 'x-requested-with': 'app', 'user-agent': 't-sc06' }, opt.headers || {});
    if (opt.cookie) req.headers.cookie = opt.cookie;
    req.socket = { remoteAddress: '9.9.9.5' };
    req.destroy = () => { };
    let done = false;
    const finish = (v) => { if (!done) { done = true; resolve(v); } };
    const res = new EventEmitter(); res.status = 0; res.headers = {}; res.body = '';
    res.setHeader = function (k, v) { this.headers[k] = v; }; res.getHeader = function (k) { return this.headers[k]; };
    res.writeHead = function (s, h) { this.status = s; if (h) Object.assign(this.headers, h); };
    res.write = function () { return true; };
    res.end = function (b) { this.body = String(b || ''); let j = null; try { j = JSON.parse(this.body); } catch (e) { } finish({ status: this.status, json: j, body: this.body }); };
    server.emit('request', req, res);
    setTimeout(() => { if (opt.body !== undefined) req.emit('data', Buffer.from(JSON.stringify(opt.body))); req.emit('end'); }, 20);
    setTimeout(() => finish({ status: 0, json: null, body: '', timeout: true }), 8000);
  });
}

const adminId = user('t-sc-admin', 'admin');
const tok = sess(adminId);
try { require('../itperms').grant('t-sc-owner', 't-sc-admin', 'actlog', 30); } catch (e) { console.log('✗ تعذّر منح صلاحية actlog: ' + e.message); }
ins('parties', { code: 'SC-P1', name: 'عميل اختبار', type: 'عميل' });

const views = (code) => D.db.prepare("SELECT * FROM audit WHERE action='view_record' AND code=? ORDER BY id DESC").all(code);

(async () => {
  await t('مشاهدة سجل حساس بتتسجل مرة واحدة', async () => {
    const r = await call('GET', '/api/parties/SC-P1', { cookie: 'sid=' + tok });
    ok(r.status > 0, 'مفيش رد خالص');
    const rows = views('SC-P1');
    ok(rows.length === 1, 'عدد سطور المشاهدة: ' + rows.length + ' (الرد ' + r.status + ')');
    ok(rows[0].user === 't-sc-admin', 'مين شاف: ' + rows[0].user);
    ok(rows[0].entity === 'parties', 'الكيان: ' + rows[0].entity);
  });

  await t('نفس السجل تاني في نفس الـ١٠ دقايق مش بيكتب سطر جديد', async () => {
    await call('GET', '/api/parties/SC-P1', { cookie: 'sid=' + tok });
    await call('GET', '/api/parties/SC-P1', { cookie: 'sid=' + tok });
    const rows = views('SC-P1');
    ok(rows.length === 1, 'السطور بقت: ' + rows.length);
  });

  await t('القراءة مش بتغيّر بيانات السجل', () => {
    const p = D.db.prepare("SELECT * FROM parties WHERE code='SC-P1'").get();
    ok(p && p.name === 'عميل اختبار', 'السجل اتغير: ' + JSON.stringify(p && p.name));
  });

  await t('/api/actlog بيوري المشاهدة', async () => {
    const r = await call('GET', '/api/actlog?act=view_record', { cookie: 'sid=' + tok });
    ok(r.status === 200, 'الرد: ' + r.status + ' ' + String(r.body).slice(0, 160));
    const j = r.json || {};
    const hit = (j.rows || []).some((x) => x.action === 'view_record' && x.code === 'SC-P1');
    ok(hit, 'المشاهدة مش ظاهرة في سجل النشاط (' + ((j.rows || []).length) + ' صف)');
  });

  await t('قوايم وملخصات مش مشاهدة سجل', () => {
    ok(VL.isRecordRead(['parties'], 'GET') === null, 'قايمة الأطراف اتسجلت كمشاهدة');
    ok(VL.isRecordRead(['parties', 'stats'], 'GET') === null, 'ملخص اتسجل كمشاهدة');
    ok(VL.isRecordRead(['parties', 'P1'], 'POST') === null, 'POST اتسجل كمشاهدة');
    ok(VL.isRecordRead(['quotes', 'Q1'], 'GET') === null, 'كيان مش حساس اتسجل');
    ok(!!VL.isRecordRead(['drivers', 'DR-1'], 'GET'), 'سواق مش متسجل');
  });

  await t('الراوت القديمة شغالة زي ما هي (الهوك مكسرش حاجة)', async () => {
    const r = await call('GET', '/api/meta', { cookie: 'sid=' + tok });
    ok(r.status === 200, '/api/meta: ' + r.status);
    ok(!!(r.json && r.json.user), 'مفيش user في الرد');
  });

  await t('التسجيل بيحصل في جدول التدقيق نفسه (مصدر actlog)', () => {
    const src = fs.readFileSync(path.join(__dirname, '..', 'viewlog.js'), 'utf8');
    ok(src.includes("'view_record'"), 'الحدث مش مكتوب باسمه');
    ok(/D\.audit\(/.test(src), 'مش بيكتب في audit');
    ok(!/UPDATE |DELETE |INSERT INTO (?!audit)/i.test(src.replace(/\/\/.*$/gm, '')), 'فيه كتابة على بيانات');
  });

  console.log('\nuj-sc-06: ' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('✗ استثناء: ' + (e && e.stack || e)); process.exit(1); });
