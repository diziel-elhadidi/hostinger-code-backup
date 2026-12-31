'use strict';
/* TENANT-INIT — أول تشغيل لشركة جديدة: إنشاء مجلد البيانات وختم settings.env_name
   node test/TENANT-INIT.test.js */
const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path');
const { execFileSync } = require('node:child_process');
let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } };
const ROOT = path.join(__dirname, '..');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'dz-init-'));
const DATA = path.join(TMP, 'nova-data');
fs.copyFileSync(path.join(ROOT, 'tenants', 'diziel.json'), path.join(TMP, 'diziel.json'));
const mk = (id, roots) => fs.writeFileSync(path.join(TMP, id + '.json'), JSON.stringify({
  id, status: 'active', brand: { name_ar: 'نوفا للنقل', name_en: 'Nova Freight', domains: [id + '.diziel.app'], colors: {} },
  paths: roots ? { data_dir: roots.test, env_roots: roots } : { data_dir: '/x' },
  licence: { type: 'subscription', expires_at: '2027-06-30' }, settings_defaults: {} }));
mk('nova', { test: DATA });
mk('noroots', null);
const run = (args) => { try { return { code: 0, out: execFileSync(process.execPath, [path.join(ROOT, 'tools', 'tenant-init.js'), ...args], { env: Object.assign({}, process.env, { DZ_TENANTS_DIR: TMP }), encoding: 'utf8' }) }; } catch (e) { return { code: e.status || 1, out: String(e.stdout || '') + String(e.stderr || '') }; } };

ok(run(['--env', 'test']).code === 1, 'من غير --id = رفض');
ok(run(['--id', 'nova', '--env', 'prod']).code === 1, 'برود مرفوض من الأداة');
ok(run(['--id', 'ghost', '--env', 'test']).code === 1, 'شركة مش موجودة = رفض');
ok(run(['--id', 'diziel', '--env', 'test']).code === 1, 'ديزل ممنوعة');
ok(run(['--id', 'noroots', '--env', 'test']).code === 1, 'شركة بلا مسار معلن = رفض');

const pre = run(['--id', 'nova', '--env', 'test']);
ok(pre.code === 0 && !fs.existsSync(DATA), 'المعاينة مابتكتبش حاجة', pre.out.slice(0, 80));

const ap = run(['--id', 'nova', '--env', 'test', '--apply']);
ok(ap.code === 0 && fs.existsSync(path.join(DATA, 'app.db')), 'الإنشاء عمل قاعدة', ap.out.slice(-120));
process.env.DZ_TENANTS_DIR = TMP;   // الحارس بيقرا مسارات الشركات من نفس المجلد
delete require.cache[require.resolve('../envguard')];
delete require.cache[require.resolve('../tenantpaths')];
delete require.cache[require.resolve('../tenant')];
const G = require('../envguard');
const chk = G.check({ dataDir: DATA });
ok(chk.ok === true && chk.stamp === 'test', 'الحارس قبل بعد الختم', JSON.stringify(chk.problems));

const again = run(['--id', 'nova', '--env', 'test', '--apply']);
ok(again.code === 1 && /مختومة/.test(again.out), 'قاعدة مختومة مابتتلمسش', again.out.slice(0, 100));

fs.rmSync(TMP, { recursive: true, force: true });
console.log((fails ? '✗ فشل ' : '✓ نجح ') + (checks - fails) + ' · فشل ' + fails);
process.exit(fails ? 1 : 0);
