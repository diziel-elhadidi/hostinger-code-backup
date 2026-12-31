// ITEM: UJ-VR-10
'use strict';
// test/ujmisc-vr10-drv11.test.js — UJ-VR-10 (سجل التحقق لكل حساب) + UJ-DRV-11 (تقرير طلبات السواقين).
//   node test/ujmisc-vr10-drv11.test.js
const fs = require('node:fs'); const path = require('node:path'); const os = require('node:os');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 200) : '')); } else { pass++; console.log('✓ ' + l); } };
const throws = (fn, re, l) => { try { fn(); ok(false, l, 'مافشلش'); } catch (e) { ok(re.test(String(e.message)), l, e.message); } };

const DIR = path.join(os.homedir(), '.dz-test-vr10');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

const D = require('../db');
const V = require('../veriflog');
const R = require('../drvrequests');

// ================= UJ-VR-10 =================
const u1 = D.db.prepare("INSERT INTO users(username,name,role,phone,phone_verified,email,email_verified,totp_enabled) VALUES(?,?,?,?,?,?,?,?)").run('u1', 'مستخدم واحد', 'portal', '01000000001', 1, 'u1@x.com', 0, 0);
const u2 = D.db.prepare("INSERT INTO users(username,name,role,email,email_verified) VALUES(?,?,?,?,?)").run('u2', 'مستخدم اتنين', 'portal', 'u2@x.com', 1);
const id1 = Number(u1.lastInsertRowid), id2 = Number(u2.lastInsertRowid);

throws(() => V.log(0, 'phone', 'verified', {}), /رقم الحساب/, 'من غير حساب → مرفوض');
throws(() => V.log(id1, 'bank', 'verified', {}), /نوع تحقق غير معروف/, 'نوع غير معروف → مرفوض');
throws(() => V.log(id1, 'phone', 'maybe', {}), /حالة تحقق غير معروفة/, 'حالة غير معروفة → مرفوض');

const e1 = V.log(id1, 'phone', 'pending', { ref: 'phone-1', by: 'u1', source: 'otp' });
ok(e1.id > 0 && e1.status === 'pending', 'حدث «بانتظار» اتسجل');
V.log(id1, 'phone', 'verified', { ref: 'phone-1-ok', by: 'system', note: 'كود OTP صح' });
V.log(id1, 'identity', 'rejected', { ref: 'id-1', note: 'صورة البطاقة مش واضحة', by: 'data1' });
const st = V.state(id1);
ok(st.kinds.phone.status === 'verified' && st.phone_ok === true, 'أحدث حالة للتليفون = متحقق (الأحدث بيكسب)');
ok(st.kinds.identity.status === 'rejected' && st.identity_ok === false, 'الهوية مرفوضة بملاحظتها', st.kinds.identity);
ok(st.kinds.email.status === 'none', 'النوع اللي مالوش أحداث = none');
ok(st.events === 3 && st.verified_count === 1, 'عدد الأحداث والأنواع المتحققة صح', { e: st.events, v: st.verified_count });

// التكرار بنفس المرجع مابيتكتبش مرتين
const dup = V.log(id1, 'phone', 'verified', { ref: 'phone-1-ok' });
ok(dup.skipped === true, 'نفس المرجع مايتسجلش مرتين (idempotent)');

// السجل ملحق: ممنوع التعديل والحذف
let upd = false; try { D.db.prepare("UPDATE verification_events SET status='verified' WHERE id=?").run(e1.id); } catch (err) { upd = /append-only/.test(String(err.message)); }
ok(upd, 'تعديل حدث قديم ممنوع (سجل ملحق)');
let del = false; try { D.db.prepare('DELETE FROM verification_events WHERE id=?').run(e1.id); } catch (err) { del = /append-only/.test(String(err.message)); }
ok(del, 'حذف حدث ممنوع (سجل ملحق)');

// الزرع من المصادر الحالية
const bf = V.backfill('system');
ok(bf.added > 0, 'الزرع أضاف أحداث من حالة الحسابات (' + bf.added + ')', bf);
const st1 = V.state(id1), st2 = V.state(id2);
ok(st1.kinds.phone.status === 'verified', 'بعد الزرع: تليفون u1 متحقق من users.phone_verified');
ok(st1.kinds.email.status === 'pending', 'إيميل u1 لسه بانتظار (email_verified=0)');
ok(st2.kinds.email.status === 'verified' && st2.kinds.twofa.status === 'none', 'u2: إيميل متحقق ومفيش تحقق بخطوتين');
const bf2 = V.backfill('system');
ok(bf2.added === 0, 'الزرع التاني مايكررش أي حدث', bf2);

