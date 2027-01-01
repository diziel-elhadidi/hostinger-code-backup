'use strict';
// ============================================================================
// test/security-review-1219.test.js — مراجعة أمنية (كلود) على الفرع colloquial-v3، كوميت 4bf022c.
// الستة اللي بيمنعوا الإطلاق واتأكدوا بطلب حقيقي على السيرفر:
//   ١) GET /api/parties/<code>/places كان بيرجع عناوين العميل من غير أي جلسة (٤٠١/٢٠٠).
//   ١٩) GET /api/owner-accounts كان بلا فحص دور — أي موظف يقرا حسابات بنك الملاك، والتنفيذي يضيف حساب صرف معتمد.
//   ١١) /api/links/request + /api/links/decide (owner_truck) — أي حساب يعمل نفسه مالك عربية ويوافق لنفسه.
//   ١٢) /api/links/end — أي حساب ينهي ربط أي عربية بالـid بس.
//   ١٣) /api/links/net — أي حساب يقرا حركة حساب أي طرفين.
//   ٢١) /api/dash-drill — كان بلا فحص دور: أسعار العروض وأرصدة العملاء لأي حساب داخل.
// القاعدة في كل واحدة: الطلب كان بيرجع بيانات (٢٠٠) وبقى ٤٠١/٤٠٣.
// التشغيل: node test/security-review-1219.test.js
// ============================================================================
const path = require('node:path');
const os = require('node:os');
const fs = require('node:fs');
const { EventEmitter } = require('node:events');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + String(typeof x === 'object' ? JSON.stringify(x) : x).slice(0, 220) : '')); } else { pass++; console.log('ok ' + l); } };

const DIR = path.join(os.homedir(), '.dz-test-secrev-1219');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.COOKIE_SECURE = '0';
process.env.ADMIN_PASSWORD = 'Sr!pass1219'; process.env.FEATURE_2FA = '0'; process.env.DIZIEL_BREAKGLASS = '1';
process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => {}, assertNotProdWrite: () => {}, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) {}
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => {}, note: () => {}, warn: () => {} } }; } catch (e) {}

const D = require('../db');
const { server } = require('../server');
D.setSetting('task_ref_guard', 'off');

const cols = (t) => new Set(D.db.prepare(`PRAGMA table_info("${t}")`).all().map(r => r.name));
function ins(t, o) { const have = cols(t); const k = Object.keys(o).filter(x => have.has(x)); return D.db.prepare(`INSERT INTO "${t}" (${k.map(x => '"' + x + '"').join(',')}) VALUES (${k.map(() => '?').join(',')})`).run(...k.map(x => o[x])).lastInsertRowid; }
function user(name, role, opts) { const h = D.hashPw('pw-' + name); return ins('users', Object.assign({ username: name, name, role, salt: h.salt, hash: h.hash, active: 1, must_change: 0, email: name + '@diziel-staff.com', email_verified: 1 }, opts || {})); }
function sess(uid) { const tok = 'tok-' + uid + '-' + Math.random().toString(36).slice(2); ins('sessions', { token: tok, user_id: uid, expires: Date.now() + 86400000 }); return tok; }
function party(code, type, name) { ins('parties', { code, type, name, status: 'نشط', created_at: new Date().toISOString() }); return code; }

function call(method, url, opt) {
  opt = opt || {};
  return new Promise((resolve) => {
    const req = new EventEmitter();
    req.method = method; req.url = url;
    req.headers = Object.assign({ 'content-type': 'application/json', 'x-requested-with': 'app', 'user-agent': 't-secrev' }, opt.headers || {});
    if (opt.cookie) req.headers.cookie = opt.cookie;
    req.socket = { remoteAddress: opt.ip || '9.9.9.9' };
    req.destroy = () => {};
    let done = false;
    const finish = (v) => { if (!done) { done = true; resolve(v); } };
    const res = { status: 0, headers: {}, body: '', setHeader(k, v) { this.headers[k] = v; }, getHeader(k) { return this.headers[k]; }, writeHead(s, h) { this.status = s; if (h) Object.assign(this.headers, h); }, end(b) { this.body = String(b || ''); let j = null; try { j = JSON.parse(this.body); } catch (e) {} finish({ status: this.status, headers: this.headers, json: j, body: this.body }); } };
    server.emit('request', req, res);
    setTimeout(() => { if (opt.body !== undefined) req.emit('data', Buffer.from(JSON.stringify(opt.body))); req.emit('end'); }, 20);
    setTimeout(() => finish({ status: 0, headers: {}, json: null, body: '', timeout: true }), 8000);
  });
}

