'use strict';
/* TENANT-GUARD-2ND — الحارس بيقبل مجلد بيانات شركة تانية معلنة في ملفها، وبيفضل يرفض المجهول
   node test/TENANT-GUARD-2ND.test.js */
const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path');
let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } };
const ROOT = path.join(__dirname, '..');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'dz-g2-'));
const HOME = path.join(TMP, 'home');
const DOM = path.join(HOME, 'domains', 'acme.diziel.app');
const DATA = path.join(DOM, 'ops-data');
const CODE = path.join(DOM, 'code');
fs.mkdirSync(DATA, { recursive: true }); fs.mkdirSync(CODE, { recursive: true });
fs.writeFileSync(path.join(CODE, '.dz-test-env'), '');
fs.copyFileSync(path.join(ROOT, 'tenants', 'diziel.json'), path.join(TMP, 'diziel.json'));
const acme = { id: 'acme', status: 'active', brand: { name_ar: 'أكمي للنقل', name_en: 'Acme Freight', domains: ['acme.diziel.app'], colors: {} },
  paths: { data_dir: DATA, env_roots: { test: DATA } }, licence: { type: 'subscription', expires_at: '2027-12-31' }, settings_defaults: {} };
fs.writeFileSync(path.join(TMP, 'acme.json'), JSON.stringify(acme));
process.env.DZ_TENANTS_DIR = TMP;

// قاعدة مختومة «test»
const { DatabaseSync } = require('node:sqlite');
const db = new DatabaseSync(path.join(DATA, 'app.db'));
db.exec('CREATE TABLE settings (k TEXT PRIMARY KEY, v TEXT)');
db.prepare('INSERT INTO settings (k,v) VALUES (?,?)').run('env_name', JSON.stringify('test'));
db.close();

const G = require('../envguard');

ok(Array.isArray(G.TENANT_ROOTS) && G.TENANT_ROOTS.some((t) => t.id === 'acme' && t.env === 'test'), 'الشركة التانية اتقرت من ملفها', JSON.stringify(G.TENANT_ROOTS));
ok(G.envOfPath(DATA) === 'test', 'مجلد بيانات الشركة التانية = بيئة test', G.envOfPath(DATA));
ok(G.envOfCode(CODE) === 'test', 'كود الشركة التانية = بيئة test', G.envOfCode(CODE));
const c1 = G.check({ codeDir: CODE, dataDir: DATA });
ok(c1.ok === true, 'الحارس قبل إقلاع الشركة التانية', JSON.stringify(c1.problems));
ok(c1.dataEnv === 'test' && c1.codeEnv === 'test', 'البيئتين متطابقتين', c1.codeEnv + '/' + c1.dataEnv);

// مجهول لسه مرفوض
const UNK = path.join(TMP, 'random-dir'); fs.mkdirSync(UNK, { recursive: true });
ok(G.envOfPath(UNK) === null, 'مجلد مجهول = مفيش بيئة');
const c2 = G.check({ codeDir: CODE, dataDir: UNK });
ok(c2.ok === false, 'الحارس رفض المجلد المجهول', JSON.stringify(c2.problems.slice(0, 2)));

// ديزل زي ما هي
for (const k of ['prod', 'test', 'dashboard']) ok(G.ROOTS[k] === G.ROOTS_HARD[k], 'مسارات ديزل ماغيرتش: ' + k);

// شركة بتحاول تعلن مسار برود ديزل = مرفوض
fs.writeFileSync(path.join(TMP, 'evil.json'), JSON.stringify({ id: 'evil', status: 'active', brand: { name_ar: 'x', name_en: 'x', domains: ['evil.example'], colors: {} },
  paths: { data_dir: '/home/u203575446/ops-data', env_roots: { test: '/home/u203575446/ops-data' } }, licence: { type: 'subscription', expires_at: '2027-12-31' }, settings_defaults: {} }));
delete require.cache[require.resolve('../envguard')];
delete require.cache[require.resolve('../tenantpaths')];
delete require.cache[require.resolve('../tenant')];
const G2 = require('../envguard');
ok(G2.envOfPath('/home/u203575446/ops-data') === 'prod', 'شركة بتعلن مسار برود ديزل: الحارس بيقراه prod مش test (مش بتغيّر تسميته)', String(G2.envOfPath('/home/u203575446/ops-data')));

// ملف الشركة اتشال = مرفوض (fail-closed)
fs.rmSync(path.join(TMP, 'acme.json')); fs.rmSync(path.join(TMP, 'evil.json'));
delete require.cache[require.resolve('../envguard')];
delete require.cache[require.resolve('../tenantpaths')];
delete require.cache[require.resolve('../tenant')];
const G3 = require('../envguard');
ok(G3.envOfPath(DATA) === null, 'شيل ملف الشركة = مجلدها بقى مجهول (fail-closed)', String(G3.envOfPath(DATA)));

fs.rmSync(TMP, { recursive: true, force: true });
console.log((fails ? '✗ فشل ' : '✓ نجح ') + (checks - fails) + ' · فشل ' + fails);
process.exit(fails ? 1 : 0);
