'use strict';
// test/portal-fake-sales-role.test.js — PORTAL-FAKE-SALES-ROLE
//
// البند: «بوابة العميل بتبعت { role:'sales' } للسيرفر في ٣ مواضع».
// العيب: بوابة prepare() بتستخدم u.role لتحديد الحقول القابلة للكتابة، فالعميل كان
// بيتبعت بصفة موظف مبيعات — يعني الرول المزوّر هو اللي بيحدد الصلاحية، والعميل بيتحسب
// «مبيعات» في التدقيق وإسناد المبيعات والتقارير.
//
// الإصلاح: القايمة الصريحة (allowFields) بتحمي، مش الرول — والبوابة بتبعت الرول الحقيقي.
const fs = require('fs');
const path = require('path');
const FG = require('../fieldgate');

let fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + x : '')); } else console.log('✓ ' + l); };

const def = { create: ['admin', 'executive', 'sales', 'seed'], editDefault: ['admin', 'executive', 'sales'], update: ['admin', 'executive', 'sales'] };
const client = { role: 'client', username: 'portal-user' };
const sales = { role: 'sales', username: 'emp' };

// ١) حقل في القايمة + رول client → بيعدّي
ok(FG.canWriteField({ k: 'tons' }, client, def, null, { allowFields: ['tons'] }) === true, '١) حقل في القايمة + رول client بيعدّي');

// ٢) حقل مش في القايمة + رول client → بيترفض
ok(FG.canWriteField({ k: 'supplier_price' }, client, def, null, { allowFields: ['tons'] }) === false, '٢) حقل خارج القايمة + رول client بيترفض');
ok(FG.canWriteField({ k: 'supplier_price' }, client, def, null, {}) === false, '٣) من غير allowFields خالص بيترفض', '');
ok(FG.canWriteField({ k: 'tons' }, client, def, null, {}) === false, '٤) رول client لوحده مابيعدّيش أي حقل في العروض');

// ٣) سلوك المبيعات ما اتغيّرش
ok(FG.canWriteField({ k: 'unit_price' }, sales, def, null, {}) === true, '٥) موظف المبيعات زي ما هو');
ok(FG.canWriteField({ k: 'x', not: ['sales'] }, sales, def, null, {}) === false, '٦) حقل ممنوع على المبيعات لسه ممنوع');
ok(FG.canWriteField({ k: 'x', not: ['sales'] }, sales, def, null, { allowFields: ['x'] }) === true, '٧) القايمة الصريحة بتعدّي حتى على f.not (لأنها قرار البوابة)');

// ٤) مصدر البوابة: مفيش رول مزوّر، وفيه allowFields في التلات مواضع
const P = fs.readFileSync(path.join(__dirname, '..', 'portal.js'), 'utf8');
ok(!/role:\s*'sales'/.test(P), '٨) مفيش role: sales في portal.js');
// ١ يناير ٢٠٢٧: الرقم الثابت (٣) بقى قديم — القايمة اتوصّلت في مواضع أكتر بعد كده، والرقم الثابت
// بيفضل يفشل مع كل توسيع. الأقوى: **كل** نداء ctx.prepare في البوابة لازم يمرّر allowFields.
const _prepLines = P.split('\n').filter((l) => l.includes('ctx.prepare('));
const _noAllow = _prepLines.filter((l) => !l.includes('allowFields:'));
ok(_prepLines.length >= 7, '٩) كل نداءات ctx.prepare في البوابة (العدد)', _prepLines.length);
ok(_noAllow.length === 0, '٩ب) مفيش ctx.prepare من غير allowFields في portal.js', _noAllow.map((l) => l.slice(0, 80)));
ok(/role:\s*u\.role/.test(P), '١٠) البوابة بتبعت رول المستخدم الحقيقي');

// ٥) القايمة نفسها مش أوسع من الأول: أسعار المورد مش فيها
const m = P.match(/const PORTAL_FIELDS_CREATE = new Set\(\[([\s\S]*?)\]\);/);
const list = new Set((m ? m[1].match(/'[^']+'/g) || [] : []).map((x) => x.slice(1, -1)));
ok(list.size >= 70, '١١) القايمة اتقرأت', list.size);
ok(!list.has('supplier_price') && !list.has('margin') && !list.has('supplier_paid'), '١٢) سعر المورد/الهامش مش في قايمة البوابة');
// قرار محمد 2026-12-25 (PORTAL-PRICE-FIELDS-WRITABLE): حقول الفلوس اتشالت من القايمة.
// السلوك القديم (unit_price مسموح للعميل) اتلغى بقرار — مش عيب في التيست.
ok(!list.has('unit_price'), '١٣) unit_price اتشال من القايمة بقرار محمد 2026-12-25');
ok(list.has('cargo_value'), '١٣-ب) cargo_value فضل (قيمة معلنة للتأمين)');

// ٦) server.js بيستخدم البوابة الجديدة
const S = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
ok(/require\('\.\/fieldgate'\)\.canWriteField\(f, u, def, existing, opts\)/.test(S), '١٤) prepare() بقت بتحكم بالقايمة مش بالرول');

if (fail) { console.log('FAIL ' + fail); process.exit(1); }
console.log('PASS 15/15');
process.exit(0);
