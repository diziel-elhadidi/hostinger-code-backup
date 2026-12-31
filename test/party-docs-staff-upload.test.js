'use strict';
// test/party-docs-staff-upload.test.js — PARTY-DOCS-STAFF (٣١ ديسمبر ٢٠٢٦)
// العيب: مفيش مسار للموظف يرفع أوراق الطرف (السجل التجاري/البطاقة الضريبية)، فبوابة التسعير
// (orderflow.docsInfo) كانت بتقفل كل عرض بـDOCS_NOT_PASSED ومفيش طريق يفتحها.
// الاختبار سلوكي بالكامل على سيرفر حقيقي في نفس العملية:
//   ١) عرض لعميل «شركة» من غير أوراق ⇒ التسعير مقفول DOCS_NOT_PASSED (وده العيب)
//   ٢) الموظف بيرفع السجل التجاري والبطاقة الضريبية من /api/client-docs ⇒ ٢٠٠
//   ٣) بعد الرفع لسه مقفول: «مستنية مراجعة» — الرفع مش اعتماد
//   ٤) الإدارة/التشغيل بيعتمدوا من /api/docscore/approve ⇒ التسعير بيتفتح
//   ٥) الصلاحيات: بوابة (portal) مش بترفع، والمبيعات بترفع بس مش بتعتمد
const fs = require('node:fs'), path = require('node:path'), os = require('node:os'), { EventEmitter } = require('node:events');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 300) : '')); } else { pass++; console.log('✓ ' + l); } };
const DIR = path.join(os.homedir(), '.dz-test-partydocs-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.COOKIE_SECURE = '0';
process.env.ADMIN_PASSWORD = 'Pd!pass1234'; process.env.FEATURE_2FA = '0'; process.env.DIZIEL_BREAKGLASS = '1';
process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
process.env.FORCE_TEST_FILTER = '0';
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

const D = require('../db');
const { server } = require('../server');
const OF = require('../orderflow');

const cols = (t) => new Set(D.db.prepare(`PRAGMA table_info("${t}")`).all().map(r => r.name));
function ins(t, o) { const have = cols(t); const k = Object.keys(o).filter(x => have.has(x)); return D.db.prepare(`INSERT INTO "${t}" (${k.map(x => '"' + x + '"').join(',')}) VALUES (${k.map(() => '?').join(',')})`).run(...k.map(x => o[x])).lastInsertRowid; }
function user(name, role, opts) { const h = D.hashPw('pw-' + name); return ins('users', Object.assign({ username: name, name: name, role, salt: h.salt, hash: h.hash, active: 1, must_change: 0, email: name + '@diziel-staff.com', email_verified: 1 }, opts || {})); }
function sess(uid) { const tok = 'tok-' + uid + '-' + Math.random().toString(36).slice(2); ins('sessions', { token: tok, user_id: uid, expires: Date.now() + 86400000 }); return 'sid=' + tok; }
function call(method, url, opt) {
  opt = opt || {};
  return new Promise((resolve) => {
    const req = new EventEmitter();
    req.method = method; req.url = url;
    req.headers = Object.assign({ 'content-type': 'application/json', 'x-requested-with': 'app', 'user-agent': 'pd-staff' }, opt.headers || {});
    if (opt.cookie) req.headers.cookie = opt.cookie;
    req.socket = { remoteAddress: '9.9.9.9' }; req.destroy = () => { };
    let done = false;
    const finish = (v) => { if (!done) { done = true; resolve(v); } };
    const res = { status: 0, headers: {}, body: '', on() { return this; }, once() { return this; }, removeListener() { return this; }, emit() { return false; }, write(b) { this.body += String(b || ''); return true; }, setHeader(k, v) { this.headers[k] = v; }, getHeader(k) { return this.headers[k]; }, writeHead(s, h) { this.status = s; if (h) Object.assign(this.headers, h); }, end(b) { this.body = String(b || ''); let j = null; try { j = JSON.parse(this.body); } catch (e) { } finish({ status: this.status, json: j, body: this.body }); } };
    server.emit('request', req, res);
    setTimeout(() => { if (opt.body !== undefined) req.emit('data', Buffer.from(JSON.stringify(opt.body))); req.emit('end'); }, 20);
    setTimeout(() => finish({ status: 0, json: null, body: '', timeout: true }), 8000);
  });
}

const ops = user('pd-ops', 'operations');        const ckOps = sess(ops);
const sales = user('pd-sales', 'sales');         const ckSales = sess(sales);
const portal = user('pd-portal', 'portal');      const ckPortal = sess(portal);

// عميل «شركة» + عرض موزّع على مبيعات، من غير أي أوراق
const client = D.insert('parties', { name: 'شركة فحص الأوراق', type: 'عميل مباشر', client_class: 'شركة', status: 'نشط', tax_no: '123-456-789', phone: '01000000123' }, 'test');
const emp = ins('employees', { code: 'EMP-PD', name: 'سيلز فحص', role: 'سيلز' });
const offer = D.insert('offers', { client: client, date: '2026-12-31', status: 'جديد', sales_emp: 'EMP-PD', unit: 'طن', tons: 10, from_place: 'القاهرة', to_place: 'الإسكندرية' }, 'test');
const PDF = 'data:application/pdf;base64,' + Buffer.from('%PDF-1.4\n%DZ-TEST\n').toString('base64');

(async () => {
  // ١) قبل أي ورق: التسعير مقفول
  const before = OF.pricingBlocker(offer);
  ok(!!before && /وثائق العميل/.test(before), '١) قبل الرفع: التسعير مقفول على وثائق العميل', before);

  // ٥أ) بوابة مش بترفع
  const portalTry = await call('POST', '/api/client-docs', { cookie: ckPortal, body: { party: client, kind: 'السجل التجاري', name: 'cr.pdf', data: PDF } });
  ok(portalTry.status === 403, '٢) حساب بوابة مايقدرش يرفع أوراق طرف (٤٠٣)', portalTry.status + ' ' + portalTry.body.slice(0, 120));

  // ٢) الموظف بيرفع السجل التجاري + البطاقة الضريبية
  const up1 = await call('POST', '/api/client-docs', { cookie: ckSales, body: { party: client, kind: 'السجل التجاري', name: 'cr.pdf', data: PDF } });
  ok(up1.status === 200 && up1.json && up1.json.ok, '٣) الموظف رفع «السجل التجاري» (٢٠٠)', up1.status + ' ' + up1.body.slice(0, 200));
  const up2 = await call('POST', '/api/client-docs', { cookie: ckSales, body: { party: client, kind: 'البطاقة الضريبية', name: 'tax.pdf', data: PDF } });
  ok(up2.status === 200 && up2.json && up2.json.ok, '٤) ورفع «البطاقة الضريبية» (٢٠٠)', up2.status + ' ' + up2.body.slice(0, 200));
  const idCR = up1.json && up1.json.doc && up1.json.doc.id, idTAX = up2.json && up2.json.doc && up2.json.doc.id;
  ok(!!idCR && !!idTAX, '٥) الرفع رجّع رقم مرفق لكل ورقة', { idCR, idTAX });

  // ٢ب) عقد الواجهة: الشاشة بتعرف حالة كل ورقة ومين يقدر يعتمد (عشان الزرار يظهر لمين)
  const listSales = await call('GET', '/api/client-docs?party=' + encodeURIComponent(client), { cookie: ckSales });
  const dSales = (listSales.json && listSales.json.docs || []).find((x) => x.id === idCR) || {};
  ok(listSales.status === 200 && dSales.review === '' && dSales.needs_review === true, '٥أ) الشاشة بتقول إن الورقة «مستني اعتماد»', { status: listSales.status, review: dSales.review });
  ok(listSales.json && listSales.json.can_approve === false, '٥ب) والمبيعات بتشوف can_approve=false (الزرار مش هيظهر له)', listSales.json && listSales.json.can_approve);
  const listOps = await call('GET', '/api/client-docs?party=' + encodeURIComponent(client), { cookie: ckOps });
  ok(listOps.json && listOps.json.can_approve === true, '٥ج) والتشغيل بتشوف can_approve=true (الزرار هيظهر)', listOps.json && listOps.json.can_approve);
  ok(Array.isArray(listOps.json && listOps.json.party_kinds) && listOps.json.party_kinds.indexOf('السجل التجاري') >= 0, '٥د) وأنواع أوراق الطرف راجعة للشاشة', listOps.json && listOps.json.party_kinds);

  // ٣) الرفع مش اعتماد: لسه مقفول «مستنية مراجعة»
  const mid = OF.pricingBlocker(offer);
  ok(!!mid && /مستنية مراجعة/.test(mid), '٦) بعد الرفع وقبل الاعتماد: التسعير لسه مقفول «مستنية مراجعة»', mid);

  // ٥ب) المبيعات مش بتعتمد
  const salesApprove = await call('POST', '/api/docscore/approve', { cookie: ckSales, body: { entity: 'parties', code: client, kind: 'السجل التجاري', attachment_id: idCR } });
  ok(salesApprove.status === 403, '٧) المبيعات مايقدرش يعتمد (٤٠٣)', salesApprove.status + ' ' + salesApprove.body.slice(0, 120));

  // ٤) التشغيل بيعتمد الاتنين
  const ap1 = await call('POST', '/api/docscore/approve', { cookie: ckOps, body: { entity: 'parties', code: client, kind: 'السجل التجاري', attachment_id: idCR } });
  ok(ap1.status === 200, '٨) التشغيل اعتمد السجل التجاري (٢٠٠)', ap1.status + ' ' + ap1.body.slice(0, 200));
  const ap2 = await call('POST', '/api/docscore/approve', { cookie: ckOps, body: { entity: 'parties', code: client, kind: 'البطاقة الضريبية', attachment_id: idTAX } });
  ok(ap2.status === 200, '٩) واعتمد البطاقة الضريبية (٢٠٠)', ap2.status + ' ' + ap2.body.slice(0, 200));

  // ٤ب) التسعير اتفتح
  const after = OF.pricingBlocker(offer);
  ok(after === null, '١٠) بعد الاعتماد: التسعير مفتوح (مفيش مانع وثائق)', after);

  // ٤ج) بعد الاعتماد الشاشة بتقول «معتمد» ومفيش زرار اعتماد تاني
  const listAfter = await call('GET', '/api/client-docs?party=' + encodeURIComponent(client), { cookie: ckOps });
  const dAfter = (listAfter.json && listAfter.json.docs || []).find((x) => x.id === idCR) || {};
  ok(dAfter.review === 'معتمد' && dAfter.needs_review === false, '١٠أ) الشاشة بعد الاعتماد: الورقة «معتمد» ومش محتاجة اعتماد تاني', { review: dAfter.review, needs: dAfter.needs_review });

  // ٦) الأثر: الرفع والاعتماد مسجلين
  const upAud = D.db.prepare("SELECT count(*) n FROM audit WHERE action='client_doc_upload' AND code IN (?,?)").get(String(idCR), String(idTAX)).n;
  ok(Number(upAud) === 2, '١١) الرفع مسجل في التدقيق لكل ورقة', upAud);
  const apAud = D.db.prepare("SELECT count(*) n FROM docscore_approvals WHERE ref_code=? AND state='معتمد'").get(client).n;
  ok(Number(apAud) >= 2, '١٢) الاعتماد مسجل في docscore_approvals', apAud);

  console.log('\nالنتيجة: ' + pass + ' ✓ / ' + fail + ' ✗');
  if (fail) { console.log('FAIL ' + fail); process.exit(1); }
  process.exit(0);
})();
