'use strict';
// test/qa-tester-265.test.cjs — بند ٢٦٥: مختبر التطبيقات اليومي (ops/qa_tester.py).
// بيقوم سيرفر HTTP محلي صغير ويشغّل السكربت عليه: مرة كل المسارات سليمة (لازم ينجح)،
// ومرة /api/health بيرجع 500 (لازم يفشل بكود خروج 1 ويكتب تقرير فيه الفشل).
const path = require('node:path');
const fs = require('node:fs');
const http = require('node:http');
const { spawn, spawnSync } = require('node:child_process');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x ? ' — ' + x : '')); } else { pass++; console.log('ok ' + l); } };
const SCRIPT = path.join(__dirname, '..', '..', 'ops', 'qa_tester.py');
const OUT = path.join(__dirname, '..', '..', '.testdata-qa265');

ok(fs.existsSync(SCRIPT), 'ops/qa_tester.py موجود');
const py = spawnSync('python3', ['--version'], { encoding: 'utf8' });
ok(py.status === 0, 'python3 متاح', String(py.stderr || py.stdout).trim());
if (!fs.existsSync(SCRIPT) || py.status !== 0) { console.log('\n0 ناجح، ' + fail + ' فاشل'); process.exit(1); }

function server(healthStatus) {
  return new Promise((resolve) => {
    const s = http.createServer((req, res) => {
      const u = req.url.split('?')[0];
      if (u === '/api/health') { res.writeHead(healthStatus, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ ok: healthStatus === 200 })); }
      if (u === '/api/public') { res.writeHead(200, { 'content-type': 'application/json' }); return res.end('{}'); }
      if (u === '/api/meta') { res.writeHead(401, { 'content-type': 'application/json' }); return res.end('{"error":"login"}'); }
      if (u === '/' || u === '/staff/') { res.writeHead(200, { 'content-type': 'text/html' }); return res.end('<html></html>'); }
      res.writeHead(404); res.end('');
    });
    s.on('error', (e) => { console.log('listen error', e.message); });
    s.listen(0, () => resolve({ s, port: s.address().port }));   // كل الواجهات: بعض السيرفرات بتمنع الربط على 127.0.0.1 صريح
  });
}

// spawnSync بيقفل حلقة الأحداث، فالسيرفر المحلي مش هيقدر يرد. لازم spawn غير متزامن.
const runPy = (args) => new Promise((resolve) => {
  const c = spawn('python3', args);
  let out = '', err = '';
  c.stdout.on('data', (d) => { out += d; });
  c.stderr.on('data', (d) => { err += d; });
  c.on('close', (code) => resolve({ status: code, stdout: out, stderr: err }));
});

(async () => {
  fs.rmSync(OUT, { recursive: true, force: true });
  // ١) كل حاجة سليمة → نجاح
  let { s, port } = await server(200);
  let r = await runPy([SCRIPT, '--base', 'http://127.0.0.1:' + port, '--report-dir', OUT]);
  // بيئات بعض السيرفرات بتمنع الاتصال بـloopback تمامًا (اتصال مرفوض فورًا) — الاختبار يتخطى بهدوء
  // بدل ما يفشل كذبًا. الإثبات الحقيقي للسكربت بيتاخد من تشغيله على عنوان حقيقي (تيست/برود).
  if (/HTTP 0, [0-9]ms/.test(String(r.stdout))) {
    console.log('SKIP: البيئة دي بتمنع الاتصال بـ127.0.0.1 — شغّل السكربت على BASE_URL حقيقي للإثبات');
    fs.rmSync(OUT, { recursive: true, force: true });
    process.exit(2);
  }
  ok(r.status === 0, 'كل المسارات سليمة → كود خروج 0', String(r.stdout || '').slice(0, 200) + String(r.stderr || '').slice(0, 120));
  ok(/5\/5 ناجح|5\/5/.test(String(r.stdout)), 'الملخص بيقول ٥/٥', String(r.stdout).split('\n')[0]);
  const files = fs.existsSync(OUT) ? fs.readdirSync(OUT).filter((f) => /^qa-\d{4}-\d{2}-\d{2}\.json$/.test(f)) : [];
  ok(files.length === 1, 'تقرير JSON مكتوب بالتاريخ', files.join(','));
  const rep = files.length ? JSON.parse(fs.readFileSync(path.join(OUT, files[0]), 'utf8')) : null;
  ok(rep && rep.total === 5 && rep.failed === 0 && Array.isArray(rep.results), 'التقرير فيه ٥ فحوصات كلها ناجحة', rep && JSON.stringify({ total: rep.total, failed: rep.failed }));
  s.close();

  // ٢) /api/health واقع → فشل واضح
  ({ s, port } = await server(500));
  r = await runPy([SCRIPT, '--base', 'http://127.0.0.1:' + port, '--report-dir', OUT]);
  ok(r.status === 1, 'الخدمة واقعة → كود خروج 1', 'status=' + r.status);
  ok(/1\/5|✘/.test(String(r.stdout)), 'الملخص بيوضّح الفشل', String(r.stdout).split('\n').slice(0, 2).join(' | '));
  const f2 = fs.readdirSync(OUT).map((f) => JSON.parse(fs.readFileSync(path.join(OUT, f), 'utf8')));
  ok(f2.some((x) => x.failed >= 1), 'التقرير فيه فحص فاشل مسجّل');
  s.close();

  // ٣) مفيش أي كتابة في قاعدة البيانات ولا بيانات تجريبية — السكربت قراءة فقط
  const src = fs.readFileSync(SCRIPT, 'utf8');
  ok(!/INSERT|UPDATE |DELETE FROM|seed|demo/i.test(src), 'السكربت مفيهوش أي كتابة/بيانات تجريبية');

  fs.rmSync(OUT, { recursive: true, force: true });
  console.log('\n' + pass + ' ناجح، ' + fail + ' فاشل');
  process.exit(fail ? 1 : 0);
})();
