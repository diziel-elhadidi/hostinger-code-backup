'use strict';
// ============================================================================
// test/missing-tables-swallow-writes.money.behavior.test.js
// MISSING-TABLES-SWALLOW-WRITES — دليل سلوكي من الراوت على قاعدة «قديمة» حقيقية
//
// العيب: الإقلاع بينفّذ schemaboot بـ{schema:false} (أعمدة بس)، فأي جدول اتضاف لـschema.sql
// بعد ما القاعدة اتعملت (content_items · campaigns · doc_decision …) عمره ما بيتعمل،
// والكود بيحاول يكتب فيه والخطأ بيتبلع — الشاشة بتقول «تم» ومفيش حاجة اتحفظت.
// الإصلاح (9f6ca563): schemaboot.createMissingTables() وقت الإقلاع بينشئ الناقص من schema.sql.
//
// التيست بيعمل قاعدة فيها المخطط الكامل بعدين يشيل content_items (محاكاة قاعدة اتعملت قبل
// ما الجدول يتضاف لـschema.sql)، وبعدها بيكلّم السيرفر الحقيقي:
//   POST /api/growth/content ثم GET /api/growth/content
//   (أ) الإنشاء بيرد ٢٠٠
//   (ب) العنصر بيظهر في القايمة بعد الإنشاء (الكتابة اتحفظت فعلًا)
//   (ج) عنصر تاني بيتحفظ كمان
// ============================================================================
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { EventEmitter } = require('node:events');

const ROOT = path.join(__dirname, '..');
const DIR = path.join(os.tmpdir(), 'dz-test-mt-money-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true });
fs.mkdirSync(DIR, { recursive: true });
fs.writeFileSync(path.join(DIR, '.drill'), '');
process.env.DATA_DIR = DIR;
process.env.NODE_ENV = 'test';
process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');

function stub(mod, exports) {
  try { const p = require.resolve(path.join(ROOT, mod)); require.cache[p] = { id: p, filename: p, loaded: true, exports }; } catch (e) { }
}
stub('envguard', {
  ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { },
  drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test',
  envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }),
});
stub('procsafe', { alert: () => { }, note: () => { }, warn: () => { } });

// ---- قاعدة «قديمة»: المخطط الكامل، وبعدها الجداول اللي اتضافت بعد كده بتتشال ----
const TARGETS = ['content_items', 'campaigns'];
{
  const pre = new DatabaseSync(path.join(DIR, 'app.db'));
  require(path.join(ROOT, 'schemaboot')).applyOn(pre);
  for (const t of TARGETS) pre.exec('DROP TABLE IF EXISTS "' + t + '"');
  const left = pre.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name IN ('content_items','campaigns')").all();
  pre.close();
  if (left.length) { console.error('FIXTURE_FAIL: الجداول اتشالت'); process.exit(1); }
}

// ---- الإقلاع الحقيقي: db.js (schema:false + createMissingTables على الإصلاح) + server.js ----
const D = require(path.join(ROOT, 'db'));
const { server } = require(path.join(ROOT, 'server'));

const now = D.now();
D.db.prepare('INSERT INTO users(username,name,role,salt,hash,active,must_change,email,email_verified) VALUES(?,?,?,?,?,1,0,?,1)')
  .run('mt_admin', 'mt_admin', 'admin', 's', 'h', 'mt_admin@example.test');
const uid = D.db.prepare('SELECT id FROM users WHERE username=?').get('mt_admin').id;
const tok = 'mt-' + Math.random().toString(36).slice(2);
D.db.prepare('INSERT INTO sessions(token,user_id,expires) VALUES(?,?,?)').run(tok, uid, Date.now() + 86400000);
const cookie = 'sid=' + tok;

let pass = 0; const fails = [];
const ok = (cond, label, extra) => {
  if (cond) { pass++; console.log('✓ ' + label); }
  else { fails.push(label + (extra !== undefined ? ' :: ' + String(extra).slice(0, 240) : '')); console.log('✗ ' + label + (extra !== undefined ? ' :: ' + String(extra).slice(0, 240) : '')); }
};

