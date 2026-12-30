'use strict';
// ============================================================================
// test/security-review-1219-b3.test.js — قرارين محمد الماليين (19 ديسمبر 2026):
//   بند 6: دفعة الفاتورة تتعمل قيد تحصيل في دفتر اليومية وتظهر في كشف الحساب (مش صف في جدول لوحده).
//   بند 22: الفاتورة هي المرجع في الضريبة — الدفتر ياخد أرقام الفاتورة، مش يحسبها لوحده.
// التشغيل: node test/security-review-1219-b3.test.js
// ============================================================================
const path = require('node:path');
const os = require('node:os');
const fs = require('node:fs');
const { EventEmitter } = require('node:events');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + String(typeof x === 'object' ? JSON.stringify(x) : x).slice(0, 240) : '')); } else { pass++; console.log('ok ' + l); } };

const DIR = path.join(os.homedir(), '.dz-test-secrev-1219b3');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.COOKIE_SECURE = '0';
process.env.ADMIN_PASSWORD = 'Sr!pass1219b3'; process.env.FEATURE_2FA = '0'; process.env.DIZIEL_BREAKGLASS = '1';
process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => {}, assertNotProdWrite: () => {}, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) {}
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => {}, note: () => {}, warn: () => {} } }; } catch (e) {}

const D = require('../db');
const { server } = require('../server');
D.setSetting('task_ref_guard', 'off');

const cols = (t) => new Set(D.db.prepare(`PRAGMA table_info("${t}")`).all().map(r => r.name));
function ins(t, o) { const have = cols(t); const k = Object.keys(o).filter(x => have.has(x)); return D.db.prepare(`INSERT INTO "${t}" (${k.map(x => '"' + x + '"').join(',')}) VALUES (${k.map(() => '?').join(',')})`).run(...k.map(x => o[x])).lastInsertRowid; }
function user(name, role, opts) { const h = D.hashPw('pw-' + name); return ins('users', Object.assign({ username: name, name, role, salt: h.salt, hash: h.hash, active: 1, must_change: 0, email: name + '@diziel-staff.com', email_verified: 1, phone_verified: 1 }, opts || {})); }
function sess(uid) { const tok = 'tok-' + uid + '-' + Math.random().toString(36).slice(2); ins('sessions', { token: tok, user_id: uid, expires: Date.now() + 86400000 }); return tok; }
function call(method, url, opt) {
  opt = opt || {};
  return new Promise((resolve) => {
    const req = new EventEmitter();
    req.method = method; req.url = url;
    req.headers = Object.assign({ 'content-type': 'application/json', 'x-requested-with': 'app', 'user-agent': 't-b3' }, opt.headers || {});
    if (opt.cookie) req.headers.cookie = opt.cookie;
    req.socket = { remoteAddress: opt.ip || '9.9.9.9' };
    req.destroy = () => {};
    let done = false;
    const finish = (v) => { if (!done) { done = true; resolve(v); } };
    const res = { status: 0, headers: {}, body: '', setHeader(k, v) { this.headers[k] = v; }, getHeader(k) { return this.headers[k]; }, writeHead(s, h) { this.status = s; if (h) Object.assign(this.headers, h); }, end(b) { this.body = String(b || ''); let j = null; try { j = JSON.parse(this.body); } catch (e) {} finish({ status: this.status, headers: this.headers, json: j, body: this.body }); } };
    server.emit('request', req, res);
    setTimeout(() => { if (opt.body !== undefined) req.emit('data', Buffer.from(JSON.stringify(opt.body))); req.emit('end'); }, 20);
    setTimeout(() => finish({ status: 0, headers: {}, json: null, body: '', timeout: true }), 15000);
  });
}

