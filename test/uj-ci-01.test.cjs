'use strict';
// test/uj-ci-01.test.cjs — بند UJ-CI-01: التحقق الحقيقي في CI والسيرفر، مش «بيئة تيست».
// المطلوب: أمر بيشتغل ويرجّع نتيجة. التيست ده بيثبت إن ops/verify-live.sh:
//   (أ) بيخرج ٠ لما كل الفحوصات تنجح، (ب) بيخرج ١ لما فحص يفشل، (ج) بيرجّع ٢ من غير عنوان،
//   (د) قراءة بس — مفيش أي طلب كتابة.
const fs = require('node:fs'); const path = require('node:path'); const http = require('node:http');
const { spawnSync, execFile } = require('node:child_process');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x ? ' — ' + x : '')); } else { pass++; console.log('ok ' + l); } };
const root = path.join(__dirname, '..');
const script = path.join(root, 'ops', 'verify-live.sh');
ok(fs.existsSync(script), 'ops/verify-live.sh موجود');

function serve(handler) {
  return new Promise((res) => { const s = http.createServer(handler); s.listen(0, '127.0.0.1', () => res({ s, port: s.address().port })); });
}
// spawnSync بيقفل حلقة الأحداث فالسيرفر المحلي جوه نفس العملية مايردش — لازم spawn غير متزامن
const run = (base) => new Promise((res) => execFile('bash', [script, base], { cwd: root, timeout: 60000, env: Object.assign({}, process.env, { TIMEOUT: '3' }) }, (err, stdout, stderr) => res({ status: err ? (err.code == null ? 1 : err.code) : 0, stdout: String(stdout), stderr: String(stderr) })));
const seen = [];
const good = (req, r) => { seen.push(req.method + ' ' + req.url); r.writeHead(200, { 'content-type': 'application/json' }); r.end(req.url === '/api/health' ? '{"ok":true}' : '<html>ok</html>'); };

(async () => {
  // (أ) كله تمام → ٠
  const a = await serve(good);
  const ra = await run('http://127.0.0.1:' + a.port);
  a.s.close();
  ok(ra.status === 0, 'كل الفحوصات ناجحة = خروج ٠', 'rc=' + ra.status + ' ' + (ra.stdout || '').split('\n').slice(0, 2).join(' | '));
  ok(/تحقق حي: \d+ نجح · 0 فشل/.test(ra.stdout || ''), 'بيطبع نتيجة عددية', (ra.stdout || '').trim().split('\n').pop());
  ok(seen.every((s) => s.startsWith('GET ')), 'كل الطلبات GET — قراءة بس، مفيش أي كتابة على الحي', seen.filter((s) => !s.startsWith('GET ')).join(','));

  // (ب) فحص بيفشل → ١ + اسم الفحص
  const b = await serve((req, r) => { if (req.url === '/staff/') { r.writeHead(500); r.end('boom'); return; } good(req, r); });
  const rb = await run('http://127.0.0.1:' + b.port);
  b.s.close();
  ok(rb.status === 1, 'فحص فاشل = خروج ١ (مش صفر كاذب)', 'rc=' + rb.status);
  ok(/FAIL تطبيق الموظفين/.test(rb.stdout || ''), 'بيسّم الفحص الفاشل بالاسم', (rb.stdout || '').split('\n').filter((l) => /FAIL/.test(l)).join(' | '));
  ok(/1 فشل/.test(rb.stdout || ''), 'النتيجة العددية بتقول فشل', '');

  // (ج) مفيش عنوان → ٢ (استخدام غلط، مش نجاح)
  const rc = spawnSync('bash', [script], { cwd: root, encoding: 'utf8', timeout: 30000, env: Object.assign({}, process.env, { DZ_LIVE_BASE: '' }) });
  ok(rc.status === 2, 'من غير عنوان = خروج ٢', 'rc=' + rc.status);

  // (د) السكربت نفسه مابيكتبش: مفيش POST/PUT/DELETE
  const src = fs.readFileSync(script, 'utf8');
  ok(!/-X\s*(POST|PUT|DELETE|PATCH)/i.test(src), 'السكربت مافيهوش أي طلب كتابة', '');

  console.log('\n' + pass + ' pass · ' + fail + ' fail');
  process.exit(fail ? 1 : 0);
})();
