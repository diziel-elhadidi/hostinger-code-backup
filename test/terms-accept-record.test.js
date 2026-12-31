'use strict';
// ============================================================================
// TERMS-ACCEPT-RECORD · TERMS-ACCEPT-RECORD-V1 — تسجيل قبول الشروط
//   node test/terms-accept-record.test.js
//
// البند: الموافقة على الشروط لازم تتسجل (نسخة + وقت + مصدر + IP) في مكان
// بيتقرا، وterms_need يتقفل. التيست بينادي onboard.route الحقيقي على
// POST /api/terms/accept ويتأكد من الصف في terms_accept ومن الرد والتدقيق.
// ============================================================================
const path = require('node:path');
const os = require('node:os');
const fs = require('node:fs');

let pass = 0, fail = 0;
const t = (label, fn) => { try { fn(); console.log('✓ ' + label); pass++; } catch (e) { console.log('✗ ' + label + ' — ' + e.message); fail++; } };
const ok = (c, m) => { if (!c) throw new Error(m || 'شرط مش متحقق'); };

const DIR = path.join(os.homedir(), '.dz-test-terms');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

const D = require('../db');
const OB = require('../onboard');

const h = D.hashPw('Pass!2026xxxxxx');
const UID = Number(D.db.prepare("INSERT INTO users(username,salt,hash,role,active,created_at,terms_need) VALUES(?,?,?,?,1,?,1)")
  .run('terms-user', h.salt, h.hash, 'client', new Date().toISOString()).lastInsertRowid);
const U = { id: UID, username: 'terms-user', role: 'client' };

const mkCtx = (body, ip) => {
  const sent = [];
  return { sent, ctx: { req: { method: 'POST', url: '/api/terms/accept', headers: {}, socket: { remoteAddress: ip } }, res: {}, p: ['terms', 'accept'], method: 'POST',
    u: U, url: new URL('http://x/api/terms/accept'), ip, send: (res, code, b) => sent.push({ code, b }), readBody: async () => body,
    bad: (m) => Object.assign(new Error(m), { status: 400 }), forbid: (m) => Object.assign(new Error(m), { status: 403 }), nf: (m) => Object.assign(new Error(m), { status: 404 }) } };
};

(async () => {
  // رفض من غير موافقة صريحة
  let r = mkCtx({ accept: false });
  let threw = null;
  try { await OB.route(r.ctx); } catch (e) { threw = e; }
  if (threw && threw.status === 400) { console.log('✓ من غير accept:true بيرفض ٤٠٠'); pass++; }
  else { console.log('✗ من غير accept:true بيرفض ٤٠٠'); fail++; }

  const before = D.db.prepare('SELECT count(*) c FROM terms_accept').get().c;

  r = mkCtx({ accept: true, source: 'web' }, '10.0.0.5');
  let handled = false;
  try { handled = (await OB.route(r.ctx)) === true; } catch (e) { handled = false; }
  const last = r.sent[r.sent.length - 1];

  if (handled && last && last.code === 200 && last.b && last.b.ok === true) { console.log('✓ الموافقة بترد ٢٠٠ ok'); pass++; }
  else { console.log('✗ الموافقة بترد ٢٠٠ ok — ' + JSON.stringify(last).slice(0, 120)); fail++; }

  if (last && last.b && last.b.version === OB.TERMS_VERSION) { console.log('✓ الرد فيه رقم النسخة الحالي'); pass++; }
  else { console.log('✗ الرد فيه رقم النسخة الحالي — ' + JSON.stringify(last && last.b).slice(0, 100)); fail++; }

  const rows = D.db.prepare('SELECT * FROM terms_accept WHERE user_id=?').all(UID);
  if (rows.length === before + 1 && rows.length >= 1) { console.log('✓ الموافقة اتسجلت في terms_accept'); pass++; }
  else { console.log('✗ الموافقة اتسجلت في terms_accept — عدد الصفوف ' + rows.length); fail++; }

  const row = rows[rows.length - 1] || {};
  if (row.version === OB.TERMS_VERSION && row.accepted_at && row.source === 'web') { console.log('✓ الصف فيه النسخة والوقت والمصدر'); pass++; }
  else { console.log('✗ الصف فيه النسخة والوقت والمصدر — ' + JSON.stringify(row).slice(0, 140)); fail++; }

  if (row.ip === '10.0.0.5') { console.log('✓ الصف فيه IP الموافق'); pass++; }
  else { console.log('✗ الصف فيه IP الموافق — ' + row.ip); fail++; }

  const u2 = D.db.prepare('SELECT terms_need FROM users WHERE id=?').get(UID);
  if (Number(u2.terms_need) === 0) { console.log('✓ terms_need اتقفل بعد الموافقة'); pass++; }
  else { console.log('✗ terms_need اتقفل بعد الموافقة — ' + u2.terms_need); fail++; }

  const aud = D.db.prepare("SELECT count(*) c FROM audit WHERE action='terms_accept' AND code=?").get('terms-user').c;
  if (aud >= 1) { console.log('✓ الموافقة متسجلة في التدقيق'); pass++; }
  else { console.log('✗ الموافقة متسجلة في التدقيق'); fail++; }

  console.log('\nCOUNTER ok=' + pass + ' bad=' + fail);
  console.log(fail ? fail + ' فشل · ' + pass + ' نجح' : 'كله تمام — ' + pass + ' نجح');
  process.exit(fail ? 1 : 0);
})();