(async () => {
  const now = new Date().toISOString();
  try { D.setSetting('vat_rate', 0.14); } catch (e) {}
  try { D.setSetting('admin_fee_pct', 0.05); } catch (e) {}
  try { D.setSetting('vat_base_by_service', { trip_lump: 'total' }); } catch (e) {}
  ins('parties', { code: 'CD-001', type: 'عميل مباشر', client_class: 'شركة', name: 'العميل', status: 'نشط', created_at: now });   // 2677: التصنيف إجباري قبل أي عملية فلوس
  ins('offers', { code: 'OF-1', date: '2026-12-01', client: 'CD-001', from_place: 'القاهرة', to_place: 'الإسكندرية', status: 'جديد', price: 10000, tons: 30, pay_terms: 'on_delivery', created_at: now });
  // approval معتمد: من ٢٢ ديسمبر إصدار الفاتورة بيرفض سعر غير معتمد (INVOICE_PRICE_NOT_APPROVED)
  // — الفاتورة الصادرة حدث محاسبي وبتتقيد في الدفتر، فسعر غير معتمد كان هيبقى مستحق بدون موافقة.
  ins('operations', { code: 'OP-1', offer: 'OF-1', status: 'تم التسليم', start_date: '2026-12-01', truck: 'TR-001', cargo: 'حديد', tons: 30, c_rate: 10000, calc: 'بالنقلة (مبلغ مقطوع)', delivery_date: '2026-12-05', created_at: now, is_test: 0, approval: 'معتمد' });
  const uAdm = user('b3-admin', 'admin'); const tAdm = sess(uAdm);
  const uAcc = user('b3-acc', 'accountant'); const tAcc = sess(uAcc);

  // ===== ٢٢) الفاتورة مرجع الضريبة =====
  let inv = null;
  try { inv = require('../invoices').createFromOp({ opCode: 'OP-1', dueDays: null, user: 'b3-admin', notes: 'probe' }); } catch (e) { console.log('createFromOp:', e.message); }
  D.db.prepare("UPDATE invoices SET is_test=0 WHERE op_code='OP-1'").run();   // فاتورة شغل حقيقي (الافتراضي في بيئة التيست = بيانات تجريبية)
  const invRow = D.db.prepare("SELECT invoice_no, subtotal, vat_amount, total, is_test FROM invoices WHERE op_code='OP-1'").get();
  ok(!!invRow, '٢٢أ) الفاتورة اتولدت', invRow);
  const jr = require('../journal').build({});
  const all = Array.isArray(jr) ? jr : (jr && jr.entries) || [];
  const cinv = (all || []).filter(e => e.kind === 'فاتورة عميل' && (e.operation === 'OP-1' || e.ref === 'OP-1'));
  ok(cinv.length >= 1, '٢٢ب) فيه قيد فاتورة عميل للنقلة في الدفتر', cinv.length);
  if (invRow && cinv.length) {
    const debit = cinv.reduce((a, e) => a + (e.lines || []).reduce((x, l) => x + (+l.debit || 0), 0), 0);
    ok(Math.abs(debit - Number(invRow.total)) < 0.01, '٢٢ج) مدين الدفتر = إجمالي الفاتورة (كان ١٠٠٠٠ والفاتورة ١١٩٧٠)', { journal: debit, invoice: invRow.total });
    const vatLine = cinv.flatMap(e => e.lines || []).filter(l => /ضريبة القيمة المضافة/.test(String(l.group || ''))).reduce((a, l) => a + (+l.credit || 0), 0);
    ok(Math.abs(vatLine - Number(invRow.vat_amount)) < 0.01, '٢٢د) ضريبة الدفتر = ضريبة الفاتورة', { journal: vatLine, invoice: invRow.vat_amount });
  }

  // ===== ٦) دفعة الفاتورة = قيد تحصيل =====
  const ledBefore = D.db.prepare("SELECT count(*) c FROM ledger WHERE type='تحصيل من عميل'").get().c;
  const pay = await call('POST', '/api/invoices/' + encodeURIComponent(invRow.invoice_no) + '/payments', { cookie: 'sid=' + tAcc, body: { amount: 5000, method: 'تحويل بنكي', reference: 'TRX-6' } });
  ok(pay.status === 200, '٦أ) تسجيل دفعة ٥٠٠٠ على الفاتورة → ٢٠٠', pay.status + ' ' + pay.body.slice(0, 140));
  const ledAfter = D.db.prepare("SELECT count(*) c FROM ledger WHERE type='تحصيل من عميل'").get().c;
  ok(ledAfter === ledBefore + 1, '٦ب) الدفعة عملت قيد تحصيل في الـledger (كان صفر قيود)', { before: ledBefore, after: ledAfter });
  const lg = D.db.prepare("SELECT code, type, party, net, currency, operation, is_test, date, review FROM ledger WHERE type='تحصيل من عميل' ORDER BY id DESC LIMIT 1").get();
  console.log('   LEDGER ROW', JSON.stringify(lg));
  ok(lg && Math.abs(Number(lg.net) - 5000) < 0.01 && lg.party === 'CD-001', '٦ج) القيد صح: ٥٠٠٠ على العميل CD-001', lg);
  try { D.bump(); } catch (e) {}
  const jr2 = require('../journal').build({});
  const all2 = Array.isArray(jr2) ? jr2 : (jr2 && jr2.entries) || [];
  const recv = (all2 || []).filter(e => e.kind === 'تحصيل من عميل');
  let stmtHit = false;
  try { const st = require('../compute').statement('CD-001'); const moves = (st && (st.moves || st.rows || [])) || []; stmtHit = moves.some(m => String(m.type || '') === 'تحصيل من عميل' && Math.abs(Number(m.payment || m.net || 0) - 5000) < 0.01); } catch (e) {}
  ok(recv.length >= 1 || stmtHit, '٦د) الدفعة ظاهرة في دفتر اليومية أو كشف الحساب كتحصيل ٥٠٠٠', { journal_recv: recv.length, statement: stmtHit, kinds: [...new Set((all2 || []).map(e => e.kind))] });

  console.log('\nPASS ' + pass + '   FAIL ' + fail);
  try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) {}
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('CRASH', e && e.message); process.exit(2); });