// فيكستشر متأكد (تحذير ٢٧ ديسمبر): الصفوف اللي التيست بيعتمد عليها موجودة فعلًا
ok(D.db.prepare("SELECT COUNT(*) n FROM users WHERE username='mt_admin'").get().n === 1, 'فيكستشر: حساب الأدمن موجود');
ok(D.db.prepare('SELECT COUNT(*) n FROM sessions').get().n === 1, 'فيكستشر: الجلسة موجودة');

function call(method, url, opt) {
  opt = opt || {};
  return new Promise((resolve) => {
    const req = new EventEmitter();
    req.method = method; req.url = url;
    req.headers = Object.assign({ 'content-type': 'application/json', 'x-requested-with': 'app' }, opt.headers || {});
    if (opt.cookie) req.headers.cookie = opt.cookie;
    req.socket = { remoteAddress: '10.9.9.9' }; req.destroy = () => { };
    let done = false; const finish = (v) => { if (!done) { done = true; resolve(v); } };
    const res = new EventEmitter();
    Object.assign(res, {
      status: 0, statusCode: 200, headers: {}, body: '', finished: false,
      setHeader(k, v) { this.headers[k] = v; }, getHeader(k) { return this.headers[k]; }, getHeaders() { return this.headers; },
      removeHeader(k) { delete this.headers[k]; }, writeHead(s, h) { this.status = s; this.statusCode = s; if (h) Object.assign(this.headers, h); },
      write(b) { this.body += String(b || ''); return true; }, flushHeaders() { }, destroy() { },
      end(b) { if (b) this.body += String(b); this.finished = true; const s = this.status || this.statusCode || 200; this.status = s; let j = null; try { j = JSON.parse(this.body); } catch (e) { } finish({ status: s, headers: this.headers, json: j, body: this.body }); },
    });
    server.emit('request', req, res);
    setTimeout(() => { if (opt.body !== undefined) req.emit('data', Buffer.from(JSON.stringify(opt.body))); req.emit('end'); }, 25);
    setTimeout(() => finish({ status: 0, headers: {}, json: null, body: '', timeout: true }), 8000);
  });
}

const create = (title, extra) => call('POST', '/api/growth/content', {
  cookie, body: Object.assign({ title, channel: 'فيسبوك', audience: 'الكل', kind: 'منشور' }, extra || {}),
});
const listTitles = async () => {
  const r = await call('GET', '/api/growth/content', { cookie });
  const items = (r.json && (r.json.items || r.json.rows)) || [];
  return { status: r.status, titles: items.map((x) => String(x.title || '')), raw: String(r.body).slice(0, 160) };
};

(async () => {
  const a = await create('اختبار جدول المحتوى ١');
  ok(a.status === 200, '(أ) إنشاء عنصر محتوى بيرد ٢٠٠', a.status + ' · ' + String(a.body).slice(0, 200));

  const l1 = await listTitles();
  ok(l1.status === 200, '(ب) قايمة المحتوى بتقرا ٢٠٠', l1.status + ' · ' + l1.raw);
  ok(l1.titles.includes('اختبار جدول المحتوى ١'), '(ب) العنصر اللي اتعمل ظاهر في القايمة (الكتابة اتحفظت)', l1.titles.join(' | ').slice(0, 160));

  const b = await create('اختبار جدول المحتوى ٢', { scheduled_at: '2026-12-28T10:00' });
  ok(b.status === 200, '(ج) عنصر تاني بموعد نشر بيرد ٢٠٠', b.status + ' · ' + String(b.body).slice(0, 200));
  const l2 = await listTitles();
  ok(l2.titles.includes('اختبار جدول المحتوى ٢'), '(ج) العنصر التاني ظاهر كمان', l2.titles.join(' | ').slice(0, 160));

  try { server.close(); } catch (e) { }
  try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) { }
  console.log('\nالنتيجة: نجح ' + pass + ' · فشل ' + fails.length);
  if (fails.length) { console.log('\nFAIL ' + fails.length + '\n' + fails.map((f) => '  - ' + f).join('\n')); process.exit(1); }
  console.log('OK missingtables-money — ' + pass + ' فحص ناجح');
  process.exit(0);
})();
