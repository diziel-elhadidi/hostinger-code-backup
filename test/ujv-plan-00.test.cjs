'use strict';
// UJ-PLAN-00 — مسارات الخطة: راوتات البوابة وردودها وصلاحياتها
const { named } = require('./ujv-harness.cjs');
const N = named('UJ-PLAN-00');
const { boot, PLAN } = require('./ujplan-harness.cjs');
const { p } = boot();
// CLIENT-DOCS-GATE (٢٨ ديسمبر ٢٠٢٦): تحويل الخطة لطلب بقى بيمر على بوابة أوراق العميل، والهَمالة دي
// بتشغّل موديول الخطط على قاعدة في الميموري من غير طرف/مستندات. بوابة الأوراق ليها تيستاتها،
// فبنسدّها هنا عشان البند ده يقيس راوتات الخطط نفسها.
try { const rq = require('../reqquote'); rq.assertClientDocs = () => { }; } catch (e) { console.log('  (reqquote stub: ' + e.message + ')'); }
let last = null;
const send = (res, code, body) => { last = { code, body }; return true; };
const bad = (m) => Object.assign(new Error(m), { status: 400 });
const nf = (m) => Object.assign(new Error(m || 'مش موجود'), { status: 404 });
const forbid = (m) => Object.assign(new Error(m), { status: 403 });
const ctx = (kind) => ({ u: { username: 'c1' }, res: {}, send, bad, nf, forbid, context: () => ({ kind, p: { code: 'CL01' }, perms: {} }) });
N.ok(p.serve(['portal', 'plans'], 'GET', Object.assign(ctx('client'), { b: null })) === true, 'راوت القايمة موجود', true);
N.ok(last.code === 200 && Array.isArray(last.body.plans) && last.body.lists.frequency.length === 4, 'القايمة بترجع الخطط والقوايم', last.body && Object.keys(last.body));
N.ok(p.serve(['portal', 'plans'], 'POST', Object.assign(ctx('client'), { b: PLAN })) === true && last.body.id > 0, 'راوت الإنشاء بيرد بخطة', last.body && last.body.id);
const id = last.body.id;
N.ok(p.serve(['portal', 'plans', String(id), 'order'], 'POST', Object.assign(ctx('client'), { b: {} })) === true, 'راوت التحويل لطلب موجود', true);
N.ok(p.serve(['portal', 'plans', String(id), 'share'], 'POST', Object.assign(ctx('client'), { b: {} })) === true && /plan\.html/.test(last.body.url), 'راوت المشاركة بيرد بلينك', last.body && last.body.url);
let e = null; try { p.serve(['portal', 'plans', '9999'], 'GET', Object.assign(ctx('client'), { b: null })); } catch (x) { e = x; }
N.ok(!!e && e.status === 404, 'خطة مش موجودة → 404', e && e.status);
let e2 = null; try { p.serve(['portal', 'plans'], 'GET', Object.assign(ctx('supplier'), { b: null })); } catch (x) { e2 = x; }
N.ok(!!e2 && e2.status === 403, 'المورد ممنوع من راوتات الخطط', e2 && e2.status);
let e3 = null; try { p.serve(['portal', 'plans'], 'GET', Object.assign(ctx('client'), { u: null, b: null })); } catch (x) { e3 = x; }
N.ok(!!e3 && e3.status === 401, 'طلب مجهول → سجّل الدخول', e3 && e3.status);
N.ok(p.serve(['portal', 'other'], 'GET', ctx('client')) === false, 'راوت تاني بيسيب البوابة تكمل', true);
N.done();
