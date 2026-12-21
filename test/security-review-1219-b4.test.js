'use strict';
// ============================================================================
// test/security-review-1219-b4.test.js — بند 24 (19 ديسمبر 2026): توقيع البوليصة بأي اسم
//   الثغرة: أي مستخدم تشغيل يقدر يسجّل «توقيع السواق» بأي اسم، وبوابة إقرار التضامن كانت بتقبله،
//   والسجل مكانش بيقول مين اللي ضغط فعلًا.
//   الفيكس: bol_signatures.signed_by (مين سجّل) + driver_code من النقلة نفسها مش من اللقطة.
// التشغيل: node test/security-review-1219-b4.test.js
// ============================================================================
const path = require('node:path');
const os = require('node:os');
const fs = require('node:fs');
const { EventEmitter } = require('node:events');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + String(typeof x === 'object' ? JSON.stringify(x) : x).slice(0, 240) : '')); } else { pass++; console.log('ok ' + l); } };

const DIR = path.join(os.homedir(), '.dz-test-secrev-1219b4');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.COOKIE_SECURE = '0';
process.env.ADMIN_PASSWORD = 'Sr!pass1219b4'; process.env.FEATURE_2FA = '0'; process.env.DIZIEL_BREAKGLASS = '1';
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
    req.headers = Object.assign({ 'content-type': 'application/json', 'x-requested-with': 'app', 'user-agent': 't-b4' }, opt.headers || {});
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
  const bol = require('../bol');
  ins('operations', { code: 'OP-24', status: 'قيد التنفيذ', start_date: '2026-12-01', truck: 'TR-24', driver: 'DRV-9', client: 'CD-24', created_at: now, is_test: 0 });
  const b = bol.issue({ opCode: 'OP-24', snapshot: { route: { from_place: 'القاهرة', to_place: 'الإسكندرية' }, truck: { plate: 'ط أ ب 1234', driver: { name: 'سيد السواق', license_no: 'LIC-9931' } }, money: { client_total: 10000 } } }, 'b4-admin');
  ok(!!(b && b.bol_no), '٢٤أ) بوليصة صادرة للنقلة', b && b.bol_no);
  D.setSetting('bol_driver_joint_sig_gate', 'on');

  ok(bol.jointSigOk('OP-24').ok === false, '٢٤ب) البوابة مفعّلة وبترفض قبل أي توقيع', bol.jointSigOk('OP-24'));

  const uOps = user('b4-ops', 'operations'); const tOps = sess(uOps);
  const uDrv = user('b4-drv', 'driver'); const tDrv = sess(uDrv);

  const r1 = await call('POST', '/api/bol/' + b.bol_no + '/sign', { cookie: 'sid=' + tOps, body: { role: 'driver', signerName: 'اسم ملفق تمامًا', method: 'app' } });
  ok(r1.status === 200, '٢٤ج) موظف تشغيل سجّل «توقيع السواق» بأي اسم → ٢٠٠ (الثغرة الأصلية)', r1.status + ' ' + r1.body.slice(0, 120));

  const sigRow = D.db.prepare("SELECT signer_name,signed_by,driver_code,method FROM bol_signatures WHERE bol_id=? AND role='driver'").get(b.id);
  ok(!!(sigRow && sigRow.signed_by), '٢٤د) السجل بيحفظ مين سجّل التوقيع فعلًا (signed_by) مش بس الاسم المكتوب', sigRow);
  ok(sigRow && String(sigRow.signed_by) === 'b4-ops', '٢٤هـ) signed_by = الحساب اللي ضغط', sigRow && sigRow.signed_by);
  ok(sigRow && String(sigRow.driver_code) === 'DRV-9', '٢٤و) driver_code = كود سواق النقلة (قبل الفيكس كان «[object Object]» والباب كان مقفول دايمًا)', sigRow && sigRow.driver_code);

  const g = bol.jointSigOk('OP-24');
  ok(g.ok === true, '٢٤ز) البوابة بتعدّي بعد التوقيع (كانت بترفض دايمًا بحجة «السواق اتغير»)', g);
  ok(g.ok === true && String(g.by || '') === 'b4-ops', '٢٤ح) البوابة بترجّع مين سجّل التوقيع مع الاسم المطبوع', g);

  const r2 = await call('POST', '/api/bol/' + b.bol_no + '/sign', { cookie: 'sid=' + tOps, body: { role: 'driver', signerName: 'اسم تاني خالص', method: 'app' } });
  const sigRow2 = D.db.prepare("SELECT signer_name,signed_by FROM bol_signatures WHERE bol_id=? AND role='driver'").get(b.id);
  ok(r2.status === 200 && sigRow2 && sigRow2.signer_name === 'اسم تاني خالص', '٢٤ط) توقيع تانٍ بنفس الدور بيستبدل الاسم — مافيش تاريخ للتوقيعات (سجل واحد لكل دور)', sigRow2);

  const r3 = await call('POST', '/api/bol/' + b.bol_no + '/sign', { cookie: 'sid=' + tDrv, body: { role: 'driver', signerName: 'سيد السواق', method: 'app' } });
  ok(r3.status === 403, '٢٤ي) حساب السواق نفسه مش مسموح له يمضي من المسار (٤٠٣) — التوقيع دايمًا بيد حد تاني', r3.status + ' ' + r3.body.slice(0, 100));

  D.db.prepare("UPDATE operations SET driver='DRV-10' WHERE code='OP-24'").run();
  try { D.bump(); } catch (e) {}
  ok(bol.jointSigOk('OP-24').ok === false, '٢٤ك) تغيير سواق النقلة بعد التوقيع بيرجّع البوابة ترفض (التحقق شغال)', bol.jointSigOk('OP-24'));

  console.log('\nPASS ' + pass + '   FAIL ' + fail);
  try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) {}
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('CRASH', e && e.message); process.exit(2); });
