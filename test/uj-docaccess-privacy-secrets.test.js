'use strict';
// test/uj-docaccess-privacy-secrets.test.js — 2026-12-20
// التلات بنود اللي الـAPI بتاعها كان مبني ومحمي والواجهة بس ناقصة:
//   UJ-AR-06  سجل الوصول للمستندات (#/docaccess)  ← GET /api/document-access-log
//   UJ-PRV-9  خصوصية الأطراف (#/privacy)          ← GET/POST /api/privacy/*
//   UJ-PRV-10 خزنة الأسرار (#/secrets)            ← /api/secrets/* (secretsui.js زي ما هو)
// الفحص: الشاشات موجودة في app.js ومربوطة بالراوت والقايمة بصلاحيتها الصح،
// ومفيش أي ملف HTML جديد في public/ (قاعدة private/)، والمسارات نفسها بترد بالصلاحية الصح.
// التشغيل: node test/uj-docaccess-privacy-secrets.test.js
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('ok ' + l); } };

const DIR = path.join(os.homedir(), '.dz-test-uj-daps');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }
// المالك في قاعدة تدريب فاضية مش موجود؛ بنحقن isOwner عشان نفحص مسار المالك نفسه
try { const ip = require.resolve('../itperms'); require.cache[ip] = { id: ip, filename: ip, loaded: true, exports: { isOwner: (u) => !!u && String(u.username) === 'owner', adminOwnerReady: () => true } }; } catch (e) { }

const D = require('../db');
const APP = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');

const HttpErr = class extends Error { constructor(status, msg) { super(msg); this.status = status; } };
const bad = (m) => new HttpErr(400, m), forbid = (m = 'غير مسموح') => new HttpErr(403, m), nf = (m = 'غير موجود') => new HttpErr(404, m);
function mkRes() { const r = {}; r.writeHead = (s, h) => { r.status = s; r.headers = h || {}; }; r.end = (b) => { r.body = b; }; r.setHeader = () => { }; return r; }
const send = (res, status, body, headers) => { res.writeHead(status, headers); res.end(typeof body === 'string' ? body : JSON.stringify(body)); };
const readBody = async (req) => req._body || {};
const J = (res) => { try { return JSON.parse(res.body); } catch (e) { return {}; } };
const req0 = (url, body) => ({ url: url || '/api/x', method: 'GET', headers: {}, socket: { remoteAddress: '10.0.0.1' }, _body: body || {} });
const call = async (fn, ctx) => { try { await fn(ctx); return { threw: null }; } catch (e) { return { threw: e }; } };

D.db.exec(`CREATE TABLE IF NOT EXISTS document_access_log (id INTEGER PRIMARY KEY AUTOINCREMENT, request_id INTEGER, user_id INTEGER NOT NULL, role TEXT NOT NULL, attachment_id INTEGER, owner_ref TEXT, action TEXT NOT NULL, platform TEXT, ip TEXT, ts TEXT NOT NULL DEFAULT (datetime('now')))`);

