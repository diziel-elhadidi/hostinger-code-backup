'use strict';
// ============================================================================
// بند الديبوزيت — UJ-DEP-31: إشعار العميل بمبلغ الديبوزيت
//   node test/uj-dep-deposit.test.js
// ============================================================================
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + x : '')); } else { pass++; console.log('✓ ' + l); } };

const DIR = path.join(os.homedir(), '.dz-test-uj-dep-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { if (process.env.DZ_TEST_VERBOSE) console.log('skip: ' + e.message); }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { if (process.env.DZ_TEST_VERBOSE) console.log('skip: ' + e.message); }

const D = require(path.join(ROOT, 'db'));
const DN = require(path.join(ROOT, 'depositnotice'));
const now = D.now();
D.db.prepare('INSERT INTO parties(code,name,type,status,created_at) VALUES(?,?,?,?,?)').run('C-DEP', 'عميل ديبوزيت', 'عميل', 'نشط', now);
D.db.prepare("INSERT INTO offers(code,date,client,from_place,to_place,price,tons,unit,status,currency,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)")
  .run('OP-DEP-1', '2026-12-20', 'C-DEP', 'القاهرة', 'أسوان', 20000, 20, 'طن', 'تم الاتفاق', 'EGP', now);   // الأساس لازم: pricelayer.normalizePrice مابيرجّعش سعر من غير وحدة

// ---------- المبلغ من جدول السداد القائم ----------
const d = DN.depositOf('OP-DEP-1');
ok(d.ok === true && d.amount > 0, 'UJ-DEP-31 · مبلغ الديبوزيت محسوب من جدول السداد', JSON.stringify({ a: d.amount, p: d.pct, t: d.total }));
ok(d.source === 'schedule' || d.source === 'offer_advance', 'UJ-DEP-31 · مصدر المبلغ معروف', d.source);
const sched = d.schedule.find((x) => x.key === 'deposit');
ok(sched && Math.abs(sched.amount - d.amount) < 0.01, 'UJ-DEP-31 · المبلغ = بند العربون في الجدول (مفيش حساب تاني)', sched && sched.amount);
const noOffer = DN.depositOf('OP-NOPE');
ok(noOffer.ok === false && noOffer.code === 'NOT_FOUND', 'UJ-DEP-31 · طلب مش موجود = رسالة واضحة');

// ---------- من غير حساب عميل ----------
let noAcc = DN.notifyFor('OP-DEP-1', { username: 'ops' });
ok(noAcc.ok === false && noAcc.code === 'NO_CLIENT_ACCOUNT', 'UJ-DEP-31 · من غير حساب بوابة للعميل الإشعار بيقول السبب (مش بيتبعت بالصامت)', noAcc.code);

// ---------- بحساب عميل ----------
const u = D.db.prepare("INSERT INTO users(username,name,role,salt,hash,active,party,created_at) VALUES(?,?,?,?,?,1,?,?)").run('cdep', 'عميل', 'portal', 's', 'h', 'C-DEP', now);
const uid = u.lastInsertRowid;
const sent = DN.notifyFor('OP-DEP-1', { username: 'ops' });
ok(sent.ok === true && sent.users >= 1, 'UJ-DEP-31 · الإشعار اتبعت لحساب العميل', JSON.stringify(sent));
const note = D.db.prepare('SELECT * FROM notifications WHERE user_id=? ORDER BY id DESC LIMIT 1').get(uid);
ok(note && note.kind === 'deposit' && note.ref_code === 'OP-DEP-1', 'UJ-DEP-31 · الإشعار مربوط بالطلب', note && (note.kind + '/' + note.ref_code));
ok(note && String(note.body).includes(String(sent.amount)), 'UJ-DEP-31 · نص الإشعار فيه المبلغ', note && note.body);
const again = DN.notifyFor('OP-DEP-1', { username: 'ops' });
ok(again.already === true, 'UJ-DEP-31 · نفس الطلب بنفس المبلغ مابيتكررش');
const cnt = D.db.prepare('SELECT COUNT(*) n FROM deposit_notices WHERE offer=?').get('OP-DEP-1').n;
ok(cnt === 1, 'UJ-DEP-31 · صف واحد للإشعار', cnt);

// ---------- الدورة الدورية ----------
D.db.prepare("INSERT INTO offers(code,date,client,from_place,to_place,price,tons,unit,status,currency,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)")
  .run('OP-DEP-2', '2026-12-20', 'C-DEP', 'القاهرة', 'الأقصر', 15000, 15, 'طن', 'تم الاتفاق', 'EGP', now);
const sw = DN.sweep();
ok(sw.ok === true && sw.scanned >= 1, 'UJ-DEP-31 · الدورة بتلف على الطلبات المؤكدة', JSON.stringify(sw));
const n2 = D.db.prepare("SELECT COUNT(*) n FROM deposit_notices WHERE offer='OP-DEP-2'").get().n;
ok(n2 === 1, 'UJ-DEP-31 · الطلب الجديد اتبعتله إشعار في الدورة');
// ---------- توليد بس، مفيش إرسال آلي (قرار محمد 2026-12-22 — زي payremindtick) ----------
const beforeNotif = D.db.prepare('SELECT COUNT(*) n FROM notifications').get().n;
const sw2 = DN.sweep();
const afterNotif = D.db.prepare('SELECT COUNT(*) n FROM notifications').get().n;
ok(afterNotif === beforeNotif, 'UJ-DEP-31 · الدورة مابتبعتش إشعار آلي — توليد بس', beforeNotif + '→' + afterNotif);
ok(sw2 && sw2.sent === 0 && typeof sw2.generated === 'number', 'UJ-DEP-31 · الدورة بترجّع عدد المولّد مش المرسل', JSON.stringify(sw2));
const draft = D.db.prepare("SELECT * FROM deposit_notices WHERE offer='OP-DEP-2'").get();
ok(draft && Number(draft.users || 0) === 0, 'UJ-DEP-31 · إشعار الدورة مسودة (users=0)', draft && draft.users);
const sentNow = DN.notifyFor('OP-DEP-2', { username: 'ops' });
ok(sentNow.ok === true && sentNow.users >= 1, 'UJ-DEP-31 · الإرسال اليدوي بيبعت المسودة', JSON.stringify(sentNow));
const draft2 = D.db.prepare("SELECT * FROM deposit_notices WHERE offer='OP-DEP-2'").get();
ok(Number(draft2.users || 0) >= 1 && D.db.prepare('SELECT COUNT(*) n FROM deposit_notices WHERE offer=?').get('OP-DEP-2').n === 1,
  'UJ-DEP-31 · الإرسال بيحدّث المسودة مش بيعمل صف تاني', JSON.stringify({ u: draft2.users }));
const lst = DN.listNotices();
ok(lst.some((r) => r.offer === 'OP-DEP-2' && r.sent === true), 'UJ-DEP-31 · القايمة بتفرّق المسودة من المرسل');

// ---------- الجوب متوصّل فعلًا في السيرفر ----------
const SRV = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
ok(/require\('\.\/depositnotice'\)\.start\(\)/.test(SRV), 'UJ-DEP-31 · الجوب متوصّل في startBackground (كان بيتحمّل كسول جوه الراوت، فالدورة عمرها ما اشتغلت)');
const modSrc = fs.readFileSync(path.join(ROOT, 'depositnotice.js'), 'utf8');
const genPart = modSrc.split('function notifyFor')[0];
ok(!/NT\.notify|require\('\.\/notify'\)/.test(genPart), 'UJ-DEP-31 · كود التوليد مابينادي notify خالص');
ok(!/INSERT INTO ledger|MEV\.record/.test(modSrc), 'UJ-DEP-31 · الإشعار مالوش أثر مالي (مفيش قيد ولا حدث فلوس)');
const src = fs.readFileSync(path.join(ROOT, 'depositnotice.js'), 'utf8');
ok(/paysched/.test(src) && !/0\.1\b/.test(src), 'UJ-DEP-31 · النسبة من جدول السداد مش رقم مكتوب في الملف');

try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) { if (process.env.DZ_TEST_VERBOSE) console.log('skip: ' + e.message); }
console.log('\n' + (fail ? 'FAILED' : 'OK') + ' — ✓' + pass + ' ✗' + fail);
process.exit(fail ? 1 : 0);
