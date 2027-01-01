'use strict';
// ============================================================================
// UJ-ORG-5.3 — النطاق بيتطبّق على السجل نفسه، مش على النقلات وأوامر الشغل بس
//   node test/uj-org-5-3-scope-expansion.test.js
//
// العيب اللي بيقفله: موظف نطاقه «مشاريع محددة» كان بيتقفل على أوامر الشغل والنقلات،
// وبيفضل شايف عملاء وموردين وشاحنات ومقطورات كل المشاريع. الفحص ده بيوسّع النطاق
// للأطراف والأسطول والحركات المالية.
//   قاعدة الخفّة: سجل مالوش أي مشروع معروف ما بيتخفيش (عميل جديد لسه من غير طلب).
// ============================================================================
const path = require('node:path');
const os = require('node:os');
const fs = require('node:fs');

let pass = 0, fail = 0;
const t = (label, fn) => { try { fn(); console.log('✓ ' + label); pass++; } catch (e) { console.log('✗ ' + label + ' — ' + e.message); fail++; } };
const ok = (c, m) => { if (!c) throw new Error(m || 'شرط مش متحقق'); };

const DIR = path.join(os.homedir(), '.dz-test-org53');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.COOKIE_SECURE = '0';
process.env.ADMIN_PASSWORD = 'Org53!pass1234'; process.env.FEATURE_2FA = '0'; process.env.DIZIEL_BREAKGLASS = '1';
process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

const D = require('../db');
const K = require('../compute');
const SC = require('../scope');
const cols = (tb) => new Set(D.db.prepare(`PRAGMA table_info("${tb}")`).all().map(r => r.name));
const ins = (tb, o) => { const have = cols(tb); const k = Object.keys(o).filter(x => have.has(x)); return D.db.prepare(`INSERT INTO "${tb}" (${k.map(x => '"' + x + '"').join(',')}) VALUES (${k.map(() => '?').join(',')})`).run(...k.map(x => o[x])).lastInsertRowid; };

// بيانات: مشروعين، طرف لكل مشروع، طرف جديد بلا أي مشروع
ins('projects', { code: 'PRJ-A', name: 'مشروع أ', status: 'نشط' });
ins('projects', { code: 'PRJ-B', name: 'مشروع ب', status: 'نشط' });
ins('parties', { code: 'P-A', name: 'عميل أ', type: 'عميل مباشر', status: 'نشط', sales_emp: 'EM9' });
ins('parties', { code: 'P-B', name: 'عميل ب', type: 'عميل مباشر', status: 'نشط', sales_emp: 'EM9' });
ins('parties', { code: 'P-NEW', name: 'عميل جديد', type: 'عميل مباشر', status: 'نشط', sales_emp: 'EM9' });
ins('parties', { code: 'P-C', name: 'عميل ج', type: 'عميل مباشر', status: 'نشط', sales_emp: 'EM8' });
ins('parties', { code: 'S-A', name: 'مورد أ', type: 'مورد', status: 'نشط' });
ins('offers', { code: 'F-A', client: 'P-A', project: 'PRJ-A', status: 'مقبول' });
ins('offers', { code: 'F-B', client: 'P-B', project: 'PRJ-B', status: 'مقبول' });
ins('trucks', { code: 'TR-A', supplier: 'S-A', status: 'نشط' });
ins('trucks', { code: 'TR-B', supplier: 'S-A', status: 'نشط' });
ins('operations', { code: 'OP-A', offer: 'F-A', client: 'P-A', supplier: 'S-A', truck: 'TR-A', status: 'جارية' });
ins('operations', { code: 'OP-B', offer: 'F-B', client: 'P-B', supplier: 'S-A', truck: 'TR-B', status: 'جارية' });
ins('employees', { code: 'EM9', name: 'موظف مشروع أ', role: 'سيلز', scope: 'مشاريع محددة', status: 'نشط' });
ins('project_members', { project: 'PRJ-A', username: 's9' });

const c = K.computeAll();
const u = { id: 9009, role: 'sales', employee: 'EM9', username: 's9', lead: false, name: 'موظف مشروع أ' };
const row = (e, code) => (c.maps[{ parties: 'par', trucks: 'trk', operations: 'ops', offers: 'off' }[e]] || new Map()).get(code) || (c.R[e] || []).find(r => String(r.code) === code);

