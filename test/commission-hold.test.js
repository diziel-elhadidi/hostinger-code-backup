'use strict';
// test/commission-hold.test.js — قاعدة ٥ (قرار محمد): عمولة ديزل بتتحجز الأول من كل تحصيل.
// in-process على الموديول مباشرةً (GOVERNANCE §١٧: مفيش سيرفر).
const path = require('node:path'); const fs = require('node:fs'); const os = require('node:os');
// في الـCI الحارس بيقبل مجلد بيانات اسمه dz-test-* جوه RUNNER_TEMP ومعاه ملف .drill (envguard.isDrillDir)
const CI_DATA = process.env.DZ_ENVGUARD_CI === '1' || process.env.CI === 'true';
const DIR = process.env.CH_DIR || (CI_DATA
  ? path.join(process.env.RUNNER_TEMP || os.tmpdir(), 'dz-test-commission-hold')
  : path.join(__dirname, '..', '.chdata'));
if (path.resolve(DIR) === path.resolve(path.join(__dirname, '..'))) {
  throw new Error('CH_DIR لازم يكون مجلد بيانات منفصل، مش جذر الريبو');
}
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
// مجلد البيانات لازم يفضل معروف كدريل للحارس (envguard.isDrillDir) — الختم ملف .drill
try { fs.writeFileSync(path.join(DIR, '.drill'), 'drill\n'); } catch (e) {}
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
const D = require('../db');
const CH = require('../commissionhold');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) pass++; else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 200) : '')); } };
CH.ensure();
const OP = 'OP-TEST-CH-1';
const BOSS = { username: 'boss', role: 'admin' };
const CLERK = { username: 'clerk', role: 'operations' };
const o1 = CH.open(OP, 900, 'جنيه', { username: 't' });
ok(o1.ok && o1.due === 900 && o1.reserved === 0, 'فتح حجز بعمولة ٩٠٠', o1);
const o2 = CH.open(OP, 5000, 'جنيه', { username: 't' });
ok(o2.duplicate && o2.due === 900, 'إعادة الفتح ما بتغيّرش المستحق', o2);
const r1 = CH.reserve(OP, 400, { username: 't' }, 'TX-1');
ok(r1.reserved_now === 400 && r1.remaining === 500 && r1.owner_share === 0, 'تحصيل ٤٠٠ كله للعمولة (المتبقي ٥٠٠)', r1);
const r2v = CH.reserve(OP, 1000, { username: 't' }, 'TX-2');
ok(r2v.reserved_now === 500 && r2v.covered && r2v.owner_share === 500, 'بعد اكتمال العمولة، الباقي لصاحب العربية', r2v);
const r3 = CH.reserve(OP, 700, { username: 't' }, 'TX-3');
ok(r3.reserved_now === 0 && r3.owner_share === 700, 'العمولة مكتملة: الزيادة كلها للمالك', r3);
const st = CH.state(OP);
ok(st.exists && st.due === 900 && st.reserved === 900, 'الحالة: مستحق ٩٠٠ ومحجوز ٩٠٠', st);
// الإفراج للمسؤول المالي بس (scope.moneyBoss): موظف عادي = 403
let deny = null; try { CH.release(OP, 900, CLERK, 'إقفال مالي'); } catch (e) { deny = e; }
ok(deny && deny.status === 403 && deny.code === 'FORBIDDEN', 'الإفراج ممنوع على موظف عادي (403)', deny && deny.code);
const rel = CH.release(OP, 900, BOSS, 'إقفال مالي');
ok(rel && rel.ok !== false && rel.state && rel.state.released === 900, 'الإفراج عند الإقفال (مدير النظام)', rel);
let threw = null; try { CH.reserve('OP-NO-HOLD', 100, { username: 't' }); } catch (e) { threw = e; }
ok(threw && threw.code === 'NO_HOLD', 'حجز بلا فتح = NO_HOLD', threw && threw.code);
const src = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
ok(/commissionhold/.test(src('stages.js')), 'التحميل بيفتح الحجز (stages.js)');
ok(/commissionhold/.test(src('server.js')) && /reserve\(/.test(src('server.js')), 'التحصيل بيحجز (server.js)');
ok(/commissionhold/.test(src('db.js')) && /release\(/.test(src('db.js')), 'الإقفال المالي بيفرج (db.js)');
ok(/owner_pay_before_client_pays:\s*false/.test(src('meta.js')), 'إعداد owner_pay_before_client_pays = false');
console.log('\nالنتيجة: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
