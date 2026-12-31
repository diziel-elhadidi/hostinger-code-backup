'use strict';
// ============================================================================
// test/stale-backup-files-in-public-html.test.js — STALE-BACKUP-FILES-IN-PUBLIC-HTML (3113)
//   العيب: ملفات نسخ احتياطية قديمة (‎.bak / .zip / .db / .sql) بتتقدّم من public_html،
//   وأي ملف منها متشاور عليه من صفحة HTML بيبقى متاح للتحميل من غير تسجيل دخول.
//   الفحص: (١) كل مسار بامتداد نسخة احتياطية متشاور عليه من public/*.html لازم يرد ≥ ٤٠٠
//          (٢) قايمة امتدادات معروفة بتترفض من السيرفر نفسه (حتى لو الملف مش موجود).
//   الفرق عن BACKUP-FILE-PUBLICLY-REACHABLE: ده ملف واحد بعينه (terms.html.bak-…)،
//   وده الفئة كلها — بيفشل لو أي ملف نسخة جديد اتضاف واتشاور عليه.
//   node test/stale-backup-files-in-public-html.test.js
// ============================================================================
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const { EventEmitter } = require('node:events');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 200) : '')); } else { pass++; console.log('✓ ' + l); } };

const DIR = path.join(os.homedir(), '.dz-test-backuprefs');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.COOKIE_SECURE = '0';
process.env.ADMIN_PASSWORD = 'Rv!pass1234'; process.env.FEATURE_2FA = '0'; process.env.DIZIEL_BREAKGLASS = '1';
process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
const stubP = (rel, ex) => { try { const p = require.resolve(rel); require.cache[p] = { id: p, filename: p, loaded: true, exports: ex }; } catch (e) {} };
stubP('../envguard', { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => {}, assertNotProdWrite: () => {}, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) });
stubP('../procsafe', { alert: () => {}, note: () => {}, warn: () => {} });

const { server } = require('../server');
const ROOT = path.join(__dirname, '..');
const PUB = path.join(ROOT, 'public');
const EXT = /\.(bak|zip|db|sqlite|sql|old|orig|save|tar|gz)(?![a-z0-9])/i;

function get(url) {
  return new Promise((resolve) => {
    const req = new EventEmitter();
    req.method = 'GET'; req.url = url;
    req.headers = { 'user-agent': 't3113' };
    req.socket = { remoteAddress: '9.9.9.9' }; req.destroy = () => {};
    let done = false; const finish = (v) => { if (!done) { done = true; resolve(v); } };
    const res = { status: 0, headers: {}, body: '', setHeader(k, v) { this.headers[k] = v; }, getHeader(k) { return this.headers[k]; },
      writeHead(s, h) { this.status = s; if (h) Object.assign(this.headers, h); },
      end(b) { this.body = String(b || ''); finish({ status: this.status, len: this.body.length }); } };
    try { server.emit('request', req, res); } catch (e) { finish({ status: 0, len: 0, err: String(e && e.message) }); }
  });
}

(async () => {
  // ---- ١) كل مسار نسخة احتياطية متشاور عليه من صفحة HTML ----
  const refs = new Set();
  let pages = 0;
  try {
    for (const f of fs.readdirSync(PUB)) {
      if (!/\.html?$/i.test(f)) continue;
      pages++;
      const html = fs.readFileSync(path.join(PUB, f), 'utf8');
      for (const m of html.matchAll(/(?:href|src)\s*=\s*["']([^"']+)["']/gi)) {
        const u = m[1].split('?')[0].split('#')[0];
        if (EXT.test(u) && !/^https?:/i.test(u)) refs.add(u.startsWith('/') ? u : '/' + u);
      }
    }
  } catch (e) { ok(false, 'قراءة public/*.html', String(e && e.message)); }
  ok(pages > 0, 'فيه صفحات HTML مقروءة في public/ (' + pages + ' صفحة)', pages);

  for (const u of refs) {
    const r = await get(u);
    ok(r.status >= 400, 'مرجع نسخة احتياطية من صفحة: ' + u + ' بيرد ≥ ٤٠٠', { status: r.status, len: r.len });
  }
  if (!refs.size) ok(true, 'مفيش أي مرجع نسخة احتياطية في public/*.html');

  // ---- ٢) امتدادات معروفة بتترفض من السيرفر نفسه ----
  for (const u of ['/app.db', '/backup.zip', '/schema.sql', '/index.html.bak', '/app.sqlite']) {
    const r = await get(u);
    ok(r.status >= 400, 'امتداد نسخة احتياطية مرفوض: ' + u, { status: r.status, len: r.len });
  }

  console.log('\n' + (fail ? 'FAILED: ' + fail + ' فشل · ' + pass + ' نجح' : 'PASSED: ' + pass + ' فحص'));
  try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) {}
  process.exit(fail ? 1 : 0);
})();
