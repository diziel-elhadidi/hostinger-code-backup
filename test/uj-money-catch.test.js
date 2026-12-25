'use strict';
// test/uj-money-catch.test.js — MONEY-CATCH-1222 (١/٦): invoices.js:470
// قبل: `try { tripsplit.resolve() } catch { return null }` → التوزيع بيتحسب بنسب الإعدادات بدل نسب النقلة الخاصة (op_split)،
//       والتدقيق بيسجّل «الفحص نجح» بنسب غلط — مفيش أي أثر للفشل.
// بعد:  فشل قراءة النسب بيوقف الحساب برسالة واضحة (fail-closed) — مفيش توزيع بنسب مش بتاعة النقلة.
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('x  ' + l + (x ? ' — ' + x : '')); } };

const IS = require(path.join(ROOT, 'invoicesplit'));

// ١) النقلة ليها نسبة خاصة → بترجع كـoverride
let r = IS.resolveOrThrow('OP-1', { tripsplit: { resolve: () => ({ source: 'trip', pct: { admin_fee_pct: 0.03, diesel_margin_pct: 0.05, agent_commission_pct: 0.01 } }) } });
ok(r && r.admin_pct === 0.03 && r.comm_pct === 0.05 && r.agent_pct === 0.01, 'نسبة النقلة الخاصة بتتحول لـoverride صح', JSON.stringify(r));

// ٢) مفيش نسبة خاصة → null (يستخدم الإعدادات، وده الصح)
r = IS.resolveOrThrow('OP-1', { tripsplit: { resolve: () => ({ source: 'settings', pct: {} }) } });
ok(r === null, 'مفيش نسبة خاصة → null (نسب الإعدادات زي ما هي)');

// ٣) resolve بيرمي → الحساب بيقف (قبل الإصلاح كان بيرجّع null ويكمّل بنسب الإعدادات)
let threw = null;
try { IS.resolveOrThrow('OP-1', { tripsplit: { resolve: () => { throw new Error('db locked'); } } }); } catch (e) { threw = e; }
ok(threw && threw.code === 'SPLIT_UNRESOLVED' && threw.status === 400, 'فشل resolve → خطأ 400 بدل ما يعدّي بصمت', threw ? threw.code : 'مفيش رمي');
ok(threw && /مش هنستخدم نسب الإعدادات/.test(threw.message), 'الرسالة بتقول إننا مش بنستخدم نسب الإعدادات');

// ٤) resolve بيرجّع فاضي → بيقف كمان
threw = null;
try { IS.resolveOrThrow('OP-1', { tripsplit: { resolve: () => null } }); } catch (e) { threw = e; }
ok(threw && threw.code === 'SPLIT_EMPTY', 'resolve فاضي → خطأ بدل ما يعدّي');

// ٥) الوصل في invoices.js — الـIIFE الصامتة اتشالت
const INV = fs.readFileSync(path.join(ROOT, 'invoices.js'), 'utf8');
ok(/require\('\.\/invoicesplit'\)\.resolveOrThrow\(opCode\)/.test(INV), 'invoices.js بينادي الموديول الجديد');
ok(!/require\('\.\/tripsplit'\)\.resolve\(opCode\); \} catch \(e\) \{ return null; \}/.test(INV), 'الـcatch الصامت القديم اتشال');

console.log('\n' + pass + ' نجح · ' + fail + ' فشل');
process.exit(fail ? 1 : 0);
