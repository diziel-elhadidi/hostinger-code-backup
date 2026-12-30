'use strict';
// ============================================================================
// UJ-CS-TICKET-OWNER + UJ-CS-SAT-INVITE — خدمة العملاء: كل تذكرة لها مالك وميعاد،
//   والتصعيد التلقائي بعد ساعة، ودعوة الرضا بتوصل للعميل فعلًا.
//   node test/uj-csdesk-owner-invite.test.js
// ============================================================================
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + x : '')); } else { pass++; console.log('✓ ' + l); } };

const DIR = path.join(os.homedir(), '.dz-test-csdesk-own-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { if (process.env.DZ_TEST_VERBOSE) console.log('skip: ' + e.message); }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { if (process.env.DZ_TEST_VERBOSE) console.log('skip: ' + e.message); }

const D = require(path.join(ROOT, 'db'));
const CS = require(path.join(ROOT, 'csdesk'));
const db = D.db;
try { db.exec('ALTER TABLE users ADD COLUMN review_account INTEGER DEFAULT 0'); } catch (e) { }
CS.ensure();

const h = D.hashPw('pw');
const mkUser = (name, role, party) => Number(db.prepare('INSERT INTO users(username,name,role,party,salt,hash,active,must_change) VALUES(?,?,?,?,?,?,1,0)').run(name, name, role, party || null, h.salt, h.hash).lastInsertRowid);
db.prepare("INSERT INTO parties(code,name,type,status,approval) VALUES('CL-CS1','عميل خدمة','عميل مباشر','نشط','معتمد')").run();
const uCs = mkUser('csmgr', 'cs_mgr');
const uClient = mkUser('clcs1', 'portal', 'CL-CS1');
try { db.prepare("INSERT INTO offers(code,client) VALUES('OF-CS1','CL-CS1')").run(); } catch (e) { }
const ocols = db.prepare('PRAGMA table_info(operations)').all().map((c) => c.name);
const orow = { code: 'OP-CS1', status: 'تم التسليم', client: 'CL-CS1', offer: 'OF-CS1', start_date: new Date().toISOString().slice(0, 10), approval: 'معتمد' };
const use = Object.keys(orow).filter((k) => ocols.includes(k));
db.prepare('INSERT INTO operations(' + use.join(',') + ') VALUES(' + use.map(() => '?').join(',') + ')').run(...use.map((k) => orow[k]));

// ---------- ١) كل تذكرة جديدة لها مالك وميعاد ----------
const t1 = CS.createTicket({ subject: 'تأخر تسليم', party: 'CL-CS1', operation: 'OP-CS1' }, { username: 'csmgr', role: 'cs_mgr' });
ok(t1 && t1.ok, 'التذكرة اتفتحت', JSON.stringify(t1 && t1.code));
const row1 = db.prepare('SELECT * FROM cs_tickets WHERE code=?').get(t1.code);
ok(!!String(row1.assignee || '').trim(), 'التذكرة ليها مالك تلقائي', row1.assignee);
ok(!!String(row1.due_at || '').trim(), 'التذكرة ليها ميعاد استجابة', row1.due_at);

// ---------- ٢) تذكرة قديمة بلا مالك بتتصعّد بعد ساعة ----------
const old = new Date(Date.now() - 2 * 3600e3).toISOString();
db.prepare("INSERT INTO cs_tickets(code,party,party_name,operation,subject,category,priority,status,opened_at,opened_by,assignee,due_at,last_update) VALUES('CS-LEGACY','CL-CS1','عميل خدمة','OP-CS1','تذكرة قديمة','أخرى','متوسطة','جديد',?,'system','',NULL,?)").run(old, old);
const esc = CS.escalateUnowned();
ok(esc.ok && esc.escalated >= 1, 'التصعيد التلقائي لقط التذكرة بلا مالك', JSON.stringify(esc));
const legacy = db.prepare("SELECT * FROM cs_tickets WHERE code='CS-LEGACY'").get();
ok(!!String(legacy.assignee || '').trim(), 'التذكرة القديمة بقى لها مالك', legacy.assignee);
ok(!!String(legacy.due_at || '').trim(), 'والميعاد اتحسب لها كمان', legacy.due_at);
const nCs = db.prepare('SELECT * FROM notifications WHERE user_id=?').all(uCs);
ok(nCs.length >= 1 && /من غير مالك/.test(String(nCs[0].title || '')), 'مدير خدمة العملاء وصله تنبيه التصعيد', JSON.stringify(nCs.map((x) => x.title)));
ok(nCs[0] && String(nCs[0].url || '').includes('csdesk'), 'التنبيه بيفتح شاشة خدمة العملاء', nCs[0] && nCs[0].url);
const esc2 = CS.escalateUnowned();
ok(esc2.escalated === 0, 'التصعيد مابيتكررش لنفس التذكرة', esc2.escalated);

// ---------- ٣) دعوة الرضا بتوصل للعميل ----------
const inv = CS.invite('OP-CS1', { username: 'csmgr', role: 'cs_mgr' });
ok(inv && inv.ok && inv.invited, 'الدعوة اتسجلت', JSON.stringify(inv));
const nClient = db.prepare('SELECT * FROM notifications WHERE user_id=?').all(uClient);
ok(nClient.length === 1 && /قيّم/.test(String(nClient[0].title || '')), 'العميل وصله إشعار تقييم الخدمة', JSON.stringify(nClient.map((x) => x.title)));
ok(nClient[0] && String(nClient[0].url || '').includes('satisfaction'), 'الإشعار بيفتح شاشة التقييم', nClient[0] && nClient[0].url);
const sat = db.prepare("SELECT * FROM cs_satisfaction WHERE operation='OP-CS1'").get();
ok(!!sat && sat.party === 'CL-CS1' && !!sat.invited_at, 'الدعوة مربوطة بالطرف والنقلة', sat && [sat.party, sat.invited_at].join('|'));

// ---------- ٤) دعوة لنقلة من غير عميل: مفيش إشعار + سطر تدقيق ----------
try { db.prepare("INSERT INTO operations(code,status,start_date,approval) VALUES('OP-CS2','تم التسليم',?,'معتمد')").run(new Date().toISOString().slice(0, 10)); } catch (e) { }
const inv2 = CS.invite('OP-CS2', { username: 'csmgr', role: 'cs_mgr' });
ok(inv2 && inv2.ok, 'الدعوة اتسجلت للنقلة من غير عميل');
const skips = db.prepare("SELECT * FROM audit WHERE action='notify_skipped_no_client'").all();
ok(skips.length >= 1, 'اتسجل تخطي الإرسال (notify_skipped_no_client)', skips.length);

console.log((fail ? 'FAIL' : 'OK') + ' — ✓' + pass + ' ✗' + fail);
process.exit(fail ? 1 : 0);
