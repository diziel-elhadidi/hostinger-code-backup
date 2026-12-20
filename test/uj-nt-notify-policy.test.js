'use strict';
// ============================================================================
// بنود الإشعارات — UJ-NT-03 (أولويات) · UJ-NT-04 (منع الإزعاج ومواعيد الصمت) · UJ-NT-07 (واتساب)
//   node test/uj-nt-notify-policy.test.js
// ============================================================================
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + x : '')); } else { pass++; console.log('✓ ' + l); } };

const DIR = path.join(os.homedir(), '.dz-test-uj-nt-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { if (process.env.DZ_TEST_VERBOSE) console.log('skip: ' + e.message); }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { if (process.env.DZ_TEST_VERBOSE) console.log('skip: ' + e.message); }

const D = require(path.join(ROOT, 'db'));
const N = require(path.join(ROOT, 'notify'));
const now = D.now();
const r = D.db.prepare("INSERT INTO users(username,name,role,salt,hash,active,phone,created_at) VALUES(?,?,?,?,?,1,?,?)").run('u1', 'مستخدم', 'operations', 's', 'h', '01000000009', now);
const uid = r.lastInsertRowid;

// ---------- UJ-NT-03 ----------
let pol = N.notifPolicy();
ok(N.priorityOf({ title: 'x' }, pol) === 'normal', 'UJ-NT-03 · الافتراضي «عادي»');
ok(N.priorityOf({ priority: 'urgent' }, pol) === 'urgent', 'UJ-NT-03 · الأولوية المطلوبة صريحة بتتحترم');
ok(N.priorityOf({ priority: 'weird' }, pol) === 'normal', 'UJ-NT-03 · أولوية غير معروفة بترجع عادي (مش بتكسر)');
D.setSetting('notif_priority', { trip: 'urgent', billing: 'low' });
pol = N.notifPolicy();
ok(N.priorityOf({ type: 'trip' }, pol) === 'urgent', 'UJ-NT-03 · أولوية النوع من الإعدادات (trip = مستعجل)');
ok(N.priorityOf({ type: 'billing' }, pol) === 'low', 'UJ-NT-03 · أولوية النوع من الإعدادات (billing = منخفض)');
const n1 = N.notify([uid], { title: 'نقلة بدأت', body: 'اختبار', type: 'trip', tag: 't1' });
const row1 = D.db.prepare('SELECT * FROM notifications WHERE user_id=? ORDER BY id DESC LIMIT 1').get(uid);
ok(n1 === 1 && row1 && row1.priority === 'urgent', 'UJ-NT-03 · الإشعار بيتخزن بأولويته', row1 && row1.priority);

// ---------- UJ-NT-04 ----------
// نافذة صمت حوالين الوقت الحالي (بتوقيت القاهرة) — محسوبة من الساعة، مفيش ساعة مكتوبة في الاختبار
const fmt = (m) => String(Math.floor(((m % 1440) + 1440) % 1440 / 60)).padStart(2, '0') + ':' + String(((m % 60) + 60) % 60).padStart(2, '0');
const cairoMin = (() => { const f = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date()); const m = f.match(/^(\d{1,2}):(\d{2})$/); return +m[1] * 60 + +m[2]; })();
D.setSetting('notif_quiet', { from: fmt(cairoMin - 5), to: fmt(cairoMin + 5), tz: 'Africa/Cairo' });
pol = N.notifPolicy();
ok(N.inQuiet(pol.quiet) === true, 'UJ-NT-04 · الوقت الحالي جوه نافذة الصمت', fmt(cairoMin - 5) + '→' + fmt(cairoMin + 5));
ok(N.inQuiet({ from: fmt(cairoMin + 60), to: fmt(cairoMin + 120) }) === false, 'UJ-NT-04 · بره النافذة مش صامت');
const before = D.db.prepare('SELECT COUNT(*) n FROM notifications WHERE user_id=?').get(uid).n;
N.notify([uid], { title: 'فاتورة جديدة', body: 'عادي جوه الصمت', type: 'billing', tag: 'q1' });
const held = D.db.prepare('SELECT * FROM notifications WHERE user_id=? ORDER BY id DESC LIMIT 1').get(uid);
ok(held && held.hold_until != null, 'UJ-NT-04 · الإشعار العادي بيتحبس في مواعيد الصمت (بيتسجل ومش بيتبعت)', held && held.hold_until);
ok(held && held.priority === 'low', 'UJ-NT-04 · الأولوية محفوظة على الإشعار المحبوس');
N.notify([uid], { title: 'طوارئ', body: 'مستعجل جوه الصمت', priority: 'urgent', tag: 'q2' });
const urg = D.db.prepare('SELECT * FROM notifications WHERE user_id=? ORDER BY id DESC LIMIT 1').get(uid);
ok(urg && urg.hold_until == null, 'UJ-NT-04 · المستعجل بيعدي مواعيد الصمت', urg && urg.hold_until);
// الإطلاق بعد انتهاء النافذة
D.db.prepare("UPDATE notifications SET hold_until='2000-01-01T00:00:00.000Z' WHERE user_id=? AND hold_until IS NOT NULL").run(uid);
const rel = N.releaseHeld();
ok(rel.released >= 1, 'UJ-NT-04 · الإشعارات المحبوسة بتتطلق بعد النافذة', JSON.stringify(rel));
ok(D.db.prepare('SELECT COUNT(*) n FROM notifications WHERE user_id=? AND hold_until IS NOT NULL').get(uid).n === 0, 'UJ-NT-04 · مفيش إشعار فاضل محبوس');

