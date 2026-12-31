'use strict';
/* TENANT-ADMIN-ROUTE — شاشة الشركات عند المالك: قراءة فقط + صلاحية المالك
   node test/TENANT-ADMIN-ROUTE.test.js */
const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path');
let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } };
const ROOT = path.join(__dirname, '..');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'dz-ta-'));
fs.copyFileSync(path.join(ROOT, 'tenants', 'diziel.json'), path.join(TMP, 'diziel.json'));
process.env.DZ_TENANTS_DIR = TMP;
const R = require('../tenantsadmin');

function ctx(u, method, p) {
  const o = { req: {}, res: {}, p, method, u, out: null };
  o.send = (res, code, data) => { o.out = { code, data }; return true; };
  o.forbid = (m) => { const e = new Error(m); e.status = 403; return e; };
  return o;
}

(async () => {
  const admin = ctx({ id: 1, role: 'admin' }, 'GET', ['tenants']);
  const handled = await R.route(admin);
  ok(handled === true, 'المسار اتعامل');
  ok(admin.out && admin.out.code === 200, 'المالك بياخد 200', admin.out && admin.out.code);
  ok(admin.out && Array.isArray(admin.out.data.rows) && admin.out.data.rows.length >= 1, 'بيرجّع صفوف الشركات');
  const dz = admin.out.data.rows.find((r) => r.id === 'diziel');
  ok(!!dz && dz.licence.reason === 'owner', 'ديزل في القائمة بترخيص مالك');
  ok(admin.out.data.summary && admin.out.data.summary.total >= 1, 'فيه ملخص');

  const exec = ctx({ id: 2, role: 'executive' }, 'GET', ['tenants']);
  await R.route(exec);
  ok(exec.out && exec.out.code === 200, 'التنفيذي بياخد 200 كمان');

  let forbidden = null;
  try { await R.route(ctx({ id: 3, role: 'sales' }, 'GET', ['tenants'])); } catch (e) { forbidden = e; }
  ok(!!forbidden && forbidden.status === 403, 'دور تاني = 403');

  const noUser = ctx(null, 'GET', ['tenants']);
  await R.route(noUser);
  ok(noUser.out && noUser.out.code === 401, 'من غير مستخدم = 401');

  ok((await R.route(ctx({ id: 1, role: 'admin' }, 'POST', ['tenants']))) === false, 'POST مابيتعاملش (قراءة فقط)');
  ok((await R.route(ctx({ id: 1, role: 'admin' }, 'GET', ['meta']))) === false, 'مسارات تانية مابتتلمسش');

  fs.rmSync(TMP, { recursive: true, force: true });
  console.log((fails ? '✗ فشل ' : '✓ نجح ') + (checks - fails) + ' · فشل ' + fails);
  process.exit(fails ? 1 : 0);
})();
