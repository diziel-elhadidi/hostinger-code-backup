'use strict';
// MONEY-CATCH-1222 — فشل قراءة نسب التوزيع ما يتحولش لـ null بصمت (كان التوزيع بيتحسب بنسب الإعدادات
// والتدقيق يسجّل «نجح» بنسب غلط). القاعدة: الحاجة اللي مش معروفة تفشل مقفولة.
const path = require('node:path');
const SP = require('../invoicesplit');
let n = 0, bad = 0;
const ok = (c, m, x) => { n++; if (!c) { bad++; console.log('✗ ' + m + (x !== undefined ? ' :: ' + x : '')); } else console.log('✓ ' + m); };
const throwsWith = (fn) => { try { fn(); return null; } catch (e) { return e; } };

// ١) resolve بيرمي ⇒ بيوقف الحساب برسالة وسبب، مش null
const e1 = throwsWith(() => SP.resolveOrThrow('OP-1', { tripsplit: { resolve: () => { throw new Error('db locked'); } } }));
ok(!!e1, '١) فشل resolve بيرمي (مش بيرجّع null بصمت)');
ok(e1 && e1.code === 'SPLIT_UNRESOLVED', '٢) الكود SPLIT_UNRESOLVED', e1 && e1.code);
ok(e1 && e1.status === 400, '٣) الرد ٤٠٠ مش ٢٠٠', e1 && e1.status);
ok(e1 && /OP-1/.test(e1.message) && /db locked/.test(e1.message), '٤) الرسالة فيها كود النقلة والسبب', e1 && e1.message);
ok(e1 && /مش هنستخدم نسب الإعدادات/.test(e1.message), '٥) الرسالة بتقول صريح إنه مش هيستعمل نسب الإعدادات بدلها', e1 && e1.message);

// ٢) resolve بيرجّع فاضي ⇒ فشل مقفول كمان
const e2 = throwsWith(() => SP.resolveOrThrow('OP-2', { tripsplit: { resolve: () => null } }));
ok(!!e2 && e2.code === 'SPLIT_EMPTY', '٦) resolve فاضي ⇒ SPLIT_EMPTY', e2 && e2.code);

// ٣) نجاح: نسب النقلة بتتحول لأسماء الفاتورة
const ov = SP.resolveOrThrow('OP-3', { tripsplit: { resolve: () => ({ source: 'trip', pct: { admin_fee_pct: 10, diesel_margin_pct: 15, agent_commission_pct: 5 } }) } });
ok(!!ov && ov.admin_pct === 10 && ov.comm_pct === 15 && ov.agent_pct === 5, '٧) نسب النقلة بتوصل بالاسم الصح', JSON.stringify(ov));

// ٤) نقلة بنسب الإعدادات (مش override) ⇒ null عادي بدون رمي
const ov2 = SP.resolveOrThrow('OP-4', { tripsplit: { resolve: () => ({ source: 'settings', pct: { admin_fee_pct: 99 } }) } });
ok(ov2 === null, '٨) مصدره الإعدادات ⇒ مفيش override (مفيش رمي)', JSON.stringify(ov2));

// ٥) invoices.js بيمر على المسار المقفول مش على catch صامت
const fs = require('node:fs');
const inv = fs.readFileSync(path.join(__dirname, '..', 'invoices.js'), 'utf8');
ok(/require\('\.\/invoicesplit'\)/.test(inv) || /invoicesplit/.test(inv), '٩) invoices.js بيستخدم invoicesplit');
ok(!/try\s*\{\s*return require\('\.\/tripsplit'\)\.resolve\([^)]*\);\s*\}\s*catch[^}]*return null/.test(inv), '١٠) مفيش catch صامت بيرجّع null حوالين resolve');
ok(/SPLIT_UNRESOLVED|resolveOrThrow/.test(inv), '١١) مسار الفشل المقفول موجود في invoices.js');

console.log('\nMONEY-CATCH-1222: ' + (n - bad) + ' ناجح، ' + bad + ' فاشل');
process.exit(bad ? 1 : 0);
