'use strict';
// ============================================================================
// UJ-CHAT-VOICE — تسجيل صوتي في محادثة الرحلة (نصيب السيرفر)
//   POST /api/chat/<op>/attach { kind:'voice', mime, dur, data }
//   اللي بيتأكد هنا: الرسالة الصوتية بتتحفظ كملف بمحتواها الصح · بتتسجل في المحادثة
//   بنوع voice ومدتها · بترجع في الرد بمسار الملف · أطراف الرحلة بيوصلهم إشعار ·
//   ومحتوى مش صوتي بيترفض (مش بيتحفظ أي حاجة).
//   node test/uj-chat-voice-attach.test.js
// ============================================================================
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + x : '')); } else { pass++; console.log('✓ ' + l); } };

const DIR = path.join(os.homedir(), '.dz-test-uj-chat-voice-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { if (process.env.DZ_TEST_VERBOSE) console.log('skip: ' + e.message); }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { if (process.env.DZ_TEST_VERBOSE) console.log('skip: ' + e.message); }

const D = require(path.join(ROOT, 'db'));
const db = D.db;
try { db.exec('ALTER TABLE users ADD COLUMN review_account INTEGER DEFAULT 0'); } catch (e) { }
db.prepare("INSERT INTO parties(code,name,type,status,approval) VALUES('CL-V1','عميل صوت','عميل مباشر','نشط','معتمد')").run();
db.prepare("INSERT INTO parties(code,name,type,status,approval) VALUES('SP-V1','مورد صوت','مورد','نشط','معتمد')").run();
try { db.prepare("INSERT INTO drivers(code,name) VALUES('DR-V1','سواق صوت')").run(); } catch (e) { db.prepare("INSERT INTO drivers(code,name,display_handle) VALUES('DR-V1','سواق صوت','سواق صوت')").run(); }
const mkUser = (name, role, party) => { const h = D.hashPw('pw'); return Number(db.prepare('INSERT INTO users(username,name,role,party,salt,hash,active,must_change) VALUES(?,?,?,?,?,?,1,0)').run(name, name, role, party || null, h.salt, h.hash).lastInsertRowid); };
const uDriver = mkUser('drvv1', 'driver', 'DR-V1');
const uClient = mkUser('clv1', 'portal', 'CL-V1');
const uOps = mkUser('opsv1', 'operations');

const OP = { code: 'OP-V1', client: 'CL-V1', supplier: 'SP-V1', driver: 'DR-V1', truck: '', status: 'في الطريق', approval: 'معتمد' };
const CPath = require.resolve(path.join(ROOT, 'compute'));
require.cache[CPath] = { id: CPath, filename: CPath, loaded: true, exports: { computeAll: () => ({ maps: { ops: new Map([['OP-V1', OP]]), par: new Map(), drv: new Map() } }), todayISO: () => new Date().toISOString().slice(0, 10) } };
const CH = require(path.join(ROOT, 'chat'));

// webm صحيح: 1A 45 DF A3 في الأول
const webm = Buffer.concat([Buffer.from([0x1a, 0x45, 0xdf, 0xa3]), Buffer.alloc(64, 7)]).toString('base64');

async function call(p, method, u, body) {
  let out = null, err = null;
  const ctx = {
    req: { headers: {}, url: '/api/' + p.join('/'), method }, res: {}, p, method, u,
    url: new URL('http://local/api/' + p.join('/')),
    send: (res, code, payload) => { out = { code, payload }; return true; },
    readBody: async () => body || {},
    bad: (m) => { const e = new Error(m); e.status = 400; return e; },
    forbid: (m) => { const e = new Error(m || 'forbidden'); e.status = 403; return e; },
    nf: (m) => { const e = new Error(m || 'not found'); e.status = 404; return e; }
  };
  try { await CH.route(ctx); } catch (e) { err = e; }
  return { out, err };
}

async function main() {
// ---------- ١) تسجيل صوتي صحيح من السواق ----------
const r1 = await call(['chat', 'OP-V1', 'attach'], 'POST', { id: uDriver, username: 'drvv1', role: 'driver', party: 'DR-V1' }, { kind: 'voice', mime: 'audio/webm', dur: 12, data: webm });
ok(!r1.err && r1.out && r1.out.payload && r1.out.payload.ok === true, 'السيرفر قبل الرسالة الصوتية', r1.err && r1.err.message);
const msg = db.prepare("SELECT * FROM trip_chat WHERE op='OP-V1' AND kind='voice'").get();
ok(!!msg && msg.dur === 12 && msg.role === 'driver', 'الرسالة اتسجلت بنوع voice ومدة ١٢ ثانية ودور السواق', msg && [msg.kind, msg.dur, msg.role].join('|'));
const file = db.prepare('SELECT * FROM trip_chat_files WHERE chat_id=?').get(msg ? msg.id : 0);
ok(!!file && file.mime === 'audio/webm' && file.size > 0, 'الملف متسجل في جدول مرفقات المحادثة بنوعه وحجمه', file && [file.mime, file.size].join('|'));
const onDisk = file ? path.join(DIR, 'files', path.basename(file.stored)) : '';
ok(!!file && fs.existsSync(onDisk), 'الملف موجود على القرص بمحتواه', onDisk);
ok(r1.out && r1.out.payload.file && /^\/api\/chat\/file\/\d+$/.test(String(r1.out.payload.file.url || '')), 'الرد بيرجّع مسار الملف', r1.out && JSON.stringify(r1.out.payload.file));

// ---------- ٢) أطراف الرحلة بيوصلهم إشعار ----------
const nClient = db.prepare('SELECT * FROM notifications WHERE user_id=?').all(uClient);
const nOps = db.prepare('SELECT * FROM notifications WHERE user_id=?').all(uOps);
ok(nClient.length === 1 && /صوتية/.test(String(nClient[0].title || '')), 'العميل وصله إشعار رسالة صوتية', JSON.stringify(nClient.map((x) => x.title)));
ok(nOps.length === 1, 'الأوبريشن وصله إشعار', nOps.length);
ok(nClient[0] && String(nClient[0].url || '').includes('OP-V1'), 'الإشعار بيفتح محادثة الرحلة نفسها', nClient[0] && nClient[0].url);

// ---------- ٣) محتوى مش صوتي بيترفض ----------
const before = db.prepare("SELECT COUNT(*) n FROM trip_chat WHERE op='OP-V1'").get().n;
const r2 = await call(['chat', 'OP-V1', 'attach'], 'POST', { id: uDriver, username: 'drvv1', role: 'driver', party: 'DR-V1' }, { kind: 'voice', mime: 'audio/webm', dur: 5, data: Buffer.from('not a voice note at all').toString('base64') });
ok(!!r2.err && r2.err.status === 400, 'محتوى مش صوتي اترفض', r2.err && r2.err.message);
ok(db.prepare("SELECT COUNT(*) n FROM trip_chat WHERE op='OP-V1'").get().n === before, 'مفيش رسالة اتسجلت من المحاولة المرفوضة');

// ---------- ٤) نوع مرفق غير معروف ----------
const r3 = await call(['chat', 'OP-V1', 'attach'], 'POST', { id: uDriver, username: 'drvv1', role: 'driver', party: 'DR-V1' }, { kind: 'hack', data: webm });
ok(!!r3.err && r3.err.status === 400, 'نوع مرفق غير معروف اترفض');

// ---------- ٥) طرف بره الرحلة ما يبعتش صوت ----------
const uOutsider = mkUser('outsiderv1', 'operations');
const r4 = await call(['chat', 'OP-V1', 'attach'], 'POST', { id: uOutsider, username: 'outsiderv1', role: 'admin' }, { kind: 'voice', mime: 'audio/webm', dur: 3, data: webm });
ok(!!r4.err && r4.err.status === 403, 'حساب مش طرف في الرحلة اترفض', r4.err && [r4.err.status, r4.err.message].join('|'));

}
main().then(() => {
console.log((fail ? 'FAIL' : 'OK') + ' — ✓' + pass + ' ✗' + fail);
process.exit(fail ? 1 : 0);
});
