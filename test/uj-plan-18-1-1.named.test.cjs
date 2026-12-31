'use strict';
// UJ-PLAN-18.1.1: تصاريح الخطة بتقرا رخصة العربية بعد الإسناد وتنبّه لو منتهية (موديول الخطط على قاعدة في الذاكرة).
const N = require('./_named')('UJ-PLAN-18.1.1');
// ٣١ ديسمبر ٢٠٢٦ (وكيل فحص P01): الفحص ده عن تصاريح الخطة مش عن بوابة أوراق العميل.
// transportplans.order بينادي reqquote.assertClientDocs (بيقرا parties/documents من قاعدة التطبيق)،
// والهَمالة دي قاعدة في الميموري من غير الجداول دي — فبنعزل البوابة صراحةً بدل ما نضيف بيانات وهمية.
{ const _p = require.resolve('../reqquote'); require.cache[_p] = { id: _p, filename: _p, loaded: true, exports: { assertClientDocs() { }, assertClientDocsApproved() { }, clientDocs: () => ({ ok: true, kind: 'شركة', need: [], missing: [], unapproved: [] }), clientClass: () => ({ kind: 'company' }) } }; }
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
