'use strict';
// test/ONE-CHAT-PER-TRIP-ON-OPEN.test.js — ONE-CHAT-PER-TRIP (٢ يناير ٢٠٢٧)
// العيب اللي اتقاس: قناة الرحلة الواحدة (سواق + عميل + أوبريشن) موجودة في الكود، بس على تيست
//   `trip_chat_groups` = ٠ صف — لأن ensureChannels كانت بتتنادى على /groups و/evidence بس،
//   مش لما المحادثة نفسها بتتفتح. يعني اللي بيفتح المحادثة ممكن مايكونش فيه قناة أصلًا.
// الإصلاح: فتح المحادثة (GET /api/chat/<op>) بيمر على ensureChannels — وبتفضل idempotent.
//   node test/ONE-CHAT-PER-TRIP-ON-OPEN.test.js
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + x : '')); } else { pass++; console.log('✓ ' + l); } };

const DIR = path.join(os.homedir(), '.dz-test-one-chat-open-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

const D = require(path.join(ROOT, 'db'));
const CPath = require.resolve(path.join(ROOT, 'compute'));
require.cache[CPath] = { id: CPath, filename: CPath, loaded: true, exports: { computeAll: () => ({ maps: { ops: new Map([['OP-O1', { code: 'OP-O1', client: 'CL-O1', supplier: 'SP-O1', driver: 'DR-O1', truck: '', status: 'في الطريق', approval: 'معتمد' }]]), par: new Map(), drv: new Map() } }), todayISO: () => new Date().toISOString().slice(0, 10) } };
const CH = require(path.join(ROOT, 'chat'));
const db = D.db;
try { db.exec('ALTER TABLE users ADD COLUMN review_account INTEGER DEFAULT 0'); } catch (e) { }

db.prepare("INSERT INTO parties(code,name,type,status,approval) VALUES('CL-O1','عميل قناة واحدة','عميل مباشر','نشط','معتمد')").run();
db.prepare("INSERT INTO parties(code,name,type,status,approval) VALUES('SP-O1','مورد قناة واحدة','مورد','نشط','معتمد')").run();
try { db.prepare("INSERT INTO drivers(code,name) VALUES('DR-O1','سواق قناة واحدة')").run(); } catch (e) { db.prepare("INSERT INTO drivers(code,name,display_handle) VALUES('DR-O1','سواق قناة واحدة','سواق قناة واحدة')").run(); }
const mkUser = (name, role, party) => { const h = D.hashPw('pw'); return Number(db.prepare('INSERT INTO users(username,name,role,party,salt,hash,active,must_change) VALUES(?,?,?,?,?,?,1,0)').run(name, name, role, party || null, h.salt, h.hash).lastInsertRowid); };
const uDriver = mkUser('drvo1', 'driver', 'DR-O1');
const uClient = mkUser('clo1', 'portal', 'CL-O1');
const uOps = mkUser('opso1', 'operations');

// ---------- ١) المصدر: الفتح نفسه بيضمن القناة ----------
const src = fs.readFileSync(path.join(ROOT, 'chat.js'), 'utf8');
const gA = src.indexOf('// GET /api/chat/<op>');
const gB = src.indexOf('// POST /api/chat/<op>/typing', gA);
const getBranch = gA > 0 && gB > gA ? src.slice(gA, gB) : '';
ok(gA > 0, 'فرع GET /api/chat/<op> موجود');
ok(/ensureChannels\(o\)/.test(getBranch), 'الفتح بينادي ensureChannels قبل ما يرجّع الرسايل');

// ---------- ٢) سلوك: فتح المحادثة بينشئ قناة واحدة بأطرافها ----------
const mk = (u) => ({ req: { headers: { 'x-requested-with': 'app' }, url: '/api/chat/OP-O1', method: 'GET' }, res: {}, p: ['chat', 'OP-O1'], method: 'GET', u, url: new URL('http://local/api/chat/OP-O1'), send: (res, code, body) => { mk.last = { code, body }; return true; }, readBody: async () => ({}), bad: (m) => { const e = new Error(m); e.status = 400; return e; }, forbid: (m) => { const e = new Error(m || 'f'); e.status = 403; return e; }, nf: (m) => { const e = new Error(m || 'nf'); e.status = 404; return e; } });

(async () => {
  ok(db.prepare("SELECT COUNT(*) c FROM sqlite_master WHERE name='trip_chat_groups'").get().c === 0 || db.prepare('SELECT COUNT(*) c FROM trip_chat_groups').get().c === 0, 'قبل الفتح: مفيش أي قناة');
  await CH.route(mk({ id: uClient, username: 'clo1', role: 'portal', party: 'CL-O1' }));
  const g1 = db.prepare("SELECT * FROM trip_chat_groups WHERE op='OP-O1' AND kind='trip'").all();
  ok(g1.length === 1, 'فتح المحادثة أنشأ قناة رحلة واحدة', JSON.stringify(g1.map((g) => g.id)));
  const mem = g1.length ? db.prepare('SELECT user_id, role FROM trip_chat_group_members WHERE group_id=?').all(g1[0].id) : [];
  const roles = mem.map((m) => m.role);
  ok(roles.includes('driver') && mem.some((m) => m.user_id === uDriver), 'السواق عضو');
  ok(roles.includes('client') && mem.some((m) => m.user_id === uClient), 'العميل عضو');
  ok(roles.includes('ops') && mem.some((m) => m.user_id === uOps), 'الأوبريشن عضو');

  // ---------- ٣) الفتح المتكرر ما يكررش ----------
  await CH.route(mk({ id: uClient, username: 'clo1', role: 'portal', party: 'CL-O1' }));
  await CH.route(mk({ id: uDriver, username: 'drvo1', role: 'driver', party: 'DR-O1' }));
  const g2 = db.prepare("SELECT * FROM trip_chat_groups WHERE op='OP-O1' AND kind='trip'").all();
  const mem2 = g2.length ? db.prepare('SELECT user_id FROM trip_chat_group_members WHERE group_id=?').all(g2[0].id) : [];
  ok(g2.length === 1, 'تلات فتحات = قناة واحدة بس', g1.length + '→' + g2.length);
  ok(mem2.length === mem.length, 'الأعضاء ماتكرروش', mem.length + '→' + mem2.length);

  console.log((fail ? 'FAIL ' : 'PASS ') + pass + '/' + (pass + fail));
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('✗ استثناء: ' + (e && e.message)); process.exit(1); });
