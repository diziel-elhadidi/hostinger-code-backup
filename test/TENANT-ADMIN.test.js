'use strict';
// test/TENANT-ADMIN.test.js — قارئ الشركات للمالك (قراءة فقط)
//   node test/TENANT-ADMIN.test.js
const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path');
let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } };
const ROOT = path.join(__dirname, '..');
const TA = require('../tenantadmin');

const rows = TA.list();
ok(rows.length >= 1, 'فيه شركة واحدة على الأقل', rows.length);
const dz = rows.find((r) => r.id === 'diziel');
ok(!!dz, 'ديزل موجودة في القائمة');
ok(dz && dz.licence.reason === 'owner', 'ديزل ترخيصها مالك');
ok(dz && dz.domains.includes('dashboard.diziel.app'), 'دومين اللوحة معلن');
ok(dz && dz.env_roots && dz.env_roots.test && dz.env_roots.dashboard && dz.env_roots.prod, 'مسارات التلات بيئات موجودة');
ok(dz && dz.data_dir === '/home/u203575446/domains/dashboard.diziel.app/ops-data', 'مسار بيانات ديزل زي envguard', dz && dz.data_dir);

const s = TA.summary(rows);
ok(s.total === rows.length, 'الملخص بيعد كل الشركات');
ok(s.active >= 1, 'فيه شركة سارية واحدة على الأقل');
ok(Array.isArray(s.ids) && s.ids.includes('diziel'), 'الملخص بيرجّع الأسماء');

// شركة ناقصة البيانات: تحذيرات صريحة، مش صف سليم
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'dz-admin-'));
fs.writeFileSync(path.join(TMP, 'half.json'), JSON.stringify({ id: 'half', brand: { name_ar: 'نص', name_en: 'Half', domains: [] }, licence: { type: 'subscription', expires_at: '2020-01-01' } }));
const { spawnSync } = require('node:child_process');
const r = spawnSync(process.execPath, ['-e', `const A=require(${JSON.stringify(path.join(ROOT, 'tenantadmin.js'))});process.stdout.write(JSON.stringify(A.row('half')))`], { env: Object.assign({}, process.env, { DZ_TENANTS_DIR: TMP }), encoding: 'utf8' });
let half = {}; try { half = JSON.parse(r.stdout || '{}'); } catch (e) {}
ok(half && half.issues && half.issues.includes('licence-expired'), 'شركة منتهية = تحذير ترخيص', JSON.stringify(half.issues));
ok(half && half.issues.includes('no-domain'), 'شركة بدون دومين = تحذير');
ok(half && half.issues.includes('no-data-dir'), 'شركة بدون مسار بيانات = تحذير');
fs.rmSync(TMP, { recursive: true, force: true });

console.log((fails ? '✗ فشل ' : '✓ نجح ') + (checks - fails) + ' · فشل ' + fails);
process.exit(fails ? 1 : 0);