// ================= UJ-DRV-11 =================
const insL = D.db.prepare('INSERT INTO driver_links(driver,truck,party,status,note,requested_by,requested_at,decided_by,decided_at) VALUES(?,?,?,?,?,?,?,?,?)');
insL.run('DR-1', 'TR-1', 'P-1', 'مقبول', '', 'ops', '2026-12-01T08:00:00Z', 'ops', '2026-12-01T10:00:00Z');
insL.run('DR-1', 'TR-2', 'P-1', 'مرفوض', 'العربية مش متاحة', 'ops', '2026-12-03T08:00:00Z', 'ops', '2026-12-03T20:00:00Z');
insL.run('DR-2', 'TR-1', 'P-2', 'بانتظار', '', 'ops', '2026-12-05T08:00:00Z', null, null);
D.db.prepare('INSERT INTO driver_invites(party,driver,status,created_at,created_by,decided_at) VALUES(?,?,?,?,?,?)').run('P-2', 'DR-3', 'مقبول', '2026-12-04T09:00:00Z', 'agent1', '2026-12-04T12:00:00Z');
D.db.prepare('INSERT INTO driver_unlinks(link,by_side,by_user,reason,status,created_at,decided_by,decided_at) VALUES(?,?,?,?,?,?,?,?)').run(1, 'driver', 'DR-1', 'عايز يغيّر عربية', 'مرفوض', '2026-12-06T07:00:00Z', 'ops', '2026-12-06T09:30:00Z');

const rep = R.report({});
ok(rep.total === 5, 'إجمالي الطلبات = ٥ (٣ ربط + دعوة + فك ربط)', rep.total);
ok(rep.ok === 2 && rep.no === 2 && rep.wait === 1, 'مقبول ٢ · مرفوض ٢ · مستني ١', { ok: rep.ok, no: rep.no, wait: rep.wait });
ok(rep.approve_pct === 40, 'نسبة القبول ٤٠٪', rep.approve_pct);
ok(rep.avg_hours_to_decide === 4.9, 'متوسط زمن القرار محسوب (٤.٩ ساعة)', rep.avg_hours_to_decide);
ok(rep.by_source.length === 3 && rep.by_source[0].source === 'link', 'التوزيع بالمصدر (ربط/دعوة/فك ربط)', rep.by_source);
const d1 = rep.by_driver.find((d) => d.driver === 'DR-1');
ok(d1 && d1.total === 3 && d1.ok === 1 && d1.no === 2, 'DR-1: ٣ طلبات (١ مقبول، ٢ مرفوض)', d1);
ok(rep.longest_waiting.length === 1 && rep.longest_waiting[0].driver === 'DR-2', 'أطول طلب مستني = DR-2');
ok(rep.by_party.some((p) => p.party === 'P-1' && p.total === 3), 'التجميع على المورد/الوكيل');

const r2 = R.report({ from: '2026-12-04', to: '2026-12-31' });
ok(r2.total === 3, 'فلتر التاريخ: من ٤ ديسمبر = ٣ طلبات', r2.total);
const r3 = R.report({ driver: 'DR-1' });
ok(r3.total === 3, 'فلتر السواق');
ok(R.driverCard('DR-2').wait === 1 && R.driverCard('DR-2').rows.length === 1, 'كارت السواق بيرجّع طلباته');

// ================= المسارات =================
(async () => {
  let sent = null;
  const mk = (u, p, method, url) => ({ p, method: method || 'GET', u, url: { searchParams: new URLSearchParams(url || '') }, res: {}, send: (r, c, b) => { sent = { c, b }; }, readBody: async () => ({ kind: 'document', status: 'verified' }) });
  const admin = { username: 'admin1', role: 'admin' };
  await V.route(mk(admin, ['verification', String(id1)]));
  ok(sent && sent.c === 200 && sent.b.user_id === id1, 'GET /api/verification/:id');
  sent = null;
  await V.route(mk(admin, ['verification', String(id1), 'events'], 'GET', 'kind=phone'));
  ok(sent && sent.b.rows.every((r) => r.kind === 'phone'), 'GET events مع فلتر النوع');
  sent = null;
  await V.route(mk(admin, ['verification', String(id2)], 'POST'));
  ok(sent && sent.b.status === 'verified', 'POST حدث تحقق');
  let blocked = false;
  try { await V.route(mk({ username: 'p1', role: 'portal' }, ['verification', String(id1)])); } catch (e) { blocked = e.status === 403; }
  ok(blocked, 'حساب بوابة مايشوفش سجل التحقق → 403');
  sent = null;
  await R.route(mk(admin, ['driver-requests', 'report']));
  ok(sent && sent.c === 200 && sent.b.total === 5, 'GET /api/driver-requests/report');
  sent = null;
  await R.route(mk(admin, ['driver-requests', 'driver', 'DR-1']));
  ok(sent && sent.b.driver === 'DR-1' && sent.b.total === 3, 'GET /api/driver-requests/driver/:code');
  blocked = false;
  try { await R.route(mk({ username: 'p1', role: 'portal' }, ['driver-requests', 'report'])); } catch (e) { blocked = e.status === 403; }
  ok(blocked, 'تقرير الطلبات مش للبوابة → 403');
  ok(await V.route({ p: ['x'], method: 'GET' }) === false && await R.route({ p: ['x'], method: 'GET' }) === false, 'المسارات التانية بترجّع false');

  console.log('\n' + (fail ? '✗' : '✓') + ' vr10+drv11: ' + pass + ' ناجح، ' + fail + ' فاشل');
  process.exit(fail ? 1 : 0);
})();
