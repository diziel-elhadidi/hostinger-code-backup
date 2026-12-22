'use strict';
// test/ops-smoke.test.js — 2026-12-22 · اختبار الدخان بعد النشر
//
// المطلوب: ops/smoke.js يشتغل من برّه على الموقع الحقيقي، يتأكد من كود الرد،
// و**أي رد على /api/* لازم يكون JSON** (صفحة HTML على مسار API = الراوت وقع)،
// ويخرج بكود ١ ويطبع «فشل عند X».
//
// التيست بيبني سيرفر محلي بدل برود: مرة كل حاجة سليمة (لازم يعدّي)، ومرة /api/version بيرجع HTML (لازم يفشل).
//
// بيفشل على الكود القديم (مفيش ops/smoke.js) وبينجح على الجديد.
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const { execFile } = require('node:child_process');
const ROOT = path.join(__dirname, '..');

let fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else console.log('✓ ' + l); };

const SMOKE = path.join(ROOT, 'ops', 'smoke.js');
ok(fs.existsSync(SMOKE), 'فيه ops/smoke.js');
if (!fs.existsSync(SMOKE)) { console.log('\nFAILED: مفيش smoke.js'); process.exit(1); }

function serve(handler) {
  return new Promise((resolve) => {
    const srv = http.createServer(handler);
    srv.listen(0, '127.0.0.1', () => resolve({ srv, port: srv.address().port }));
  });
}

// لازم async: السيرفر المحلي في نفس العملية، والـspawnSync كان بيقفل الحلقة فالطلب بيستنى للأبد
function run(port) {
  return new Promise((resolve) => {
    execFile(process.execPath, [SMOKE, '--base', 'http://127.0.0.1:' + port], { encoding: 'utf8', timeout: 60000 }, (err, stdout, stderr) => {
      resolve({ status: err && typeof err.code === 'number' ? err.code : (err ? 1 : 0), stdout: stdout || '', stderr: stderr || '' });
    });
  });
}

(async function main() {
  // ---- ١) كل حاجة سليمة ----
  const good = await serve((req, res) => {
    if (req.url.startsWith('/api/version')) { res.writeHead(200, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ v: 'abc123', assets: 'abc123' })); }
    if (req.url.startsWith('/api/health')) { res.writeHead(200, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ ok: true, status: 'ok' })); }
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); return res.end('<html><body>app</body></html>');
  });
  let r = await run(good.port);
  good.srv.close();
  ok(r.status === 0, 'الموقع السليم: بيخرج بصفر', String(r.status) + ' ' + (r.stderr || '').slice(0, 80));
  ok(/عدّى 5 من 5/.test(r.stdout || ''), 'بيعدّي الفحوص الخمسة', (r.stdout || '').split('\n').slice(-2).join(' / '));

  // ---- ٢) راوت API بيرجع HTML = فشل ----
  const bad = await serve((req, res) => {
    if (req.url.startsWith('/api/version')) { res.writeHead(200, { 'content-type': 'text/html' }); return res.end('<html>404</html>'); }
    if (req.url.startsWith('/api/health')) { res.writeHead(200, { 'content-type': 'application/json' }); return res.end('{"ok":true}'); }
    res.writeHead(200, { 'content-type': 'text/html' }); return res.end('<html></html>');
  });
  r = await run(bad.port);
  bad.srv.close();
  ok(r.status === 1, 'راوت API بيرجع HTML: بيخرج بـ1', String(r.status));
  ok(/فشل عند: \/api\/version/.test(r.stdout || ''), 'بيقول «فشل عند» بالاسم', (r.stdout || '').split('\n').filter((l) => /فشل عند/.test(l)).join(''));
  ok(/الرد مش JSON/.test(r.stdout || ''), 'بيوضّح إن الرد مش JSON');

  // ---- ٣) سيرفر واقف = فشل ----
  r = await new Promise((resolve) => { execFile(process.execPath, [SMOKE, '--base', 'http://127.0.0.1:1'], { encoding: 'utf8', timeout: 60000 }, (err, stdout) => resolve({ status: err ? 1 : 0, stdout: stdout || '' })); });
  ok(r.status === 1, 'سيرفر واقف: بيخرج بـ1', String(r.status));

  // ---- ٤) مفيش بيانات دخول في الملف ----
  const src = fs.readFileSync(SMOKE, 'utf8');
  ok(!/password\s*[:=]\s*['"][^'"]+['"]/i.test(src), 'مفيش كلمة سر مكتوبة في السكربت');
  ok(/SMOKE_USER|SMOKE_CLIENT/.test(src), 'بيقرا بيانات الدخول من البيئة');
  ok(/\/api\/portal\/claims/.test(src) && /\/api\/portal\/truck\//.test(src), 'بيغطي مسارات البوابة الجديدة');
  ok(/readOnly|دخول حقيقي|login\(/.test(src), 'فيه دخول حقيقي للشاشات');

  console.log(fail ? '\nFAILED: ' + fail : '\nALL OK');
  process.exit(fail ? 1 : 0);
})();