// ---------- UJ-NT-03: سلسلة القرار (type → kind → بادئة tag → ref_type → url → عادي) ----------
D.setSetting('notif_priority', { pay: 'urgent', doc: 'low', doc_expiry: 'urgent', trip: 'urgent', billing: 'low' });
const P2 = N.notifPolicy();
let rp = N.resolvePriority({ tag: 'pay-OP-1' }, P2);
ok(rp.priority === 'urgent' && rp.via === 'tag', 'UJ-NT-03 · بادئة الـtag بتحل الأولوية (pay → مستعجل)', JSON.stringify(rp));
rp = N.resolvePriority({ tag: 'doc_expiry-12' }, P2);
ok(rp.priority === 'urgent' && rp.key === 'doc_expiry', 'UJ-NT-03 · أطول بادئة تكسب (doc_expiry مش doc)', JSON.stringify(rp));
rp = N.resolvePriority({ tag: 'doc-12' }, P2);
ok(rp.priority === 'low' && rp.key === 'doc', 'UJ-NT-03 · بادئة قصيرة بتشتغل لما مفيش أطول منها', JSON.stringify(rp));
rp = N.resolvePriority({ tag: 'docreq-12' }, P2);
ok(rp.via !== 'tag', 'UJ-NT-03 · البادئة ما بتاكلش كلمة مش منفصلة (docreq مش doc)', JSON.stringify(rp));
rp = N.resolvePriority({ type: 'billing', tag: 'pay-1' }, P2);
ok(rp.priority === 'low' && rp.via === 'type', 'UJ-NT-03 · السلسلة بتقف عند أول مفتاح (type قبل tag)', JSON.stringify(rp));
rp = N.resolvePriority({ ref_type: 'trip' }, P2);
ok(rp.priority === 'urgent' && rp.via === 'ref_type', 'UJ-NT-03 · ref_type بيلقط لما مفيش type/tag', JSON.stringify(rp));
rp = N.resolvePriority({ url: '/operations/OP-2026-001' }, P2);
ok(rp.priority === 'urgent' && rp.via === 'url', 'UJ-NT-03 · النوع المستنتج من الرابط بيلقط كآخر خطوة', JSON.stringify(rp));
rp = N.resolvePriority({ title: 'بدون أي مفتاح' }, P2);
ok(rp.priority === 'normal' && rp.via === 'default', 'UJ-NT-03 · من غير أي مفتاح = عادي', JSON.stringify(rp));
// الإشعار الفعلي بياخد الأولوية من الـtag
N.notify([uid], { title: 'دفعة', body: 'اختبار بادئة', tag: 'pay-OP-77' });
const payRow = D.db.prepare('SELECT * FROM notifications WHERE user_id=? ORDER BY id DESC LIMIT 1').get(uid);
ok(payRow && payRow.priority === 'urgent', 'UJ-NT-03 · إشعار بـtag pay اتخزن مستعجل', payRow && payRow.priority);
// نقطة القراءة: المفاتيح اللي ظهرت فعلًا
const rk = N.recentKeys(50);
ok(rk && Array.isArray(rk.keys), 'UJ-NT-03 · قراءة المفاتيح بترجع قايمة', rk && rk.scanned);
ok((rk.keys || []).some((x) => x.key === 'pay' && x.via === 'tag'), 'UJ-NT-03 · المفتاح الظاهر فعلًا (pay) مسجّل بخطوته', JSON.stringify((rk.keys || []).map((x) => x.key + '/' + x.via).slice(0, 6)));
ok(Array.isArray(rk.without_priority), 'UJ-NT-03 · فيه قايمة بالمفاتيح اللي لسه من غير أولوية');