(async () => {
  // بيانات: عميل + مالك + مورد + عربية + ربط وكيل + قيد على المالك
  party('CD-001', 'عميل مباشر', 'شركة العميل الأول');
  party('OW-001', 'مالك فرد', 'مالك العربية');
  party('OW-002', 'مالك فرد', 'مالك تاني');
  party('SP-001', 'مورد', 'المورد الأول');
  ins('trucks', { code: 'TR-001', head_plate: 'ط أ ب 123', type: 'تريلا فرش (سطحة)', body_type: 'مسطحة', owner1: 'OW-001', supplier: 'SP-001', status: 'متاحة', created_at: new Date().toISOString(), is_test: 0 });
  ins('client_places', { party_code: 'CD-001', label: 'المخزن', name: 'مخزن العميل', addr: '١٢ شارع الجيش', city: 'القاهرة', lat: 30.1, lng: 31.2, is_default: 1, created_at: new Date().toISOString(), last_used: new Date().toISOString() });
  ins('ledger', { code: 'TX-00001', date: '2026-12-10', type: 'تحصيل من عميل', party: 'OW-001', net: 1000, currency: 'جنيه', notes: 'probe', review: 'معتمد', created_by: 'admin', created_at: new Date().toISOString() });

  const uOps = user('sr-ops', 'operations'); const tOps = sess(uOps);
  const uAcc = user('sr-acc', 'accountant'); const tAcc = sess(uAcc);
  const uExec = user('sr-exec', 'executive'); const tExec = sess(uExec);
  const uAdmin = user('sr-admin', 'admin'); const tAdmin = sess(uAdmin);
  const uSales = user('sr-sales', 'sales'); const tSales = sess(uSales);
  const uCl = user('sr-cl', 'portal', { party: 'CD-001' }); const tCl = sess(uCl);
  const uOwner = user('sr-owner', 'portal', { party: 'OW-001' }); const tOwner = sess(uOwner);

  // ===== ١) عناوين العميل =====
  let r = await call('GET', '/api/parties/CD-001/places');
  ok(r.status === 401, '١أ) طلب مجهول لعناوين العميل → ٤٠١ (كان ٢٠٠ بالعنوان والإحداثيات)', r.status);
  ok(!/شارع الجيش|30\.1/.test(r.body), '١ب) مفيش أي عنوان أو إحداثي في رد الطلب المجهول', r.body.slice(0, 120));
  r = await call('GET', '/api/parties/CD-001/places', { cookie: 'sid=' + tOps });
  ok(r.status === 200 && /شارع الجيش/.test(r.body), '١ج) الموظف المسجّل لسه بيقرا العناوين (الشاشة شغالة)', r.status);
  r = await call('GET', '/api/parties/OW-002/places', { cookie: 'sid=' + tCl });
  ok(r.status === 403, '١د) حساب عميل يقرا عناوين عميل تاني → ٤٠٣', r.status);
  r = await call('GET', '/api/parties/CD-001/places', { cookie: 'sid=' + tCl });
  ok(r.status === 200, '١هـ) حساب العميل بيقرا عناوينه هو → ٢٠٠', r.status);

  // ===== ١٩) حسابات بنك الملاك =====
  r = await call('GET', '/api/owner-accounts?owner_code=OW-001', { cookie: 'sid=' + tOps });
  ok(r.status === 403, '١٩أ) العمليات تقرا حسابات بنك الملاك → ٤٠٣', r.status);
  r = await call('GET', '/api/owner-accounts?owner_code=OW-001', { cookie: 'sid=' + tAcc });
  ok(r.status === 200, '١٩ب) المحاسب لسه بيقرا (شغله) → ٢٠٠', r.status);
  r = await call('POST', '/api/owner-accounts', { cookie: 'sid=' + tExec, body: { owner_code: 'OW-001', bank: 'بنك مصر', account_no: '2200123456789' } });
  ok(r.status === 403, '١٩ج) التنفيذي يضيف حساب صرف معتمد → ٤٠٣ (قرار Main: المالك أو admin بس)', r.status);
  r = await call('POST', '/api/owner-accounts', { cookie: 'sid=' + tAdmin, body: { owner_code: 'OW-001', bank: 'بنك مصر', account_no: '2200123456789' } });
  ok(r.status === 200, '١٩د) admin لسه بيضيف حساب صرف → ٢٠٠', r.status);

  // ===== ١١) انتحال ملكية عربية =====
  r = await call('POST', '/api/links/request', { cookie: 'sid=' + tSales, body: { kind: 'owner_truck', truck: 'TR-001', to_party: 'OW-002' } });
  ok(r.status === 403, '١١أ) موظف مبيعات يطلب ملكية عربية مش بتاعته → ٤٠٣', r.status);
  r = await call('POST', '/api/links/request', { cookie: 'sid=' + tCl, body: { kind: 'owner_truck', truck: 'TR-001', to_party: 'CD-001' } });
  ok(r.status === 403, '١١ب) حساب عميل يعمل نفسه مالك العربية → ٤٠٣', r.status);
  // طلب شرعي من الإدارة، والقرار من حساب تالت ممنوع
  r = await call('POST', '/api/links/request', { cookie: 'sid=' + tAdmin, body: { kind: 'owner_truck', truck: 'TR-001', to_party: 'OW-002' } });
  ok(r.status === 200, '١١ج) الإدارة تعمل طلب ربط مالك → ٢٠٠', r.status + ' ' + r.body.slice(0, 100));
  const reqId = r.json && r.json.id;
  if (reqId) {
    r = await call('POST', '/api/links/decide', { cookie: 'sid=' + tCl, body: { id: reqId, ok: true } });
    ok(r.status === 403, '١١د) حساب عميل يوافق على طلب ملكية عربية مش بتاعته → ٤٠٣', r.status);
    r = await call('POST', '/api/links/decide', { cookie: 'sid=' + tAdmin, body: { id: reqId, ok: true } });
    ok(r.status === 200, '١١هـ) الإدارة توافق → ٢٠٠', r.status);
  } else { ok(false, '١١ج) الطلب اتعمل', r.body.slice(0, 200)); }

  // ===== ١٢) إنهاء ربط =====
  const linkRow = D.db.prepare("SELECT id FROM truck_owner_links WHERE truck='TR-001' AND status='نشط' ORDER BY id DESC LIMIT 1").get();
  ok(!!linkRow, '١٢أ) فيه ربط ملكية نشط على TR-001', JSON.stringify(linkRow));
  if (linkRow) {
    r = await call('POST', '/api/links/end', { cookie: 'sid=' + tCl, body: { link_table: 'truck_owner_links', id: linkRow.id, reason: 'probe' } });
    ok(r.status === 403, '١٢ب) حساب عميل ينهي ربط ملكية عربية مش بتاعته → ٤٠٣', r.status);
    const st = D.db.prepare('SELECT status FROM truck_owner_links WHERE id=?').get(linkRow.id);
    ok(st && st.status === 'نشط', '١٢ج) الربط فضل نشط بعد المحاولة المرفوضة', JSON.stringify(st));
    r = await call('POST', '/api/links/end', { cookie: 'sid=' + tOwner, body: { link_table: 'truck_owner_links', id: linkRow.id, reason: 'probe' } });
    ok(r.status === 200, '١٢د) مالك العربية نفسه لسه بينهي ربطه → ٢٠٠', r.status);
  }

  // ===== ١٣) حركة حساب طرف =====
  r = await call('GET', '/api/links/net?owner=OW-001&agent=SP-001', { cookie: 'sid=' + tCl });
  ok(r.status === 403, '١٣أ) حساب عميل يقرا حركة حساب طرفين → ٤٠٣', r.status);
  ok(!/TX-00001|1000/.test(r.body), '١٣ب) مفيش أي قيد في الرد المرفوض', r.body.slice(0, 120));
  r = await call('GET', '/api/links/net?owner=OW-001&agent=SP-001', { cookie: 'sid=' + tOps });
  ok(r.status === 403, '١٣ج) العمليات تقرا حركة حساب طرفين → ٤٠٣', r.status);
  r = await call('GET', '/api/links/net?owner=OW-001&agent=SP-001', { cookie: 'sid=' + tOwner });
  ok(r.status === 200 && /TX-00001/.test(r.body), '١٣د) الطرف نفسه (المالك) لسه بيقرا حركته → ٢٠٠', r.status);
  r = await call('GET', '/api/links/net?owner=OW-001&agent=SP-001', { cookie: 'sid=' + tAcc });
  ok(r.status === 200, '١٣هـ) المحاسب لسه بيقرا (شغله) → ٢٠٠', r.status);

  // ===== ٢١) dash-drill =====
  r = await call('GET', '/api/dash-drill?k=offers', { cookie: 'sid=' + tCl });
  ok(r.status === 403, '٢١أ) حساب عميل على تفصيل العروض → ٤٠٣', r.status);
  r = await call('GET', '/api/dash-drill?k=offers', { cookie: 'sid=' + tOps });
  ok(r.status === 200, '٢١ب) العمليات لسه بتفتح تفصيل العروض (شغلها) → ٢٠٠', r.status);
  r = await call('GET', '/api/dash-drill?k=receivable', { cookie: 'sid=' + tOps });
  ok(r.status === 403, '٢١ج) العمليات تقرا أرصدة العملاء → ٤٠٣', r.status);
  r = await call('GET', '/api/dash-drill?k=receivable', { cookie: 'sid=' + tAcc });
  ok(r.status === 200, '٢١د) المحاسب لسه بيقرا الأرصدة → ٢٠٠', r.status);

  console.log('\nPASS ' + pass + '   FAIL ' + fail);
  try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) {}
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('CRASH', e); process.exit(2); });
