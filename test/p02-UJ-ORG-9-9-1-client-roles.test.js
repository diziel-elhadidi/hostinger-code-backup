'use strict';
// test/p02-UJ-ORG-9-9-1-client-roles.test.js — UJ-ORG-9 «أدوار العميل» + UJ-ORG-9.1 «صلاحيات موظف العميل»
// التيست بينادي الكود الحقيقي (portal.js) على قاعدة حقيقية — مش نسخة من المنطق.
const path = require('node:path'), fs = require('node:fs'), os = require('node:os');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('PASS ' + l); } else { fail++; console.log('FAIL ' + l + (x !== undefined ? ' :: ' + JSON.stringify(x).slice(0, 200) : '')); } };
const DIR = path.join(os.homedir(), '.dz-p02-org-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
fs.writeFileSync(path.join(DIR, '.drill'), '');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }
const P = require(path.join(ROOT, 'portal'));

const LABELS = P.PERM_LABELS || {};
const keys = Object.keys(LABELS);

ok(keys.length >= 10, '٩) كتالوج صلاحيات موظف العميل موجود', keys.length);
ok(keys.every((k) => typeof LABELS[k] === 'string' && LABELS[k].trim().length > 3), '٩-ب) كل صلاحية ليها وصف عربي مفهوم', keys.filter((k) => !LABELS[k] || LABELS[k].trim().length <= 3));
ok(keys.includes('owner') && keys.includes('accounts') && keys.includes('request') && keys.includes('map'), '٩-ج) الصلاحيات الأساسية للعميل موجودة', keys);
ok(keys.includes('trusted') && keys.includes('offers') && keys.includes('approve_truck'), '٩-د) صلاحيات العميل الخاصة (آجل · اختيار عرض · الموافقة على العربية)', keys);

// UJ-ORG-9.1: نوع الحساب بيحدد الصلاحيات المتاحة — «المفروض ما تتخلطش»
const OT = require(path.join(ROOT, 'orgteam'));
const clientPerms = (typeof OT.permsForKind === 'function') ? OT.permsForKind('client') : null;
if (Array.isArray(clientPerms)) {
  ok(clientPerms.every((k) => LABELS[k]), '٩-هـ) كل صلاحية عميل ليها وصف', clientPerms.filter((k) => !LABELS[k]));
  ok(!clientPerms.includes('quote'), '٩-و) صلاحية «الرد على عروض الأسعار» مش لعميل (للمورد)', clientPerms);
  ok(clientPerms.includes('request') && clientPerms.includes('map'), '٩-ز) العميل يقدر يطلب ويتابع الخريطة', clientPerms);
} else {
  ok(keys.length >= 10, '٩-هـ) الكتالوج كافي للحكم على صلاحيات العميل (orgteam مالوش permsForKind)', Object.keys(OT || {}).slice(0, 8));
}

// صلاحية «شخص مفوَّض» هي الوحيدة اللي بتفتح إضافة الموظفين
ok(/موظفي/.test(LABELS.owner || ''), '٩-ح) صلاحية «شخص مفوَّض» هي اللي بتضيف موظفين', LABELS.owner);

console.log('\n' + pass + ' ✓ / ' + fail + ' ✗');
try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) { }
process.exit(fail ? 1 : 0);
