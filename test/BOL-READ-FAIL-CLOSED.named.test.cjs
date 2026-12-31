'use strict';
// BOL-READ-FAIL-CLOSED — البوليصة مستند وفلوس: فشل قراءة ⇒ ٥٠٠ عربي + swallowed_read،
// مش بوليصة بمبالغ ناقصة. (أمر main ٣١ ديسمبر ٢٠٢٦)
const fs = require('node:fs'); const path = require('node:path');
const DIR = require('./_drill').mk('bolfc-');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
fs.writeFileSync(path.join(DIR, '.drill'), '');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 240) : '')); } else { pass++; console.log('ok ' + l); } };
const R = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const BOLSRC = R('bol.js');

// ١) الكود: مسار الطباعة مابقاش بيلقط فشل الإعدادات بهدوء
const anchor = BOLSRC.indexOf("p[2] === 'print'");
const printSlice = BOLSRC.slice(anchor, anchor + 3000);
ok(!/\) \} catch \{\}/.test(printSlice), 'مسار الطباعة مابقاش فيه catch {} فاضي');
ok(/readFailed\('الإعدادات الضريبية/.test(printSlice), 'فشل قراءة الإعدادات الضريبية ⇒ readFailed');
ok(/BOL_COMPANY_DATA_MISSING/.test(printSlice), 'بيانات الشركة الناقصة ليها كود خطأ واضح');
ok(/BOL_READ_FAILED/.test(BOLSRC) && /swallowed_read/.test(BOLSRC), 'في كود خطأ وأثر swallowed_read');
ok(/catch \(e\) \{ throw readFailed\('حساب النقلة \(computeAll\)'/.test(BOLSRC), 'فشل computeAll ⇒ readFailed مش صف خام');

// ١ب) BOL-SETTINGS-JSON-QUOTES: القيم على برود متخزنة JSON string ("231450") — الحارس بيشيل العلامات
const BOLMOD = require('../bol');
const CS = BOLMOD.cleanSetting;
ok(CS('"231450"') === '231450', 'السجل المتخزن JSON string بيتقرا 231450', CS('"231450"'));
ok(CS('762692901') === '762692901', 'الرقم الضريبي المتخزن JSON string بيتقرا 762692901', CS('762692901'));
ok(CS(762692901) === '762692901', 'الرقم المتخزن كرقم بيتقرا صح', CS(762692901));
ok(CS('  "231450"  ') === '231450', 'المسافات حوالين القيمة مابتأثرش', CS('  "231450"  '));
ok(CS('') === '' && CS(null) === '' && CS('""') === '', 'الفاضي بيفضل فاضي (ده اللي بيقفل الطباعة)', [CS(''), CS(null), CS('""')]);
ok(/const _tax = cleanSetting\(st\.company_tax_id\)/.test(BOLSRC) && /if \(!_tax \|\| !_cr\)/.test(BOLSRC), 'الحارس بيقارن القيمة النضيفة مش شكل التخزين');
ok(/broker_reg_ready: !!\(_tax && _cr\)/.test(BOLSRC), 'بوابة السجل والضريبي بتقرا القيمة النضيفة كمان');

// ٢) سلوكي: computeAll لو رمى، إعادة بناء البوليصة بترمي ٥٠٠ عربي وبتسجّل الأثر
const D = require('../db');
let op = null;
try { D.db.prepare("INSERT INTO operations(code,offer,status,start_date) VALUES('OP-BOLFC-1','OF-BOLFC','تم التسليم','2026-12-31')").run(); op = 'OP-BOLFC-1'; } catch (e) { op = null; }
ok(!!op, 'اتعملت نقلة للاختبار', op);
let bolId = null;
try {
  D.db.prepare("INSERT INTO bols(bol_no,seal_no,verify_code,op_code,version,status,snapshot,issued_by,issued_at) VALUES(?,?,?,?,?,?,?,?,?)")
    .run('BOL-BOLFC-1', 'S-BOLFC', 'V-BOLFC', op, 1, 'valid', JSON.stringify({ code: op }), 'ops1', new Date().toISOString());
  const r = D.db.prepare("SELECT id FROM bols WHERE bol_no='BOL-BOLFC-1'").get(); bolId = r && r.id;
} catch (e) { bolId = null; }
ok(!!bolId, 'اتعملت بوليصة للاختبار', bolId);

// نكسر compute عن قصد
const cmpPath = require.resolve('../compute');
const realCmp = require.cache[cmpPath];
require.cache[cmpPath] = { id: cmpPath, filename: cmpPath, loaded: true, exports: { computeAll() { throw new Error('db locked (اختبار)'); } } };
let threw = null;
try { require('../bol').reviseFromLive('BOL-BOLFC-1', { username: 'ops1' }, 'اختبار'); } catch (e) { threw = e; }
if (realCmp) require.cache[cmpPath] = realCmp; else delete require.cache[cmpPath];

ok(threw && threw.status === 500, 'إعادة البناء بترمي ٥٠٠', threw && { status: threw.status, code: threw.code });
ok(threw && threw.code === 'BOL_READ_FAILED', 'كود الخطأ BOL_READ_FAILED', threw && threw.code);
ok(threw && /تعذّر تجهيز البوليصة/.test(String(threw.message)) && /مفيش طباعة بمستند ناقص/.test(String(threw.message)), 'الرسالة عربية ومفهومة', threw && threw.message);
ok(threw && threw.swallowed_read && threw.swallowed_read.where, 'الخطأ شايل تفاصيل القراءة الفاشلة', threw && threw.swallowed_read);
let aud = 0; try { aud = Number(D.db.prepare("SELECT COUNT(*) c FROM audit WHERE action='swallowed_read'").get().c); } catch (e) { aud = -1; }
ok(aud >= 1, 'الفشل اتسجل في التدقيق كـswallowed_read', aud);

// ٣) ومفيش بوليصة جديدة اتكتبت من نسخة ناقصة
let vers = -1; try { vers = D.db.prepare("SELECT version FROM bols WHERE bol_no='BOL-BOLFC-1'").get().version; } catch (e) { vers = -1; }
ok(vers === 1, 'مفيش إصدار جديد اتعمل من بيانات ناقصة', vers);

console.log('\n' + pass + ' pass · ' + fail + ' fail');
fs.rmSync(DIR, { recursive: true, force: true });
process.exit(fail ? 1 : 0);
