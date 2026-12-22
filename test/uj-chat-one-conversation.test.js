'use strict';
// ============================================================================
// UJ-CHAT-ONE — محادثة واحدة لكل رحلة: سواق + عميل + أوبريشن في قناة واحدة
//   (وقناة تانية للعميل والوكيل من غير السواق، زي ما chat.js بيعرّفها في CHANNELS)
//   اللي بيتأكد هنا: قناة واحدة لكل رحلة بنفس الكود، عضوية السواق والعميل والأوبريشن
//   فيها، وإن النداء المتكرر ما يكررش القناة ولا الأعضاء.
//   node test/uj-chat-one-conversation.test.js
// ============================================================================
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + x : '')); } else { pass++; console.log('✓ ' + l); } };

const DIR = path.join(os.homedir(), '.dz-test-uj-chat-one-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { if (process.env.DZ_TEST_VERBOSE) console.log('skip: ' + e.message); }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { if (process.env.DZ_TEST_VERBOSE) console.log('skip: ' + e.message); }

const D = require(path.join(ROOT, 'db'));
const CH = require(path.join(ROOT, 'chat'));
const db = D.db;
try { db.exec('ALTER TABLE users ADD COLUMN review_account INTEGER DEFAULT 0'); } catch (e) { }

db.prepare("INSERT INTO parties(code,name,type,status,approval) VALUES('CL-C1','عميل محادثة','عميل مباشر','نشط','معتمد')").run();
db.prepare("INSERT INTO parties(code,name,type,status,approval) VALUES('SP-C1','مورد محادثة','مورد','نشط','معتمد')").run();
try { db.prepare("INSERT INTO drivers(code,name) VALUES('DR-C1','سواق محادثة')").run(); } catch (e) { db.prepare("INSERT INTO drivers(code,name,display_handle) VALUES('DR-C1','سواق محادثة','سواق محادثة')").run(); }
const mkUser = (name, role, party) => { const h = D.hashPw('pw'); return Number(db.prepare('INSERT INTO users(username,name,role,party,salt,hash,active,must_change) VALUES(?,?,?,?,?,?,1,0)').run(name, name, role, party || null, h.salt, h.hash).lastInsertRowid); };
const uDriver = mkUser('drvc1', 'driver', 'DR-C1');
const uClient = mkUser('clc1', 'portal', 'CL-C1');
const uOps = mkUser('opsc1', 'operations');

const o = { code: 'OP-C1', client: 'CL-C1', supplier: 'SP-C1', driver: 'DR-C1', truck: '', status: 'في الطريق' };

// ---------- ١) القناة بتتعمل مرة واحدة ----------
CH.ensureChannels(o);
const groups1 = db.prepare('SELECT * FROM trip_chat_groups WHERE op=?').all('OP-C1');
const trip1 = groups1.filter((g) => g.kind === 'trip');
ok(trip1.length === 1, 'قناة رحلة واحدة بس للنقلة', JSON.stringify(groups1.map((g) => [g.kind, g.op])));
const agentGroups = db.prepare("SELECT * FROM trip_chat_groups WHERE kind='agent'").all();
ok(agentGroups.length === 1, 'قناة العميل والوكيل موجودة مرة واحدة', JSON.stringify(agentGroups.map((g) => g.op)));
ok(agentGroups[0] && !db.prepare('SELECT 1 FROM trip_chat_group_members WHERE group_id=? AND user_id=?').get(agentGroups[0].id, uDriver), 'قناة العميل والوكيل من غير السواق (زي تعريف CHANNELS)');

// ---------- ٢) سواق + عميل + أوبريشن في نفس القناة ----------
const mem = db.prepare('SELECT user_id, role FROM trip_chat_group_members WHERE group_id=?').all(trip1[0].id);
const roles = mem.map((m) => m.role);
ok(roles.includes('driver') && mem.some((m) => m.user_id === uDriver), 'السواق عضو في قناة الرحلة', JSON.stringify(mem));
ok(roles.includes('client') && mem.some((m) => m.user_id === uClient), 'العميل عضو في قناة الرحلة', JSON.stringify(mem));
ok(roles.includes('ops') && mem.some((m) => m.user_id === uOps), 'الأوبريشن عضو في قناة الرحلة', JSON.stringify(mem));

// ---------- ٣) النداء المتكرر ما يكررش حاجة ----------
CH.ensureChannels(o); CH.ensureChannels(o);
const groups2 = db.prepare('SELECT * FROM trip_chat_groups WHERE op=?').all('OP-C1');
const mem2 = db.prepare('SELECT user_id, role FROM trip_chat_group_members WHERE group_id=?').all(trip1[0].id);
ok(groups2.length === groups1.length, 'إعادة النداء ما كررتش القنوات', groups1.length + '→' + groups2.length);
ok(mem2.length === mem.length, 'إعادة النداء ما كررتش الأعضاء', mem.length + '→' + mem2.length);

// ---------- ٤) العميل بيشوف القناة في قائمته ----------
const list = CH.gList(o, uClient);
const tripCh = list.find((c) => /قناة الرحلة/.test(String(c.name || '')));
ok(!!tripCh, 'قناة الرحلة ظاهرة في قايمة العميل', JSON.stringify(list.map((c) => c.name)));
ok(tripCh && tripCh.mine === true, 'العميل عضو فيها (mine=true)');

// ---------- ٥) رحلة تانية = قناة تانية (مفيش خلط) ----------
const o2 = { code: 'OP-C2', client: 'CL-C1', supplier: 'SP-C1', driver: 'DR-C1', truck: '', status: 'في الطريق' };
CH.ensureChannels(o2);
const g2 = db.prepare("SELECT * FROM trip_chat_groups WHERE op='OP-C2' AND kind='trip'").all();
ok(g2.length === 1 && g2[0].id !== trip1[0].id, 'كل رحلة لها قناتها المستقلة', JSON.stringify(g2.map((x) => x.id)));

console.log((fail ? 'FAIL' : 'OK') + ' — ✓' + pass + ' ✗' + fail);
process.exit(fail ? 1 : 0);