(async () => {
// ================= ١) الشاشات موجودة ومربوطة =================
ok(/async function pageDocAccess\(main\)/.test(APP), 'UJ-AR-06: الشاشة pageDocAccess موجودة في app.js');
ok(/api\('document-access-log'/.test(APP), 'UJ-AR-06: بتنادي GET /api/document-access-log');
ok(/async function pagePrivacyDesk\(main\)/.test(APP), 'UJ-PRV-9: الشاشة pagePrivacyDesk موجودة في app.js');
ok(/api\('privacy'\)/.test(APP) && /api\('privacy\/parties\?q='/.test(APP) && /api\('privacy\/reveal'/.test(APP), 'UJ-PRV-9: بتنادي privacy · privacy/parties · privacy/reveal');
ok(/async function pageSecrets\(main\)/.test(APP), 'UJ-PRV-10: الشاشة pageSecrets موجودة في app.js');
ok(/fetch\('\/api\/secrets'/.test(APP) && /'gate\/verify'/.test(APP) && /'gate\/recovery'/.test(APP) && /'register'/.test(APP), 'UJ-PRV-10: بتتكلم مع /api/secrets (gate/verify · gate/recovery · register)');

// الراوت
ok(/k === 'docaccess'\)/.test(APP) && /await pageDocAccess\(main\)/.test(APP), 'الراوت: #/docaccess بيوصل للشاشة');
ok(/k === 'privacy'\)/.test(APP) && /await pagePrivacyDesk\(main\)/.test(APP), 'الراوت: #/privacy بيوصل للشاشة');
ok(/k === 'secrets'\)/.test(APP) && /await pageSecrets\(main\)/.test(APP), 'الراوت: #/secrets بيوصل للشاشة');

// القايمة
ok(/\['docaccess', 'سجل الوصول للمستندات'\]/.test(APP), 'القايمة: سجل الوصول للمستندات');
ok(/\['privacy', 'خصوصية الأطراف'\]/.test(APP), 'القايمة: خصوصية الأطراف');
ok(/\['secrets', 'خزنة الأسرار'\]/.test(APP), 'القايمة: خزنة الأسرار');
// TEST-EDIT-CITES-DECISION: 182 — الشرط كان بيثبّت إن docaccess هو آخر عنصر في قسمه (`'docaccess']]`).
//   الكوميت 35bf3c2 (2026-12-22، UJ-OFF-10) ضاف 'companydocs' بعده، فالعنصر مابقاش الأخير — والقسم نفسه ما اتغيّرش.
//   بقى بيقيس العضوية في القسم مش الترتيب جواه.
function navGroup(name) { const i = APP.indexOf("['" + name + "', ["); if (i < 0) return null; const j = APP.indexOf(']]', i); return j < 0 ? null : APP.slice(i, j + 2); }
const docsGroup = navGroup('المستندات'), adminGroup = navGroup('الإدارة');
ok(!!docsGroup && docsGroup.includes("'docaccess'"), 'القايمة: docaccess في قسم «المستندات»', docsGroup ? docsGroup.slice(0, 160) : 'القسم مش موجود');
ok(!!adminGroup && adminGroup.includes("'privacy'") && adminGroup.includes("'secrets'"), 'القايمة: privacy/secrets في قسم «الإدارة»', adminGroup ? adminGroup.slice(0, 160) : 'القسم مش موجود');

// الصلاحيات (زي ما السيرفر بيحكم بالحرف)
ok(/k === 'docaccess' \? m\.user\.role === 'admin'/.test(APP), 'الصلاحية: سجل الوصول لمدير النظام بس (زي docacl.isAdmin)');
ok(/k === 'privacy' \? \(m\.user\.role === 'privacy_officer' \|\| !!m\.user\.is_owner\)/.test(APP), 'الصلاحية: الخصوصية لمسؤول الخصوصية أو المالك بس (زي privacy.can)');
ok(/k === 'secrets' \? !!m\.user\.is_owner/.test(APP), 'الصلاحية: الخزنة للمالك بس (زي itperms.isOwner)');

// قاعدة private/: مفيش صفحات جديدة في public/
['docaccess', 'privacy-admin', 'secrets'].forEach((n) => ok(!fs.existsSync(path.join(__dirname, '..', 'public', n + '.html')), 'مفيش public/' + n + '.html (قاعدة private/)'));

// ================= ٢) سجل الوصول — السلوك =================
const docacl = require('../docacl');
D.db.prepare("INSERT INTO document_access_log(request_id,user_id,role,attachment_id,owner_ref,action,platform,ip,ts) VALUES(?,?,?,?,?,?,?,?,datetime('now','-1 day'))").run(7, 11, 'operations', 55, 'DRV-9', 'viewed', 'web', '10.0.0.9');
D.db.prepare("INSERT INTO document_access_log(request_id,user_id,role,attachment_id,owner_ref,action,platform,ip,ts) VALUES(?,?,?,?,?,?,?,?,datetime('now'))").run(8, 12, 'driver', 56, 'DRV-10', 'denied', 'app', '10.0.0.8');

let res = mkRes();
let r1 = await call(docacl.route, { req: req0('/api/document-access-log'), res, p: ['document-access-log'], method: 'GET', u: { id: 1, role: 'admin', username: 'adm' }, send, readBody, bad, nf, forbid });
ok(!r1.threw, 'السجل: الأدمن بيعدي', r1.threw && r1.threw.message);
ok(res.status === 200 && (J(res).rows || []).length === 2, 'السجل: بيرجع الصفوف (٢)', J(res).rows && J(res).rows.length);
ok((J(res).rows || []).every(r => 'user_id' in r && 'role' in r && 'action' in r && 'request_id' in r && 'ts' in r), 'السجل: كل صف فيه المستخدم والدور والإجراء والطلب والوقت');

res = mkRes();
r1 = await call(docacl.route, { req: req0('/api/document-access-log?user=11'), res, p: ['document-access-log'], method: 'GET', u: { id: 1, role: 'admin' }, send, readBody, bad, nf, forbid });
ok(!r1.threw && (J(res).rows || []).length === 1 && Number(J(res).rows[0].user_id) === 11, 'السجل: فلتر المستخدم بيشتغل', J(res).rows);

res = mkRes();
const day = new Date(Date.now() - 12 * 3600e3).toISOString().slice(0, 10);
r1 = await call(docacl.route, { req: req0('/api/document-access-log?from=' + encodeURIComponent(day + ' 00:00:00')), res, p: ['document-access-log'], method: 'GET', u: { id: 1, role: 'admin' }, send, readBody, bad, nf, forbid });
ok(!r1.threw && (J(res).rows || []).every(r => String(r.ts) >= day + ' 00:00:00'), 'السجل: فلتر التاريخ (من) بيقطع الأقدم', (J(res).rows || []).map(r => r.ts));

res = mkRes();
r1 = await call(docacl.route, { req: req0('/api/document-access-log'), res, p: ['document-access-log'], method: 'GET', u: { id: 2, role: 'operations' }, send, readBody, bad, nf, forbid });
ok(!!r1.threw && r1.threw.status === 403, 'السجل: غير الأدمن بياخد ٤٠٣', r1.threw && r1.threw.status);

// ================= ٣) الخصوصية — السلوك =================
const privacy = require('../privacy');
try { D.db.prepare("INSERT INTO parties(code,name,type,status,phone,phone2,national_id,address,tax_no,contact) VALUES(?,?,?,?,?,?,?,?,?,?)").run('CL-T1', 'محمد أحمد', 'عميل', 'نشط', '01000000000', '', '12345678901234', 'القاهرة', '12345', 'منى'); } catch (e) { }

res = mkRes();
let r2 = await call(privacy.route, { req: req0('/api/privacy'), res, p: ['privacy'], method: 'GET', u: { id: 1, role: 'admin', username: 'adm' }, send, readBody, forbid, bad, nf, ip: '10.0.0.1' });
ok(!!r2.threw && r2.threw.status === 403, 'الخصوصية: مدير النظام ممنوع (٤٠٣) — الصلاحية اتضيّقت', r2.threw && r2.threw.status);

res = mkRes();
r2 = await call(privacy.route, { req: req0('/api/privacy'), res, p: ['privacy'], method: 'GET', u: { id: 3, role: 'privacy_officer', username: 'po' }, send, readBody, forbid, bad, nf, ip: '10.0.0.1' });
ok(!r2.threw && res.status === 200 && J(res).counts && J(res).counts.parties >= 1, 'الخصوصية: مسؤول الخصوصية بيشوف النظرة العامة', J(res).counts);

res = mkRes();
r2 = await call(privacy.route, { req: req0('/api/privacy/parties?q=CL-T1'), res, p: ['privacy', 'parties'], method: 'GET', u: { id: 3, role: 'privacy_officer', username: 'po' }, send, readBody, forbid, bad, nf, ip: '10.0.0.1' });
const prow = (J(res).rows || [])[0] || {};
ok(!r2.threw && prow.code === 'CL-T1', 'الخصوصية: البحث بيرجع الطرف', prow.code);
ok(prow.name && !String(prow.name).includes('أحمد') && prow.phone && !String(prow.phone).includes('01000000000'), 'الخصوصية: الاسم والتليفون مقنّعين في القايمة', { name: prow.name, phone: prow.phone });

res = mkRes();
r2 = await call(privacy.route, { req: req0('/api/privacy/reveal', { kind: 'parties', ref: 'CL-T1', field: 'phone', reason: '' }), res, p: ['privacy', 'reveal'], method: 'POST', u: { id: 3, role: 'privacy_officer', username: 'po' }, send, readBody, forbid, bad, nf, ip: '10.0.0.1' });
ok(!!r2.threw && r2.threw.status === 400, 'الخصوصية: كشف من غير سبب مرفوض (٤٠٠)', r2.threw && r2.threw.status);

res = mkRes();
r2 = await call(privacy.route, { req: req0('/api/privacy/reveal', { kind: 'parties', ref: 'CL-T1', field: 'phone', reason: 'متابعة شكوى عميل' }), res, p: ['privacy', 'reveal'], method: 'POST', u: { id: 3, role: 'privacy_officer', username: 'po' }, send, readBody, forbid, bad, nf, ip: '10.0.0.1' });
ok(!r2.threw && J(res).value === '01000000000', 'الخصوصية: الكشف بسبب بيرجع القيمة الأصلية', J(res).value);
const rv = D.db.prepare("SELECT * FROM privacy_reveal WHERE ref='CL-T1' ORDER BY id DESC LIMIT 1").get();
ok(!!rv && rv.field === 'phone' && rv.username === 'po' && /شكوى/.test(String(rv.reason)), 'الخصوصية: الكشف اتسجل باسم صاحبه وسببه', rv && { u: rv.username, f: rv.field });

// ================= ٤) الخزنة — السلوك =================
const secretsui = require('../secretsui');
res = mkRes();
let r3 = await call(secretsui.route, { req: req0('/api/secrets/gate'), res, p: ['secrets', 'gate'], method: 'GET', u: { id: 9, role: 'admin', username: 'adm' }, send, readBody, bad, forbid, nf });
ok(!!r3.threw && r3.threw.status === 403, 'الخزنة: غير المالك بياخد ٤٠٣', r3.threw && r3.threw.status);

res = mkRes();
r3 = await call(secretsui.route, { req: req0('/api/secrets/gate'), res, p: ['secrets', 'gate'], method: 'GET', u: { id: 1, role: 'admin', username: 'owner' }, send, readBody, bad, forbid, nf });
ok(!r3.threw && res.status === 200 && J(res).enrolled === false, 'الخزنة: المالك بيقرا حالة القفل (مش متسجّلة)', J(res));

res = mkRes();
r3 = await call(secretsui.route, { req: req0('/api/secrets'), res, p: ['secrets'], method: 'GET', u: { id: 1, role: 'admin', username: 'owner' }, send, readBody, bad, forbid, nf });
ok(res.status === 401 && J(res).need_gate === true, 'الخزنة: القراءة وهي مقفولة = ٤٠١ need_gate (والواجهة بتعرض شاشة الكود مش بتطرد المستخدم)', { s: res.status, b: J(res) });

ok(/async function dzSecCall/.test(APP) && /fetch\('\/api\/secrets'/.test(APP) && !/api\('secrets/.test(APP), 'الخزنة: الواجهة بتستخدم fetch مباشر (مش api()) عشان ٤٠١ need_gate ما يقفلش جلسة المالك');

console.log('\nUJ-AR-06 · UJ-PRV-9 · UJ-PRV-10: ' + pass + ' ناجح، ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
})();