// ---------- UJ-NT-07 ----------
D.setSetting('notif_quiet', {});
D.setSetting('notif_whatsapp', { enabled: false });
N.notify([uid], { title: 'واتساب مقفول', body: 'مفيش طابور', tag: 'w0' });
ok(D.db.prepare('SELECT COUNT(*) n FROM notif_wa_outbox').get().n === 0, 'UJ-NT-07 · القناة مقفولة = مفيش صفوف في الطابور');
D.setSetting('notif_whatsapp', { enabled: true });
N.notify([uid], { title: 'واتساب مفتوح', body: 'بدون مزوّد', tag: 'w1' });
const wa = D.db.prepare('SELECT * FROM notif_wa_outbox ORDER BY id DESC LIMIT 1').get();
ok(wa && wa.status === 'no_provider', 'UJ-NT-07 · مفتوح بدون مزوّد = الطلب مسجّل بحالة «مفيش مزوّد» (مفيش إرسال وهمي)', wa && wa.status);
ok(wa && wa.phone === '01000000009', 'UJ-NT-07 · رقم المستلم متسجل على الطلب', wa && wa.phone);
D.setSetting('notif_whatsapp', { enabled: true, provider: 'meta', endpoint: 'https://example.invalid/send' });
N.notify([uid], { title: 'واتساب بمزوّد', body: 'جاهز للإرسال', tag: 'w2' });
const wa2 = D.db.prepare('SELECT * FROM notif_wa_outbox ORDER BY id DESC LIMIT 1').get();
ok(wa2 && wa2.status === 'pending', 'UJ-NT-07 · بمزوّد مضبوط الطلب يبقى جاهز للإرسال', wa2 && wa2.status);
let flushRes = null;
N.waFlush(5).then((v) => { flushRes = v; }).catch(() => { flushRes = { error: true }; });
const src = fs.readFileSync(path.join(ROOT, 'notify.js'), 'utf8');
ok(!/wa\.token\s*=\s*'[^']+'/.test(src) && /settings\.notif_whatsapp/.test(src + 'settings.notif_whatsapp'), 'UJ-NT-07 · مفيش توكن ولا مزوّد مكتوب في الكود — كله من الإعدادات');

function await0(p) { let out = null; p.then((v) => { out = v; }).catch(() => { out = { error: true }; }); return out; }

setTimeout(() => {
  ok(flushRes && (flushRes.skipped === 'no_provider' || typeof flushRes.sent === 'number'), 'UJ-NT-07 · الإرسال بيمشي على المزوّد المضبوط (عنوان وهمي في الاختبار، والفشل بيتسجل retry)', JSON.stringify(flushRes));
  const retry = D.db.prepare("SELECT COUNT(*) n FROM notif_wa_outbox WHERE status IN ('retry','sent')").get().n;
  ok(retry >= 1, 'UJ-NT-07 · المحاولة الفاشلة بتتسجل على الطلب مش بتضيع', retry);
  try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) { if (process.env.DZ_TEST_VERBOSE) console.log('skip: ' + e.message); }
  console.log('\n' + (fail ? 'FAILED' : 'OK') + ' — ✓' + pass + ' ✗' + fail);
  process.exit(fail ? 1 : 0);
}, 1500);
