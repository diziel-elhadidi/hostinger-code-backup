'use strict';
// ============================================================================
// WB-04 — مكالمة صوتية جوه محادثة الرحلة (سيرفر الإشارات)
//   POST /api/chat/<op>/call                { to }            → رنة
//   POST /api/chat/<op>/call/<id>           { action }        → accept | decline | end
//   POST /api/chat/<op>/call/<id>/signal    { kind, payload } → offer | answer | ice
//   GET  /api/chat/<op>/call/<id>?since=     → الحالة + الإشارات الجديدة
//   اللي بيتأكد هنا: المكالمة بتفتح بعد قبول الطلب بس · رنة واحدة في نفس الوقت ·
//   الرد والرفض للطرف اللي بترن عليه بس · الإشارات لأطرافها بس · الصوت ما بيعديش على السيرفر.
//   node test/wb-04-chat-call.test.js
// ============================================================================
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + x : '')); } else { pass++; console.log('✓ ' + l); } };

const DIR = path.join(os.homedir(), '.dz-test-wb-04-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { if (process.env.DZ_TEST_VERBOSE) console.log('skip: ' + e.message); }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { if (process.env.DZ_TEST_VERBOSE) console.log('skip: ' + e.message); }

const D = require(path.join(ROOT, 'db'));
const db = D.db;
try { db.exec('ALTER TABLE users ADD COLUMN review_account INTEGER DEFAULT 0'); } catch (e) { }
db.prepare("INSERT INTO parties(code,name,type,status,approval) VALUES('CL-W4','عميل مكالمة','عميل مباشر','نشط','معتمد')").run();
db.prepare("INSERT INTO parties(code,name,type,status,approval) VALUES('SP-W4','مورد مكالمة','مورد','نشط','معتمد')").run();
try { db.prepare("INSERT INTO drivers(code,name) VALUES('DR-W4','سواق مكالمة')").run(); } catch (e) { db.prepare("INSERT INTO drivers(code,name,display_handle) VALUES('DR-W4','سواق مكالمة','سواق مكالمة')").run(); }
const mkUser = (name, role, party) => { const h = D.hashPw('pw'); return Number(db.prepare('INSERT INTO users(username,name,role,party,salt,hash,active,must_change) VALUES(?,?,?,?,?,?,1,0)').run(name, name, role, party || null, h.salt, h.hash).lastInsertRowid); };
const uDriver = mkUser('drvw4', 'driver', 'DR-W4');
const uClient = mkUser('clw4', 'portal', 'CL-W4');
const uOps = mkUser('opsw4', 'operations');
const uOut = mkUser('outw4', 'operations');

const OP = { code: 'OP-W4', client: 'CL-W4', supplier: 'SP-W4', driver: 'DR-W4', truck: '', status: 'في الطريق', approval: 'معتمد' };
const CPath = require.resolve(path.join(ROOT, 'compute'));
let approved = true;
require.cache[CPath] = { id: CPath, filename: CPath, loaded: true, exports: { computeAll: () => ({ maps: { ops: new Map([['OP-W4', OP]]), par: new Map(), drv: new Map() } }), todayISO: () => new Date().toISOString().slice(0, 10) } };
const CH = require(path.join(ROOT, 'chat'));

async function call(p, method, u, body, qs) {
  let out = null, err = null;
  const ctx = {
    req: { headers: {}, url: '/api/' + p.join('/'), method }, res: {}, p, method, u,
    url: new URL('http://local/api/' + p.join('/') + (qs || '')),
    send: (res, code, payload) => { out = { code, payload }; return true; },
    readBody: async () => body || {},
    bad: (m) => { const e = new Error(m); e.status = 400; return e; },
    forbid: (m) => { const e = new Error(m || 'forbidden'); e.status = 403; return e; },
    nf: (m) => { const e = new Error(m || 'not found'); e.status = 404; return e; }
  };
  try { await CH.route(ctx); } catch (e) { err = e; }
  return { out, err };
}
const asDriver = { id: uDriver, username: 'drvw4', role: 'driver', party: 'DR-W4' };
const asClient = { id: uClient, username: 'clw4', role: 'portal', party: 'CL-W4' };
const asOps = { id: uOps, username: 'opsw4', role: 'operations' };

async function main() {
  // ---------- ١) رنة من السواق لمسؤول التشغيل ----------
  const r1 = await call(['chat', 'OP-W4', 'call'], 'POST', asDriver, { to: uOps });
  ok(!r1.err && r1.out && r1.out.payload.ok === true, 'السواق بدأ مكالمة', r1.err && r1.err.message);
  const cid = r1.out && r1.out.payload.id;
  ok(!!cid && r1.out.payload.state === 'ringing', 'المكالمة بقت «بترن»', JSON.stringify(r1.out && r1.out.payload.state));
  const nOps = db.prepare('SELECT * FROM notifications WHERE user_id=?').all(uOps);
  ok(nOps.length === 1 && /مكالمة/.test(String(nOps[0].title || '')), 'اللي بترن عليه وصله إشعار مكالمة', JSON.stringify(nOps.map((x) => x.title)));
  ok(nOps[0] && String(nOps[0].url || '').includes('call=' + cid), 'الإشعار بيفتح المكالمة نفسها', nOps[0] && nOps[0].url);

  // ---------- ٢) رنة تانية في نفس الوقت مرفوضة ----------
  const r2 = await call(['chat', 'OP-W4', 'call'], 'POST', asClient, { to: uOps });
  ok(!!r2.err && r2.err.status === 400, 'مش ممكن رنتين في نفس الوقت على نفس الرحلة', r2.err && r2.err.message);

  // ---------- ٣) الرد للطرف اللي بترن عليه بس ----------
  const r3 = await call(['chat', 'OP-W4', 'call', String(cid)], 'POST', asDriver, { action: 'accept' });
  ok(!!r3.err && r3.err.status === 403, 'اللي بدأ المكالمة ما يقدرش يرد على نفسه', r3.err && r3.err.message);
  const r4 = await call(['chat', 'OP-W4', 'call', String(cid)], 'POST', asOps, { action: 'accept' });
  ok(!r4.err && r4.out && r4.out.payload.state === 'accepted', 'الطرف التاني رد والمكالمة اتقبلت', r4.err && r4.err.message);

  // ---------- ٤) تبادل إشارات WebRTC ----------
  const r5 = await call(['chat', 'OP-W4', 'call', String(cid), 'signal'], 'POST', asDriver, { kind: 'offer', payload: { sdp: 'v=0...', type: 'offer' } });
  ok(!r5.err && r5.out && r5.out.payload.ok, 'السواق بعت offer', r5.err && r5.err.message);
  const r6 = await call(['chat', 'OP-W4', 'call', String(cid), 'signal'], 'POST', asOps, { kind: 'answer', payload: { sdp: 'v=0...', type: 'answer' } });
  ok(!r6.err && r6.out && r6.out.payload.ok, 'الأوبريشن بعت answer', r6.err && r6.err.message);
  const r7 = await call(['chat', 'OP-W4', 'call', String(cid), 'signal'], 'POST', asOps, { kind: 'ice', payload: { candidate: 'candidate:1 1 UDP ...' } });
  ok(!r7.err, 'إشارة ice اتقبلت');

  // ---------- ٥) الطرفين بيشوفوا الإشارات بالترتيب ----------
  const g1 = await call(['chat', 'OP-W4', 'call', String(cid)], 'GET', asDriver, null);
  ok(!g1.err && g1.out.payload.signals.length === 3, 'الطرف بيشوف التلات إشارات', g1.out && g1.out.payload.signals.length);
  ok(g1.out.payload.signals[0].kind === 'offer' && g1.out.payload.signals[1].kind === 'answer', 'الترتيب محفوظ', JSON.stringify(g1.out.payload.signals.map((s) => s.kind)));
  const last = g1.out.payload.signals[2].id;
  const g2 = await call(['chat', 'OP-W4', 'call', String(cid)], 'GET', asDriver, null, '?since=' + last);
  ok(g2.out && g2.out.payload.signals.length === 0, 'since بيجيب الجديد بس', g2.out && g2.out.payload.signals.length);

  // ---------- ٦) حد بره المكالمة ما يشوفش ولا يبعت ----------
  const g3 = await call(['chat', 'OP-W4', 'call', String(cid)], 'GET', asClient, null);
  ok(!!g3.err && g3.err.status === 403, 'حد بره المكالمة ما يشوفش إشاراتها', g3.err && g3.err.status);
  const g4 = await call(['chat', 'OP-W4', 'call', String(cid), 'signal'], 'POST', asClient, { kind: 'offer', payload: {} });
  ok(!!g4.err && g4.err.status === 403, 'حد بره المكالمة ما يبعتش إشارات', g4.err && g4.err.status);

  // ---------- ٧) قفل المكالمة ----------
  const r8 = await call(['chat', 'OP-W4', 'call', String(cid)], 'POST', asDriver, { action: 'end' });
  ok(!r8.err && r8.out.payload.state === 'ended', 'المكالمة اتقفلت', r8.err && r8.err.message);
  const r9 = await call(['chat', 'OP-W4', 'call'], 'POST', asClient, { to: uOps });
  ok(!r9.err && r9.out.payload.state === 'ringing', 'مكالمة جديدة بعد القفل بتبدأ عادي', r9.err && r9.err.message);
  const r10 = await call(['chat', 'OP-W4', 'call', String(r9.out.payload.id)], 'POST', asOps, { action: 'decline' });
  ok(!r10.err && r10.out.payload.state === 'declined', 'الرفض بيتسجل', r10.err && r10.err.message);

  // ---------- ٨) الصوت ما بيعديش على السيرفر ----------
  const cols = db.prepare('PRAGMA table_info(trip_call_signals)').all().map((c) => c.name);
  ok(cols.join(',') === 'id,call_id,from_user,kind,payload,created_at', 'جدول الإشارات فيه إشارات WebRTC بس (مفيش عمود صوت)', cols.join(','));
  const big = await call(['chat', 'OP-W4', 'call', '1', 'signal'], 'POST', asDriver, { kind: 'offer', payload: { sdp: 'x'.repeat(70000) } });
  ok(!!big.err && big.err.status === 400, 'إشارة ضخمة بترفض (حد ٦٠ كيلو)', big.err && big.err.message);
}

main().then(() => {
  console.log((fail ? 'FAIL' : 'OK') + ' — ✓' + pass + ' ✗' + fail);
  process.exit(fail ? 1 : 0);
});
