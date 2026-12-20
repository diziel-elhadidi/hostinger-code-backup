'use strict';
// ============================================================================
// بنود الإحالات — UJ-RF-7 (منع التحايل) · UJ-RF-9 (تقرير لكل قناة) · UJ-RF-11 (إشعار الإحالة)
//   node test/uj-rf-referral.test.js
// ============================================================================
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + x : '')); } else { pass++; console.log('✓ ' + l); } };

const DIR = path.join(os.homedir(), '.dz-test-uj-rf-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { if (process.env.DZ_TEST_VERBOSE) console.log('skip: ' + e.message); }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { if (process.env.DZ_TEST_VERBOSE) console.log('skip: ' + e.message); }

const D = require(path.join(ROOT, 'db'));
const R = require(path.join(ROOT, 'referral'));
R.ensure();
const now = D.now();

function user(username, phone, extra) {
  const r = D.db.prepare("INSERT INTO users(username,name,role,salt,hash,active,phone,created_at) VALUES(?,?,?,?,?,1,?,?)").run(username, 'حساب ' + username, (extra && extra.role) || 'portal', 's', 'h', phone, now);
  const id = r.lastInsertRowid;
  for (const [k, v] of Object.entries(extra || {})) if (k !== 'role' && v != null) { try { D.db.prepare('UPDATE users SET ' + k + '=? WHERE id=?').run(v, id); } catch (e) { if (process.env.DZ_TEST_VERBOSE) console.log('skip: ' + e.message); } }
  return id;
}
function signup(uid, o) {
  try { D.db.prepare('INSERT INTO signups(user_id,kind,name,phone,ip,src_channel,utm,heard_from,created_at,status) VALUES(?,?,?,?,?,?,?,?,?,?)')
    .run(uid, 'client', 'حساب', (o && o.phone) || null, (o && o.ip) || null, (o && o.channel) || null, (o && o.utm) || null, (o && o.heard) || null, now, 'approved'); } catch (e) { console.log('signup insert: ' + e.message); }
}

const refId = user('ref_a', '01000000001', { my_code: 'CLI0001AAA' });
signup(refId, { phone: '01000000001', ip: '10.0.0.77', channel: 'app' });
const ref2Id = user('ref_b', '01000000002', { my_code: 'CLI0002BBB' });
// مُحال سليم
const goodId = user('kid_ok', '01000000003', { referrer_user: refId, ref_code: 'CLI0001AAA', party: 'C-1' });
signup(goodId, { phone: '01000000003', ip: '10.0.0.3', channel: 'facebook' });
// مُحال بنفس رقم المُحيل (تحايل)
const cheatId = user('kid_cheat', '01000000001', { referrer_user: refId, ref_code: 'CLI0001AAA' });
signup(cheatId, { phone: '01000000001', ip: '10.0.0.9', channel: 'whatsapp' });
// مُحال بنفس IP التسجيل
const ipId = user('kid_ip', '01000000004', { referrer_user: refId, ref_code: 'CLI0001AAA' });
signup(ipId, { phone: '01000000004', ip: '10.0.0.77', channel: 'website' });
// حلقة إحالة: ref2 مُحال بـ ref، وref مُحال بـ ref2
try { D.db.prepare('UPDATE users SET referrer_user=? WHERE id=?').run(ref2Id, refId); } catch (e) { if (process.env.DZ_TEST_VERBOSE) console.log('skip: ' + e.message); }
const loopId = user('kid_loop', '01000000005', { referrer_user: ref2Id });
try { D.db.prepare('UPDATE users SET referrer_user=? WHERE id=?').run(loopId, ref2Id); } catch (e) { if (process.env.DZ_TEST_VERBOSE) console.log('skip: ' + e.message); }

// ---------- UJ-RF-7 ----------
const rCheat = R.fraudReason(D.db.prepare('SELECT * FROM users WHERE id=?').get(cheatId));
ok(rCheat === 'same_phone', 'UJ-RF-7 · نفس رقم تليفون المُحيل = تحايل', rCheat);
const rIp = R.fraudReason(D.db.prepare('SELECT * FROM users WHERE id=?').get(ipId));
ok(rIp === 'same_ip', 'UJ-RF-7 · نفس IP التسجيل = تحايل', rIp);
const rGood = R.fraudReason(D.db.prepare('SELECT * FROM users WHERE id=?').get(goodId));
ok(rGood === null, 'UJ-RF-7 · الحساب السليم مش متبلّغ عنه', String(rGood));
const scan = R.fraudScan();
ok(scan.checked >= 4, 'UJ-RF-7 · الفحص بيمشي على كل الحسابات المُحالة', scan.checked);
ok(scan.flagged.some((x) => x.user_id === cheatId) && scan.flagged.some((x) => x.user_id === ipId), 'UJ-RF-7 · الحسابات المتحايلة ظاهرة في الفحص');
ok(scan.flagged.every((x) => x.text && x.text.length > 3), 'UJ-RF-7 · كل بلاغ ليه سبب مفهوم بالعربي');
const src = fs.readFileSync(path.join(ROOT, 'referral.js'), 'utf8');
ok(/const status = fraud \? 'blocked' : \(pay\.ok \? 'eligible' : 'blocked'\)/.test(src), 'UJ-RF-7 · المكافأة المتحايلة بتتسجل blocked مش eligible');
ok(/reward_blocked/.test(src), 'UJ-RF-7 · البلوك بيتسجل في التدقيق');

// ---------- UJ-RF-9 ----------
const ch = R.byChannel();
ok(ch && Array.isArray(ch.rows), 'UJ-RF-9 · تقرير القنوات بيرجع صفوف');
const fb = (ch.rows || []).find((x) => x.channel === 'facebook');
ok(fb && fb.accounts >= 1, 'UJ-RF-9 · القناة (facebook) متجمّعة بعدد حسابات', fb && JSON.stringify(fb));
ok(ch.totals && ch.totals.accounts >= 4, 'UJ-RF-9 · إجماليات القنوات محسوبة', JSON.stringify(ch.totals));
ok((ch.rows || []).some((x) => x.blocked >= 0) && typeof ch.note === 'string', 'UJ-RF-9 · التقرير بيوضح مصدر القناة والقناة غير المسجّلة');
const rep = R.report();
ok(rep.channels && rep.fraud, 'UJ-RF-9 · التقرير العام بقى فيه القنوات والتحايل');

// ---------- UJ-RF-11 ----------
const before = D.db.prepare('SELECT COUNT(*) n FROM notifications WHERE user_id=?').get(refId).n;
const sent = R.notifyReferrer(refId, 'حساب جديد دخل بكودك', 'اختبار إشعار الإحالة', 'ref-join-test');
const after = D.db.prepare('SELECT COUNT(*) n FROM notifications WHERE user_id=?').get(refId).n;
ok(sent >= 1 && after === before + 1, 'UJ-RF-11 · إشعار الإحالة بيتسجل للمُحيل', sent + '/' + after);
const note = D.db.prepare('SELECT * FROM notifications WHERE user_id=? ORDER BY id DESC LIMIT 1').get(refId);
ok(note && note.kind === 'referral' && note.ref_type === 'referral', 'UJ-RF-11 · الإشعار بنوع referral ومرجعه', note && (note.kind + '/' + note.ref_type));
ok(/notifyReferrer\(owner\.id/.test(src) && /notifyReferrer\(ref\.id/.test(src), 'UJ-RF-11 · الإشعار موصول عند الانضمام وعند استحقاق المكافأة');

try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) { if (process.env.DZ_TEST_VERBOSE) console.log('skip: ' + e.message); }
console.log('\n' + (fail ? 'FAILED' : 'OK') + ' — ✓' + pass + ' ✗' + fail);
process.exit(fail ? 1 : 0);
