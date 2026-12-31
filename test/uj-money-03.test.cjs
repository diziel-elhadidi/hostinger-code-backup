'use strict';
// test/uj-money-03.test.cjs — بند UJ-MONEY-03: invoices.creditOf ما تبلعش الخطأ وترجع صفر.
// الصفر معناه «مفيش رصيد» — ادعاء كاذب. أي فشل في القراءة لازم يبان (يرمي)، مش يتحول لصفر.
// الأساس: invoices.js creditOf (كانت try/catch { return 0 }) — اتصلحت ٢٠ ديسمبر.
const path = require('node:path'); const fs = require('node:fs');
const EXT = process.env.DATA_DIR || null;
const DIR = EXT || path.join(__dirname, '..', '.testdata-uj-money-03');
const OWN = !EXT;
if (OWN) { fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true }); }
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true,
  exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => {}, assertNotProdWrite: () => {}, drillActive: () => false,
    testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test',
    check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) {}
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => {}, note: () => {}, warn: () => {} } }; } catch (e) {}
const D = require('../db'); const IV = require('../invoices');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x ? ' — ' + x : '')); } else { pass++; console.log('ok ' + l); } };
const db = D.db;
IV.ensureClientCredits();

// ١) جدول فاضي = صفر حقيقي (مش خطأ) — الصفر هنا صدق.
ok(IV.creditOf('NOBODY', 'جنيه') === 0, 'طرف بلا صفوف = صفر (صفر صدق مش خطأ)');

// ٢) صف «رصيد» بيتحسب، وصف «رد مطلوب» مايتحسبش.
db.prepare("INSERT INTO client_credits(party_code,currency,amount,remaining,refund_state,source,created_at) VALUES('M3-A','جنيه',900,900,'رصيد','اختبار',?)").run(new Date().toISOString());
db.prepare("INSERT INTO client_credits(party_code,currency,amount,remaining,refund_state,source,created_at) VALUES('M3-A','جنيه',6000,0,'رد مطلوب','اختبار',?)").run(new Date().toISOString());
ok(IV.creditOf('M3-A', 'جنيه') === 900, 'بيجمع remaining لصفوف «رصيد» بس', String(IV.creditOf('M3-A', 'جنيه')));

// ٣) العيب الأصلي: خطأ قاعدة بيانات كان بيتحول لصفر. دلوقتي لازم يرمي.
const src = fs.readFileSync(path.join(__dirname, '..', 'invoices.js'), 'utf8');
ok(!/catch\s*\([^)]*\)\s*\{\s*return\s+0\s*;?\s*\}/.test(src.split('function creditOf')[1].split('function addCredit')[0]),
  'مفيش catch بيرجع 0 جوه creditOf');
db.exec('ALTER TABLE client_credits RENAME TO client_credits_hidden');
let threw = null, ret = 'NO-THROW';
try { ret = IV.creditOf('M3-A', 'جنيه'); } catch (e) { threw = e; }
ok(!!threw, 'قراءة فاشلة بترمي — مش بترجع صفر', threw ? String(threw.message).slice(0, 80) : 'رجعت ' + ret);
ok(ret !== 0, 'مافيش صفر كاذب لما القراءة تفشل', 'ret=' + ret);
db.exec('ALTER TABLE client_credits_hidden RENAME TO client_credits');

// ٤) البوابة: رقم الرصيد اللي بيتعرض للعميل لازم يجي من creditOf مش من SUM(amount).
const portal = fs.readFileSync(path.join(__dirname, '..', 'portal.js'), 'utf8');
const blk = portal.split("p[1] === 'credit'")[1].split("p[1] === 'collections'")[0] || '';
ok(/creditOf/.test(blk), 'مسار «رصيد العميل» في البوابة بيقرا من invoices.creditOf', '');
ok(/balance:\s*_bal/.test(blk), 'الرصيد اللي بيتبعت للعميل هو ناتج creditOf مش مجموع amount', '');
ok(/unavailable/.test(blk) && /تعذّر تحميل الرصيد/.test(blk), 'القراءة الفاشلة بتظهر «تعذّر تحميل الرصيد» مش صفر', '');

console.log('\n' + pass + ' pass · ' + fail + ' fail');
if (OWN) fs.rmSync(DIR, { recursive: true, force: true });
process.exit(fail ? 1 : 0);
