'use strict';
// ============================================================================
// WB-07 — المكالمة جوه محادثة الرحلة (مفيش مكالمات تليفون)
//   node test/wb-07-trip-call.test.js
//
// البند: التواصل جوه النظام — شات الرحلة فيه مكالمة صوتية جواها، ومفيش أي مسار
// بيبني رابط تليفون. التيست بينادي chat.route الحقيقي: بدء رنة · رنة واحدة بس
// في نفس الوقت · قبول · إشارات WebRTC · قراءة الطرف التاني · إغلاق · ومنع غير الأطراف.
// ============================================================================
const path = require('node:path');
const os = require('node:os');
const fs = require('node:fs');

let pass = 0, fail = 0;
const ok = (c, m) => { if (!c) throw new Error(m || 'شرط مش متحقق'); };

const DIR = path.join(os.homedir(), '.dz-test-wb07');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

const D = require('../db');
const CH = require('../chat');

const mkUser = (username, role, party) => {
  const h = D.hashPw('Pass!2026xxxxxx');
  return Number(D.db.prepare('INSERT INTO users(username,salt,hash,role,active,created_at,party) VALUES(?,?,?,?,1,?,?)')
    .run(username, h.salt, h.hash, role, new Date().toISOString(), party || null).lastInsertRowid);
};
const PARTY = D.insert('parties', { name: 'عميل المكالمة', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', phone: '01000000901', is_test: 0 }, 'test');
const DRV = D.insert('drivers', { name: 'سواق المكالمة', phone: '01000000902', status: 'نشط', approval: 'معتمد', is_test: 0 }, 'test');
const CLIENT_ID = mkUser('call-client', 'portal', PARTY);
const DRV_ID = mkUser('call-driver', 'driver', DRV);
D.db.prepare('UPDATE drivers SET user_id=? WHERE code=?').run(DRV_ID, DRV);
const TR = D.insert('trucks', { head_plate: 'س م ك 9001', type: 'تريلا', tons: 30, status: 'متاحة', approval: 'معتمد', is_test: 0 }, 'test');
const OFF = D.insert('offers', { client: PARTY, from_place: 'القاهرة', to_place: 'جدة', cargo: 'بضاعة', tons: 20, price: 40000, status: 'تم اتفاق', approval: 'معتمد', date: '2026-12-20', is_test: 0 }, 'test');
const OP = D.insert('operations', { truck: TR, driver: DRV, offer: OFF, start_date: '2026-12-20', status: 'جاري التنفيذ', approval: 'معتمد', is_test: 0 }, 'test');

const CLIENT = { id: CLIENT_ID, username: 'call-client', role: 'portal', party: PARTY };
const DRIVER = { id: DRV_ID, username: 'call-driver', role: 'driver', party: DRV };
const OUTSIDER = { id: 99999, username: 'outsider', role: 'driver', party: 'NO-SUCH' };

const call = async (u, p, method, body) => {
  const sent = [];
  const ctx = { req: { method, url: '/api/chat/' + p.join('/'), headers: {}, socket: {} }, res: {}, p: ['chat', OP, ...p], method,
    u, url: new URL('http://x/api/chat/' + p.join('/') + (method === 'GET' ? '?since=0' : '')), send: (res, code, b) => sent.push({ code, b }),
    readBody: async () => body || {}, bad: (m) => Object.assign(new Error(m), { status: 400 }), forbid: (m) => Object.assign(new Error(m), { status: 403 }),
    nf: (m) => Object.assign(new Error(m), { status: 404 }) };
  let out, err = null;
  try { out = await CH.route(ctx); } catch (e) { err = e; }
  return { out, err, last: sent[sent.length - 1], sent };
};

const step = (label, cond, detail) => {
  if (cond) { console.log('✓ ' + label); pass++; }
  else { console.log('✗ ' + label + (detail !== undefined ? ' — ' + String(detail).slice(0, 140) : '')); fail++; }
};

(async () => {
  let r = await call(CLIENT, ['call'], 'POST', { to: DRV_ID });
  const cid = r.last && r.last.b && r.last.b.id;
  step('العميل بيبدأ رنة على السواق من محادثة الرحلة', r.last && r.last.code === 200 && r.last.b.state === 'ringing' && !!cid, JSON.stringify(r.last || (r.err && r.err.message)));

  r = await call(CLIENT, ['call'], 'POST', { to: DRV_ID });
  step('رنة تانية في نفس الوقت مرفوضة ٤٠٠', r.err && r.err.status === 400, r.err && r.err.message);

  r = await call(CLIENT, ['call', cid], 'POST', { action: 'accept' });
  step('القبول من اللي بيترن عليه بس (اللي بدأ مايقبلش)', r.err && r.err.status === 403, r.err && r.err.message);

  r = await call(DRIVER, ['call', cid], 'POST', { action: 'accept' });
  step('السواق بيرد والقبول بيتسجل', r.last && r.last.code === 200 && r.last.b.state === 'accepted', JSON.stringify(r.last || (r.err && r.err.message)));

  r = await call(CLIENT, ['call', cid, 'signal'], 'POST', { kind: 'offer', payload: { sdp: 'x' } });
  step('إشارة offer من طرف في المكالمة بتتقبل', r.last && r.last.code === 200, JSON.stringify(r.last || (r.err && r.err.message)));

  r = await call(DRIVER, ['call', cid], 'GET');
  const sigs = (r.last && r.last.b && r.last.b.signals) || [];
  step('الطرف التاني بيقرا الإشارة بالـpolling', r.last && r.last.code === 200 && sigs.length >= 1, JSON.stringify(r.last && r.last.b));

  r = await call(OUTSIDER, ['call', cid], 'GET');
  step('غير أطراف المكالمة ممنوع ٤٠٣', r.err && r.err.status === 403, r.err && r.err.message);

  r = await call(OUTSIDER, ['call', cid, 'signal'], 'POST', { kind: 'offer', payload: {} });
  step('غير الأطراف مايقدرش يبعت إشارة', r.err && r.err.status === 403, r.err && r.err.message);

  r = await call(CLIENT, ['call', cid], 'POST', { action: 'end' });
  step('المكالمة بتتقفل', r.last && r.last.code === 200 && r.last.b.state === 'ended', JSON.stringify(r.last || (r.err && r.err.message)));

  const src = fs.readFileSync(path.join(__dirname, '..', 'chat.js'), 'utf8');
  step('مفيش أي بناء رابط tel: في مسار المحادثة', !/href:\s*['"]tel:/.test(src));

  console.log('\nCOUNTER ok=' + pass + ' bad=' + fail);
  console.log(fail ? fail + ' فشل · ' + pass + ' نجح' : 'كله تمام — ' + pass + ' نجح');
  process.exit(fail ? 1 : 0);
})();
