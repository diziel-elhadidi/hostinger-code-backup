// ITEM: UJ-PLAN-18.1.1
const path = require('node:path');
'use strict';
// UJ-PLAN-18.1.1: تصاريح الخطة بتقرا رخصة العربية بعد الإسناد وتنبّه لو منتهية (موديول الخطط على قاعدة في الذاكرة).
const N = require('./_named')('UJ-PLAN-18.1.1');
// DOCS-GATE-STUB (٣١ ديسمبر ٢٠٢٦): بوابة أوراق العميل اللي TRIP-01 ضافها على «اطلب بضغطة» بتقرا قاعدة
// التطبيق الحقيقية (reqquote.clientDocs)، والحَمالة دي قاعدة في الذاكرة من غير عميل ولا مستندات — فالطلب
// كان بيسقط قبل ما أي فحص من فحوص الخطة يشتغل. البوابة نفسها ليها تيست بتاعها، وهنا بنعزلها عشان الفحص
// يفضل على اللي بيتقيس فعلًا: تصاريح الخطة ورخصة العربية.
try { const _rq = require.resolve(path.join(__dirname, '..', 'reqquote')); require.cache[_rq] = { id: _rq, filename: _rq, loaded: true, exports: { assertClientDocs: () => ({ ok: true }), clientDocs: () => ({ kind: 'person', why: '', need: [], missing: [], unapproved: [], ok: true }) } }; } catch (e) { }
const { boot, PLAN } = require('./ujplan-harness.cjs');
const { p, db } = boot();
db.exec('CREATE TABLE IF NOT EXISTS trucks (code TEXT PRIMARY KEY, license_exp TEXT, insurance_exp TEXT)');
db.exec('CREATE TABLE IF NOT EXISTS drivers (code TEXT PRIMARY KEY, license_exp TEXT)');
db.exec('CREATE TABLE IF NOT EXISTS operations (code TEXT PRIMARY KEY, offer TEXT, truck TEXT, driver TEXT, status TEXT)');
const a = p.create('CL01', PLAN, 'c');
const r = p.order('CL01', a.id, {}, 'c');
db.prepare('INSERT INTO trucks (code, license_exp, insurance_exp) VALUES (?,?,?)').run('TR-N1', '2026-12-01', '2027-06-01');
db.prepare('INSERT INTO operations (code, offer, truck, driver, status) VALUES (?,?,?,?,?)').run('OP-N1', r.offer, 'TR-N1', null, 'تم التسليم');
const al = p.checkRisks('CL01', a.id, 'c').alerts;
N.ok(al.some((x) => x.kind === 'تصريح' && /TR-N1/.test(x.text)), 'تنبيه تصريح بيسمّي العربية TR-N1', al.map((x) => x.text).join(' | ') || 'مفيش تنبيهات');
N.done();
