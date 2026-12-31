'use strict';
/* TENANT-NO-BRAND-LEAK — الصفحة العامة لشركة مش ديزل مافيهاش «ديزل» ولا «الشبكة العنكبوتية»
   node test/TENANT-NO-BRAND-LEAK.test.js
   التيست بيقلع السيرفر الحقيقي ويقرا HTML اللي بيتقدّم فعلًا — مش بيدوّر في الكود. */
const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path');
const { spawn } = require('node:child_process'); const http = require('node:http');
let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } };
const ROOT = path.join(__dirname, '..');
const DATA = path.join(os.tmpdir(), 'dz-test-leak-' + process.pid);
try { fs.rmSync(DATA, { recursive: true, force: true }); } catch (e) {}
fs.mkdirSync(DATA, { recursive: true });
fs.writeFileSync(path.join(DATA, '.drill'), '');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'dz-leak-'));
fs.copyFileSync(path.join(ROOT, 'tenants', 'diziel.json'), path.join(TMP, 'diziel.json'));
fs.writeFileSync(path.join(TMP, 'acme.json'), JSON.stringify({ id: 'acme', status: 'active',
  brand: { name_ar: 'أكمي للنقل', name_en: 'Acme Freight', domains: ['acme.diziel.app'], colors: {} },
  licence: { type: 'subscription', expires_at: '2027-12-31' }, settings_defaults: {} }, null, 2));

const PORT = 8931;
const get = (host, p) => new Promise((res, rej) => {
  const r = http.request({ host: '127.0.0.1', port: PORT, path: p || '/', method: 'GET', headers: { host, 'accept-encoding': 'identity' } }, (x) => {
    let b = ''; x.setEncoding('utf8'); x.on('data', (d) => b += d); x.on('end', () => res({ code: x.statusCode, body: b }));
  });
  r.on('error', rej); r.end();
});

(async () => {
  const srv = spawn(process.execPath, ['server.js'], { cwd: ROOT, env: Object.assign({}, process.env, { DATA_DIR: DATA, DZ_TENANTS_DIR: TMP, PORT: String(PORT), DZ_TEST_CODE_ROOT: ROOT }) });
  let out = ''; srv.stdout.on('data', (d) => out += d); srv.stderr.on('data', (d) => out += d);
  let up = false;
  for (let i = 0; i < 400 && !up; i++) { await new Promise((r) => setTimeout(r, 250)); up = /Server on/.test(out); }
  ok(up, 'السيرفر قلع', out.slice(-200));

  const a = await get('acme.diziel.app');
  ok(a.code === 200, 'صفحة الشركة التانية ٢٠٠', a.code);
  const dz = (a.body.match(/ديزل/g) || []).length;
  const spider = (a.body.match(/الشبكة العنكبوتية/g) || []).length;
  const ctx = (a.body.match(/.{40}ديزل.{20}/g) || []).slice(0, 3);
  ok(dz === 0, 'مافيش «ديزل» في صفحة الشركة التانية', dz + ' مرة: ' + JSON.stringify(ctx));
  ok(spider === 0, 'مافيش «الشبكة العنكبوتية» في صفحة الشركة التانية', spider + ' مرة');
  ok(/أكمي للنقل/.test(a.body), 'اسم الشركة التانية ظاهر');

  const d = await get('diziel.app');
  ok(d.code === 200 || d.code === 301, 'صفحة ديزل بترد', d.code);
  if (d.code === 200) ok(/ديزل/.test(d.body), 'ديزل لسه بتظهر «ديزل» زي الأول');

  // ٢٠٢٦-١٢-٣١ (أمر main): مش النص بس — الصور واللوجو والـfavicon وog:image كمان.
  const imgs = (a.body.match(/(?:src|href|content)="[^"]*(?:\/icons\/site-|\/img\/logo|\/img\/dz-mark|\/favicon\.ico)[^"]*"/g) || []);
  ok(imgs.length === 0, 'مافيش أي صورة من أصل ديزل في الرد', JSON.stringify(imgs.slice(0, 4)));
  ok(!/diziel\.com/.test(a.body), 'مافيش دومين ديزل في الروابط المطلقة', (a.body.match(/.{30}diziel\.com.{20}/g) || [])[0] || '');
  const icon = (a.body.match(/<link rel="icon" href="([^"]+)"/) || [])[1] || '';
  ok(/data:image\/svg\+xml/.test(icon) || /acme/.test(icon), 'الـfavicon اتبدّل (مش favicon ديزل)', icon.slice(0, 80));
  const ogi = (a.body.match(/<meta property="og:image" content="([^"]+)"/) || [])[1] || '';
  ok(!/diziel/.test(ogi), 'og:image مش صورة ديزل', ogi.slice(0, 80));
  ok(/dz-tenant-mark/.test(a.body) || /acme-logo/.test(a.body), 'اللوجو: دايرة بحرف الاسم أو لوجو الشركة', '');
  ok(/id="dz-tenant-brand"/.test(a.body), 'قاعدة تمنع علامة ديزل في الهيدر اللي بيترسم في المتصفح', '');
  const dzp = await get('diziel.com');
  ok(!/id="dz-tenant-brand"/.test(dzp.body), 'ديزل مافيهاش أي قاعدة شركة (صفحتها زي ما هي)', '');

  const u = await get('stranger.example');
  ok(u.code === 404, 'دومين غريب = ٤٠٤', u.code);

  try { srv.kill('SIGKILL'); } catch (e) {}
  try { fs.rmSync(DATA, { recursive: true, force: true }); } catch (e) {}
  try { fs.rmSync(TMP, { recursive: true, force: true }); } catch (e) {}
  console.log((fails ? '✗ فشل ' : '✓ نجح ') + (checks - fails) + ' · فشل ' + fails);
  process.exit(fails ? 1 : 0);
})();
