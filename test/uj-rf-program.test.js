'use strict';
// ============================================================================
// برنامج الإحالة — بنود UJ-RF-1 · 1.1 · 2 · 4 · 4.1 · 6 · 7 · 10
//   (RF-3 · 5 · 6 · 7 · 9 · 11 عندهم ملفاتهم: referral-rf.test.cjs و uj-rf-referral.test.js)
//   node test/uj-rf-program.test.js
// ============================================================================
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + x : '')); } else { pass++; console.log('✓ ' + l); } };

const DIR = path.join(os.homedir(), '.dz-test-uj-rfp-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

const D = require(path.join(ROOT, 'db'));
const R = require(path.join(ROOT, 'referral'));
const RS = require(path.join(ROOT, 'rewardsettings'));
const PG = require(path.join(ROOT, 'paygate'));
const CD = require(path.join(ROOT, 'codes'));
R.ensure();

// جداول الأجهزة والربط بالعربية — موجودة على السيرفر، وبنعملها هنا لو الداتا جديدة
D.db.exec('CREATE TABLE IF NOT EXISTS registered_devices (user_id INTEGER NOT NULL, did TEXT NOT NULL, label TEXT, ua TEXT, ip TEXT, first_seen INTEGER, last_seen INTEGER, status TEXT NOT NULL DEFAULT \'approved\', approved_by TEXT, approved_at INTEGER, PRIMARY KEY(user_id, did))');
try { D.db.exec('ALTER TABLE registered_devices ADD COLUMN is_agent INTEGER NOT NULL DEFAULT 0'); } catch (e) { }
D.db.exec('CREATE TABLE IF NOT EXISTS driver_links (id INTEGER PRIMARY KEY AUTOINCREMENT, driver TEXT NOT NULL, truck TEXT NOT NULL, party TEXT, status TEXT NOT NULL, note TEXT, requested_by TEXT, requested_at TEXT, decided_by TEXT, decided_at TEXT, ended_by TEXT, ended_at TEXT, end_reason TEXT)');

const bad = (m) => Object.assign(new Error(m), { status: 400 });
const forbid = (m) => Object.assign(new Error(m), { status: 403 });
const now = D.now();

function wipe() {
  for (const t of ['rewards', 'client_credits', 'referral_log', 'signups', 'registered_devices', 'driver_links', 'referral_codes']) { try { D.db.exec('DELETE FROM ' + t); } catch (e) { } }
  try { D.db.exec('DELETE FROM users'); } catch (e) { }
}
function user(username, phone, extra) {
  const r = D.db.prepare('INSERT INTO users(username,name,role,salt,hash,active,phone,created_at) VALUES(?,?,?,?,?,1,?,?)').run(username, 'حساب ' + username, (extra && extra.role) || 'portal', 's', 'h', phone, now);
  const id = r.lastInsertRowid;
  for (const [k, v] of Object.entries(extra || {})) if (k !== 'role' && v != null) { try { D.db.prepare('UPDATE users SET ' + k + '=? WHERE id=?').run(v, id); } catch (e) { } }
  return id;
}
const getUser = (id) => D.db.prepare('SELECT * FROM users WHERE id=?').get(id);
const op = (code, party, status) => ({ code, status, client: party, delivery_date: '2026-12-20' });

// ================= UJ-RF-6: الإعدادات — «محتاج إعداد» مش رقم مخترع =================
wipe();
const st0 = R.rcfg();
ok(st0.needs_setup === true, 'UJ-RF-6 · من غير أي إعداد البرنامج بيقول «محتاج إعداد»');
ok(st0.missing.length === 4 && st0.missing.indexOf('reward_cap_egp') >= 0 && st0.missing.indexOf('reward_expiry_days') >= 0, 'UJ-RF-6 · المفاتيح الناقصة بتتسمّى (قيمة المُحيل · المُحال · السقف · المدة)', st0.missing.join(','));
ok(st0.referrer === 0 && st0.cap === 0 && st0.days === 0, 'UJ-RF-6 · مفيش رقم افتراضي بيتحط مكان الإعداد الناقص');
const owner = { username: 'owner', role: 'admin' };
const saved = RS.apply(owner, { rewards_enabled: true, reward_referral_value: '500', reward_referee_value: 200, reward_cap_egp: 300, reward_expiry_days: 90, reward_payout_mode: 'credit' }, D, bad, forbid, () => true);
ok(saved.length === 6, 'UJ-RF-6 · الستة مفاتيح بتتحفظ من مسار الإعدادات', saved.join(','));
const st1 = R.rcfg();
ok(st1.needs_setup === false && st1.referrer === 500 && st1.referee === 200 && st1.cap === 300 && st1.days === 90, 'UJ-RF-6 · بعد الحفظ القيم والسقف والمدة من الإعدادات', JSON.stringify(st1));
let cash = null; try { RS.apply(owner, { reward_payout_mode: 'cash' }, D, bad, forbid, () => true); } catch (e) { cash = e; }
ok(!!cash && cash.status === 400 && /كاش/.test(cash.message), 'UJ-RF-6 · مفيش وضع صرف كاش — الطريقتين بس رصيد أو خصم');
let big = null; try { RS.apply(owner, { reward_referral_value: 999999 }, D, bad, forbid, () => true); } catch (e) { big = e; }
ok(!!big && big.status === 400, 'UJ-RF-6 · قيمة مكافأة خارج الحد بتترفض');
let notOwner = null; try { RS.apply({ username: 'mgr', role: 'admin' }, { reward_referral_value: 50 }, D, bad, forbid, () => false); } catch (e) { notOwner = e; }
ok(!!notOwner && notOwner.status === 403, 'UJ-RF-6 · قيمة المكافأة للمالك فقط — مش أي أدمن');
ok(RS.KEYS.every((k) => typeof k === 'string') && RS.KEYS.length === 6, 'UJ-RF-6 · مفاتيح الإحالة معرّفة في مكان واحد');

// ================= UJ-RF-1: كود لكل حساب =================
wipe();
const a = user('acc_a', '01000000001');
const c1 = R.myCode(a);
ok(/^CLI\d{4}[A-Z0-9]{6}$/.test(c1), 'UJ-RF-1 · كود العميل بادئة CLI ورقم متسلسل وجزء عشوائي', c1);
ok(R.myCode(a) === c1, 'UJ-RF-1 · الكود ثابت على الحساب — مش بيتولد كل مرة');
const b2 = user('acc_b', '01000000002');
ok(R.myCode(b2) !== c1, 'UJ-RF-1 · كل حساب كوده مختلف');
const drv = user('drv_x', '01000000003', { role: 'driver' });
ok(/^DRV\d{4}/.test(R.myCode(drv)), 'UJ-RF-1 · بادئة الكود بتفرّق بنوع الحساب (سائق)', R.myCode(drv));
const link = R.shareLink(c1, 'https://test.diziel.app');
ok(link === 'https://test.diziel.app/app/client/?ref=' + c1, 'UJ-RF-1 · لينك المشاركة فيه الكود', link);

// ================= UJ-RF-1.1: مين شاف إيه =================
const kid1 = user('kid_one', '01000000011', { referrer_user: a, ref_code: c1, party: 'C-1' });
D.db.prepare('UPDATE users SET name=? WHERE id=?').run('أحمد محمد علي حسن', kid1);
D.db.prepare("INSERT INTO signups(user_id,kind,name,phone,ip,src_channel,created_at,status) VALUES(?,?,?,?,?,?,?,?)").run(kid1, 'client', 'حساب', '01000000011', '10.0.0.5', 'facebook', now, 'approved');
const view = R.myView(a, 'https://test.diziel.app');
ok(view.code === c1 && view.share_link.indexOf(c1) > 0, 'UJ-RF-1.1 · الشاشة فيها الكود ولينك المشاركة');
ok(view.brought === 1 && view.accounts.length === 1, 'UJ-RF-1.1 · عدد اللي جابهم ظاهر');
ok(view.accounts[0].phone === '0100****11', 'UJ-RF-1.1 · رقم الحساب مُقنّع في الشاشة', view.accounts[0].phone);
ok(view.accounts[0].name === 'أحمد محمد', 'UJ-RF-1.1 · الاسم مُقنّع (أول كلمتين بس) مش الاسم كامل', view.accounts[0].name);
ok(typeof view.rewards.eligible === 'number' && typeof view.rewards.paid === 'number', 'UJ-RF-1.1 · المكافآت (مستحق ومدفوع) ظاهرة');

// ================= UJ-RF-2: كود مُصدر من الشركة =================
wipe();
const issuer = user('agent_user', '01000000021', { role: 'agent' });
const issued = CD.issue({ kind: 'driver', phone: '01000000031', by: 'agent_user', bad });
const newDriver = user('drv_new', '01000000031', { role: 'driver' });
const at = R.attach(newDriver, { code: issued.code, phone: '01000000031', kind: 'driver', bad });
ok(at && at.via === 'issued', 'UJ-RF-2 · كود الشركة بيتقبل في التسجيل', JSON.stringify(at));
const nd = getUser(newDriver);
ok(nd.ref_code === CD.norm(issued.code), 'UJ-RF-2 · الكود بيتحفظ على الحساب نفسه', nd.ref_code);
ok(+nd.referrer_user === +issuer, 'UJ-RF-2 · الكود بيربط الحساب بمن أصدره', String(nd.referrer_user));
let used = null; try { CD.consume(issued.id, { phone: '01000000031' }); } catch (e) { used = e; }
ok(!!used, 'UJ-RF-2 · الكود بيتستهلك مرة واحدة — مش بيتستخدم تاني');
let wrongPhone = null; try { CD.issue({ kind: 'driver', phone: '01000000032', by: 'agent_user', bad }); const c2 = D.db.prepare("SELECT * FROM referral_codes WHERE phone='01000000032' ORDER BY id DESC LIMIT 1").get(); R.attach(user('drv_wrong', '01000000033', { role: 'driver' }), { code: c2.code, phone: '01000000033', kind: 'driver', bad }); } catch (e) { wrongPhone = e; }
ok(!!wrongPhone && wrongPhone.status === 400, 'UJ-RF-2 · كود مش مخصّص للرقم ده بيترفض');

// ================= UJ-RF-4: الاستحقاق بعد نقلة مكتملة ومقفولة =================
wipe();
const refA = user('ref_a', '01000000041');
const kidA = user('kid_a', '01000000042', { referrer_user: refA, party: 'C-4' });
const delivered = [op('OP-DELIVERED', 'C-4', 'تم التسليم')];
let out = R.sweep(delivered);
ok(out.added === 0, 'UJ-RF-4 · نقلة «تم التسليم» مش مقفولة ماليًا = مفيش استحقاق', JSON.stringify(out));
ok(R.closedTrips(delivered, getUser(kidA)).length === 0, 'UJ-RF-4 · النقلة المسلَّمة مش داخلة في الرحلات المقفولة');
out = R.sweep([op('OP-CLOSED-4', 'C-4', 'مقفلة مالياً')]);
ok(out.added === 2, 'UJ-RF-4 · أول نقلة مكتملة ومقفولة ماليًا = استحقاق للناحيتين', JSON.stringify(out));
const r4 = D.db.prepare("SELECT * FROM rewards WHERE trip='OP-CLOSED-4' ORDER BY side").all();
ok(r4.length === 2 && r4.every((x) => x.status === 'eligible'), 'UJ-RF-4 · صفوف المكافأة اتسجلت مستحقة');

// ================= UJ-RF-4.1: شرط الإقفال المالي من بوابة الفلوس =================
ok(PG.finClosed({ status: 'مقفلة مالياً' }) === true, 'UJ-RF-4.1 · paygate.finClosed = تعريف واحد للنقلة المقفولة');
ok(PG.finClosed({ status: 'تم التسليم' }) === false && PG.finClosed({ status: 'في الطريق' }) === false, 'UJ-RF-4.1 · المسلَّمة والجارية مش مقفولة');
ok(PG.finClosed(null) === false, 'UJ-RF-4.1 · مفيش نقلة = مفيش إقفال');
const src = fs.readFileSync(path.join(ROOT, 'referral.js'), 'utf8');
ok(!/status === 'مقفلة مالياً'/.test(src), 'UJ-RF-4.1 · الإحالة مابتعملش تعريف تاني للإقفال — بتسأل بوابة الفلوس');

// ================= UJ-RF-7: منع التحايل — رقم · عربية · جهاز =================
wipe();
const ref7 = user('ref_7', '01000000051', { my_code: 'CLI0001REF7A' });
D.db.prepare("INSERT INTO signups(user_id,kind,name,phone,ip,src_channel,created_at,status) VALUES(?,?,?,?,?,?,?,?)").run(ref7, 'client', 'حساب', '01000000051', '10.0.1.1', 'app', now, 'approved');
// نفس الرقم
const samePhone = user('kid_phone', '01000000051', { referrer_user: ref7 });
ok(R.fraudReason(getUser(samePhone)) === 'same_phone', 'UJ-RF-7 · إحالة لنفس الرقم = تحايل');
// نفس الجهاز
const devKid = user('kid_device', '01000000052', { referrer_user: ref7, party: 'C-7' });
D.db.prepare('INSERT INTO registered_devices(user_id,did,label,status,first_seen,last_seen) VALUES(?,?,?,?,?,?)').run(ref7, 'dev-shared-1', 'موبايل', 'approved', Date.now(), Date.now());
D.db.prepare('INSERT INTO registered_devices(user_id,did,label,status,first_seen,last_seen) VALUES(?,?,?,?,?,?)').run(devKid, 'dev-shared-1', 'موبايل', 'approved', Date.now(), Date.now());
ok(R.sameDevice(ref7, devKid) === true, 'UJ-RF-7 · نفس الجهاز (بصمة did واحدة) = تحايل');
ok(R.fraudReason(getUser(devKid)) === 'same_device', 'UJ-RF-7 · الفحص بيرصد نفس الجهاز', String(R.fraudReason(getUser(devKid))));
// جهاز وكيل مشترك مش تحايل
const agentDev = user('agent_dev', '01000000053');
D.db.prepare('INSERT INTO registered_devices(user_id,did,label,status,first_seen,last_seen,is_agent) VALUES(?,?,?,?,?,?,1)').run(agentDev, 'dev-agent-1', 'وكيل', 'approved', Date.now(), Date.now());
D.db.prepare('INSERT INTO registered_devices(user_id,did,label,status,first_seen,last_seen,is_agent) VALUES(?,?,?,?,?,?,1)').run(ref7, 'dev-agent-1', 'وكيل', 'approved', Date.now(), Date.now());
ok(R.sameDevice(ref7, agentDev) === false, 'UJ-RF-7 · جهاز الوكيل المشترك مش تحايل');
// نفس العربية
const drvA = user('drv_a', '01000000054', { role: 'driver', party: 'DRV-A' });
const drvB = user('drv_b', '01000000055', { role: 'driver', party: 'DRV-B', referrer_user: drvA });
// العربية الواحدة مالهاش غير سواق نشط واحد (فهرس فريد)، فالتاريخ هو اللي بيوري نفس العربية: سلّمها للتاني
D.db.prepare("INSERT INTO driver_links(driver,truck,status,requested_at) VALUES(?,?,?,?)").run('DRV-A', 'TRK-777', 'ended', now);
D.db.prepare("INSERT INTO driver_links(driver,truck,status,requested_at) VALUES(?,?,?,?)").run('DRV-B', 'TRK-777', 'active', now);
ok(R.sameTruck(getUser(drvB), getUser(drvA)) === true, 'UJ-RF-7 · نفس العربية (تاريخ ارتباط على نفس العربية) = تحايل');
ok(R.fraudReason(getUser(drvB)) === 'same_truck', 'UJ-RF-7 · الفحص بيرصد نفس العربية', String(R.fraudReason(getUser(drvB))));
const drvC = user('drv_c', '01000000056', { role: 'driver', party: 'DRV-C' });
D.db.prepare("INSERT INTO driver_links(driver,truck,status,requested_at) VALUES(?,?,?,?)").run('DRV-C', 'TRK-888', 'active', now);
ok(R.sameTruck(getUser(drvC), getUser(drvA)) === false, 'UJ-RF-7 · عربيات مختلفة مش تحايل');
ok(R.FRAUD_TEXT.same_device && R.FRAUD_TEXT.same_truck, 'UJ-RF-7 · لكل سبب بلاغ نص عربي مفهوم');
// المكافأة بتتسجل blocked للمراجعة مش مستحقة
const out7 = R.sweep([op('OP-DEV-7', 'C-7', 'مقفلة مالياً')]);
ok(out7.added >= 1, 'UJ-RF-7 · المكافأة بتتسجل للمراجعة', JSON.stringify(out7));
const blocked7 = D.db.prepare("SELECT * FROM rewards WHERE trip='OP-DEV-7' AND side='referrer'").get();
ok(!!blocked7 && blocked7.status === 'blocked', 'UJ-RF-7 · مكافأة الحساب المتحايل blocked مش eligible', blocked7 && blocked7.status);
ok(!!blocked7 && /نفس الجهاز/.test(String(blocked7.note || '')), 'UJ-RF-7 · سبب المنع مكتوب على الصف', blocked7 && blocked7.note);

// ================= UJ-RF-5: الصرف رصيد أو خصم — مفيش كاش =================
wipe();
const ref5 = user('ref_5', '01000000061');
const kid5 = user('kid_5', '01000000062', { referrer_user: ref5, party: 'C-5' });
R.sweep([op('OP-CLOSED-5', 'C-5', 'مقفلة مالياً')]);
const row5 = D.db.prepare("SELECT * FROM rewards WHERE trip='OP-CLOSED-5' AND side='referee'").get();
require(path.join(ROOT, 'credits'))(D).ensure();
D.setSetting('reward_payout_mode', 'discount');
const red5 = R.redeem(row5.id, { username: 'mgr' }, {});
ok(red5.ok && red5.mode === 'discount', 'UJ-RF-5 · الصرف بوضع الخصم على أول فاتورة', JSON.stringify(red5.mode));
const cc5 = D.db.prepare('SELECT * FROM client_credits WHERE ref=?').get('RW-' + row5.id);
ok(!!cc5 && cc5.amount === 200, 'UJ-RF-5 · الخصم كمان بقيد رصيد على حساب الطرف — مش كاش', JSON.stringify(cc5 && cc5.amount));
D.setSetting('reward_payout_mode', 'credit');

// ================= UJ-RF-10: مفتاح إيقاف البرنامج =================
D.setSetting('rewards_enabled', false);
const off = R.sweep([op('OP-OFF-10', 'C-5', 'مقفلة مالياً')]);
ok(off.disabled === true && off.added === 0, 'UJ-RF-10 · البرنامج موقوف = مفيش مكافآت جديدة', JSON.stringify(off));
ok(!D.db.prepare("SELECT 1 FROM rewards WHERE trip='OP-OFF-10'").get(), 'UJ-RF-10 · مفيش صف اتكتب والنقلة مقفولة والبرنامج موقوف');
const row10 = D.db.prepare("SELECT * FROM rewards WHERE trip='OP-CLOSED-5' AND side='referrer'").get();
let stopRedeem = null; try { R.redeem(row10.id, { username: 'mgr' }, {}); } catch (e) { stopRedeem = e; }
ok(!!stopRedeem && stopRedeem.status === 409, 'UJ-RF-10 · الصرف متوقف كمان والبرنامج مقفول', stopRedeem && stopRedeem.status);
ok(R.rewardsSummary().program.enabled === false, 'UJ-RF-10 · الملخص بيقول إن البرنامج موقوف');
D.setSetting('rewards_enabled', true);
const on = R.sweep([op('OP-ON-10', 'C-5', 'مقفلة مالياً')]);
ok(on.added === 2, 'UJ-RF-10 · بعد ما يتفتح تاني المكافآت بترجع تتسجل', JSON.stringify(on));

console.log('\n' + (fail ? 'FAILED — ' : 'OK — ') + '✓' + pass + ' ✗' + fail);
process.exit(fail ? 1 : 0);
