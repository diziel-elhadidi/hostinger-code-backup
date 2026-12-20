'use strict';
// UJ-PLAN — الراوتات: /api/portal/plans/* (التوصيل والصلاحيات وشكل الردود)
const fs = require('node:fs'); const path = require('node:path');
const { boot, ok, throws, finish, PLAN } = require('./ujplan-harness.cjs');
const { p } = boot();

// سياق بوابة مزيّف — نفس اللي portal.js بيبعته للموديول
let last = null;
const send = (res, code, body) => { last = { code, body }; return true; };
const bad = (m) => { const e = new Error(m); e.status = 400; return e; };
const nf = (m) => { const e = new Error(m || 'مش موجود'); e.status = 404; return e; };
const forbid = (m) => { const e = new Error(m); e.status = 403; return e; };
const ctxClient = { u: { username: 'client1' }, res: {}, send, bad, nf, forbid, context: () => ({ kind: 'client', p: { code: 'CL01' }, perms: {} }) };
const ctxSupplier = Object.assign({}, ctxClient, { context: () => ({ kind: 'supplier', p: { code: 'SU01' }, perms: {} }) });

ok(p.serve(['portal', 'plans'], 'GET', Object.assign({}, ctxClient, { b: null })) === true, 'راوت القايمة موجود');
ok(last.code === 200 && Array.isArray(last.body.plans) && last.body.lists.frequency.length === 4, 'القايمة بترجع الخطط والقوايم');
ok(p.serve(['portal', 'plans'], 'POST', Object.assign({}, ctxClient, { b: PLAN })) === true, 'راوت الإنشاء موجود');
const id = last.body.id;
ok(last.code === 200 && id > 0 && last.body.est_price === 2000, 'الإنشاء بيرجع الخطة مسعّرة');
ok(p.serve(['portal', 'plans', String(id), 'order'], 'POST', Object.assign({}, ctxClient, { b: {} })) === true, 'راوت التحويل لطلب');
ok(last.body.offer === 'OF1' && last.body.plan.locked === true, 'الطلب اتعمل والخطة اتقفلت');
ok(p.serve(['portal', 'plans', String(id), 'share'], 'POST', Object.assign({}, ctxClient, { b: {} })) === true, 'راوت المشاركة');
ok(/^\/plan\.html\?t=[a-f0-9]{32}$/.test(last.body.url), 'المشاركة بترجع لينك صفحة عامة', last.body.url);
throws(() => p.serve(['portal', 'plans', '9999'], 'GET', Object.assign({}, ctxClient, { b: null })), 'خطة مش موجودة → خطأ 404 للبوابة');
throws(() => p.serve(['portal', 'plans'], 'GET', Object.assign({}, ctxSupplier, { b: null })), 'مورد ممنوع من راوتات الخطط');
ok(p.serve(['portal', 'other'], 'GET', ctxClient) === false, 'أي راوت تاني بيسيب البوابة تكمل');

const PORTAL = fs.readFileSync(path.join(__dirname, '..', 'portal.js'), 'utf8');
ok(/transportplans'\)\.serve\(p, method, \{ u, b: \(typeof b !== 'undefined' \? b : null\)/.test(PORTAL), 'موديول الخطط متسجل في portal.js');
ok((PORTAL.match(/transportplans'\)\.serve\(/g) || []).length === 2, 'متسجل في مساري GET و POST');
const SERVER = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
ok(/p\[0\] === 'public' && p\[1\] === 'plan' && p\[2\]/.test(SERVER), 'راوت عام لمشاركة الخطة في server.js');
finish();