t('الطرف اللي في مشروعه بيشوفه', () => ok(SC.see('parties', row('parties', 'P-A'), u, c) === true, 'P-A اتخفي'));
t('الطرف اللي في مشروع تاني ما بيشوفهوش', () => ok(SC.see('parties', row('parties', 'P-B'), u, c) === false, 'P-B لسه ظاهر — النطاق مش متطبّق على الأطراف'));
t('العميل الجديد اللي لسه من غير طلب ما بيتخفيش', () => ok(SC.see('parties', row('parties', 'P-NEW'), u, c) === true, 'P-NEW اتخفي — عميل جديد هيغيب عن المبيعات'));
const uData = { id: 9010, role: 'data', employee: 'EM9', username: 's9', lead: false, name: 'مسؤول أسطول' };
t('العربية اللي شغالة في مشروعه بيشوفها', () => ok(SC.see('trucks', row('trucks', 'TR-A'), uData, c) === true, 'TR-A اتخفي'));
t('العربية اللي شغالة في مشروع تاني ما بيشوفهاش', () => ok(SC.see('trucks', row('trucks', 'TR-B'), uData, c) === false, 'TR-B لسه ظاهرة — النطاق مش متطبّق على الأسطول'));
t('النقلة بره نطاقه ما بيشوفهاش', () => ok(SC.see('operations', row('operations', 'OP-B'), u, c) === false, 'OP-B لسه ظاهرة'));
t('النقلة جوّه نطاقه بيشوفها', () => ok(SC.see('operations', row('operations', 'OP-A'), u, c) === true, 'OP-A اتخفي'));
t('مدير النظام ما بيتقيّدش بالنطاق', () => { const a = { id: 9001, role: 'admin', username: 'adm' }; ok(SC.see('parties', row('parties', 'P-B'), a, c) === true, 'الأدمن اتقيّد'); });
t('الموظف «كل الأقسام» ما بيتقيّدش', () => { ins('employees', { code: 'EM8', name: 'موظف كله', role: 'سيلز', scope: 'كل الأقسام', status: 'نشط' }); const u2 = { id: 9008, role: 'sales', employee: 'EM8', username: 's8', lead: false }; const c2 = K.computeAll(); ok(SC.see('parties', (c2.maps.par.get('P-C') || {}), u2, c2) === true, 'موظف كل الأقسام اتقيّد'); });

t('العدّاد بيطابق اللي الموظف شايفه (مفيش سجل مخفي في العدّ)', () => {
  const vis = SC.scopedR(u, c);
  const codes = vis.parties.map((p) => String(p.code));
  ok(codes.includes('P-A'), 'الطرف اللي في نطاقه مش في القايمة');
  ok(codes.includes('P-NEW'), 'العميل الجديد اتخفي');
  ok(!codes.includes('P-B'), 'الطرف اللي بره نطاقه لسه في القايمة المفلترة');
  ok(vis.parties.length === 2, 'عدد الأطراف في العدّاد ' + vis.parties.length + ' والمفروض ٢');
  const ud = { id: 9011, role: 'data', employee: 'EM9', username: 's9' };
  const vd = SC.scopedR(ud, c);
  const tc = vd.trucks.map((x) => String(x.code)).sort().join(',');
  ok(tc === 'TR-A', 'عدّاد الأسطول بيعدّ عربيات بره النطاق: [' + tc + ']');
});

t('قاعدة الخفّة مكتوبة في الدليل', () => {
  const g = fs.readFileSync(path.join(__dirname, '..', 'docs/GOVERNANCE.md'), 'utf8');
  ok(g.includes('قاعدة الخفّة'), 'القاعدة مش مكتوبة في docs/GOVERNANCE.md');
  ok(/العدّاد = اللي شايفه/.test(g), 'قاعدة تطابق العدّاد مش مكتوبة');
});

t('الموظف عنده حقل «قسم» في الشاشة مربوط بعمود employees.dept', () => {
  const M = require('../meta');
  const f = (M.entities.employees.fields || []).find((x) => x.k === 'dept');
  ok(!!f, 'مفيش حقل dept في كيان الموظفين');
  ok(Array.isArray(f.opts) || typeof f.opts === 'string', 'حقل القسم من غير قايمة اختيارات');
  ok(cols('employees').has('dept'), 'عمود employees.dept مش موجود في الداتا');
});

console.log('\nuj-org-5-3: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
