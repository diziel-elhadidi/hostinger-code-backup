'use strict';
// test/uj-rc-block.test.js — UJ-RC-PRICE · UJ-RC-SOD
// قرار محمد 2026-12-22 (218010972): اعتماد السعر منع، وفصل المهام على المدفوعات منع.
// سيناريو ١٩: سعر مش معتمد مايظهرش للعميل ومايتنفذش.
// سيناريو ٢٠: نفس الموظف يسجّل الدفعة ويعتمدها → تترفض.
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } };

// ---------- سيناريو ١٩: اعتماد السعر ----------
const PG = require(path.join(ROOT, 'pricegate'));

ok(PG.enabled({}) === true, 'سيناريو ١٩: البوابة شغالة افتراضيًا (منع)', String(PG.enabled({})));
ok(PG.enabled({ price_confirm_enforce: false }) === false, 'سيناريو ١٩: إيقاف صريح بس هو اللي بيقفلها');
ok(PG.enabled({ price_confirm_enforce: true }) === true, 'سيناريو ١٩: تشغيل صريح شغال');

let r = PG.acceptBlocked({ code: 'ORD-1', price: 12000, price_confirmed_at: null }, {});
ok(r.ok === false && r.why === 'PRICE_NOT_CONFIRMED', 'سيناريو ١٩: سعر مش معتمد → القبول ممنوع', JSON.stringify(r));
ok(/لم يؤكد/.test(r.message || ''), 'سيناريو ١٩: الرسالة بتقول السبب');
r = PG.acceptBlocked({ code: 'ORD-1', price: 12000, price_confirmed_at: '2026-12-22T10:00:00Z' }, {});
ok(r.ok === true && r.why === 'CONFIRMED', 'سيناريو ١٩: سعر معتمد → القبول مسموح');
r = PG.acceptBlocked({ code: 'ORD-1', price: 12000 }, { price_confirm_enforce: false });
ok(r.ok === true && r.why === 'GATE_OFF', 'سيناريو ١٩: البوابة مقفولة بإعداد صريح → بتعدي');

const OA = fs.readFileSync(path.join(ROOT, 'offers-accept.js'), 'utf8');
ok(/require\('\.\/pricegate'\)\.enabled\(D\.getSettings\(\)\)/.test(OA), 'سيناريو ١٩: مسار قبول العرض بينادي البوابة');
ok(!/price_confirm_enforce === true/.test(OA), 'سيناريو ١٩: الشرط القديم (افتراضي مقفول) اتشال');

// ---------- سيناريو ٢٠: فصل المهام ----------
const PD = require(path.join(ROOT, 'payduty'));
let d = PD.approveBlocked({ code: 'TX-1', created_by: 'sara' }, { username: 'sara' });
ok(d.ok === false && d.why === 'SAME_USER', 'سيناريو ٢٠: نفس الموظف سجّل وبيعتمد → ممنوع', JSON.stringify(d));
ok(/شخص آخر/.test(d.message || ''), 'سيناريو ٢٠: الرسالة بتشرح المطلوب');
d = PD.approveBlocked({ code: 'TX-1', created_by: 'sara' }, { username: 'ahmed' });
ok(d.ok === true && d.why === 'DIFFERENT', 'سيناريو ٢٠: موظف تاني → مسموح');
d = PD.approveBlocked({ code: 'TX-1' }, { username: 'sara' });
ok(d.ok === true && d.why === 'NO_MAKER', 'سيناريو ٢٠: قيد قديم بلا مسجّل → مايتقفلش');
d = PD.approveBlocked({ code: 'TX-1', reported_by: 'sara' }, { username: 'sara' });
ok(d.ok === false, 'سيناريو ٢٠: reported_by بيتحسب كمان');
let threw = false;
try { PD.assertNotSelf({ created_by: 'sara' }, { username: 'sara' }); } catch (e) { threw = e.status === 403 && e.code === 'SOD_SAME_USER'; }
ok(threw, 'سيناريو ٢٠: assertNotSelf بيرمي 403 بكود SOD_SAME_USER');

const SRV = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
ok(/require\('\.\/payduty'\)\.assertNotSelf\(r, u\)/.test(SRV), 'سيناريو ٢٠: مسار اعتماد القيود بينادي الفحص المشترك');

console.log('\n' + pass + ' نجح · ' + fail + ' فشل');
console.log('COUNTER ok=' + pass + ' bad=' + fail);
process.exit(fail ? 1 : 0);
