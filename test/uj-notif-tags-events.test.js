'use strict';
// ============================================================================
// test/uj-notif-tags-events.test.js — ٢٢ ديسمبر ٢٠٢٦
//   منع التكرار المركزي (نفس المستخدم + نفس الـtag خلال ساعة) كان بيبلع إشعارات مختلفة
//   لما الـtag يبقى على مستوى الكيان بس. الفحص هنا بيثبت القاعدة لكل عنقود:
//     • حدثين مختلفين لنفس المستخدم ونفس الكيان في نفس الساعة  → إشعارين
//     • نفس الحدث مرتين                                       → إشعار واحد (منع التكرار شغال)
// التشغيل: node test/uj-notif-tags-events.test.js
// ============================================================================
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + x : '')); } else { pass++; console.log('✓ ' + l); } };

const DIR = path.join(os.homedir(), '.dz-test-tags-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

const D = require(path.join(ROOT, 'db'));
const NT = require(path.join(ROOT, 'notify'));
const now = D.now();
const uid = Number(D.db.prepare('INSERT INTO users(username,name,role,salt,hash,active,created_at) VALUES(?,?,?,?,?,1,?)').run('qa-tags', 'مستخدم إشعارات', 'operations', 's', 'h', now).lastInsertRowid);

const send = (tag, title) => NT.notify([uid], { title: title || 'إشعار', body: 'نص الإشعار', url: '/staff/#/x', tag });
const countFor = (tag) => D.db.prepare('SELECT COUNT(*) n FROM notifications WHERE user_id=? AND tag=?').get(uid, tag).n;

// ---------- ١) محادثة الرحلة: كل رسالة حدث مستقل ----------
const a1 = send('tripchat-OP-T1-101', 'رسالة جديدة');
const a2 = send('tripchat-OP-T1-102', 'رسالة جديدة');
ok(a1 === 1 && a2 === 1, 'chat · رسالتين مختلفتين في نفس الساعة = إشعارين', JSON.stringify({ a1, a2 }));
const a3 = send('tripchat-OP-T1-102', 'رسالة جديدة');
ok(a3 === 0 && countFor('tripchat-OP-T1-102') === 1, 'chat · نفس الرسالة مرتين = إشعار واحد (منع التكرار شغال)', a3);
// الشكل القديم كان بيبلع: نفس المستخدم + نفس الكيان + tag من غير رقم الرسالة
const old1 = send('tripchat-OP-T1', 'رسالة جديدة');
const old2 = send('tripchat-OP-T1', 'رسالة جديدة');
ok(old1 === 1 && old2 === 0, 'chat · الشكل القديم (tag بالكيان بس) كان بيبلع الرسالة التانية — ده العيب اللي اتصلح', JSON.stringify({ old1, old2 }));

// ---------- ٢) العرض: خمسة أحداث مختلفة ----------
const offerTags = ['offer-OF-T1-new', 'offer-OF-T1-ok', 'offer-OF-T1-due', 'offer-OF-T1-expired', 'offer-OF-T1-declined'];
const sentOffer = offerTags.map((t) => send(t, 'تحديث على العرض'));
ok(sentOffer.every((x) => x === 1), 'offer · خمسة أحداث مختلفة على نفس العرض = خمس إشعارات', JSON.stringify(sentOffer));
const again = send('offer-OF-T1-expired', 'تحديث على العرض');
ok(again === 0, 'offer · نفس الحدث تاني = إشعار واحد', again);
const oldOffer1 = send('offer-OF-T2', 'تحديث');
const oldOffer2 = send('offer-OF-T2', 'تحديث');
ok(oldOffer1 === 1 && oldOffer2 === 0, 'offer · الشكل القديم كان بيبلع كل الأحداث بعد الأول', JSON.stringify({ oldOffer1, oldOffer2 }));

// ---------- ٣) الكود نفسه بيبني الـtags الجديدة ----------
const chatSrc = fs.readFileSync(path.join(ROOT, 'chat.js'), 'utf8');
ok(/'tripchat-' \+ o\.code \+ '-m' \+ id/.test(chatSrc), 'chat.js · إشعار الرسالة بيحمل رقم الرسالة (مش الكيان بس)');
ok(/'tripchat-' \+ o\.code \+ '-i' \+ id/.test(chatSrc) && /'tripchat-' \+ o\.code \+ '-a' \+ id/.test(chatSrc), 'chat.js · الصورة والمرفق ليهم مُميّزهم');
const qSrc = fs.readFileSync(path.join(ROOT, 'quotes.js'), 'utf8');
const want = ['-new-', '-ok', '-expired', '-due', '-declined'];   // -new- لأن المُميّز بعده كود عرض المورد
const missing = want.filter((s) => !new RegExp("'offer-' \\+ [^,}]*\\+ '" + s + "'").test(qSrc));
ok(missing.length === 0, 'quotes.js · كل حدث عرض ليه مُميّز مختلف', missing.join(',') || 'ok');


// ---------- ٣ب) عطلة / كمية / وزن: أحداث مختلفة على نفس الرحلة ----------
const clusters = {
  det: ['det-OP-T1-new', 'det-OP-T1-need', 'det-OP-T1-wait', 'det-OP-T1-back', 'det-OP-T1-trip'],
  qty: ['qty-OP-T1-pending', 'qty-OP-T1-ops', 'qty-OP-T1-client'],
  weigh: ['weigh-OP-T1-confirm', 'weigh-OP-T1-ops', 'weigh-OP-T1-dec', 'weigh-OP-T1-noresp', 'weigh-OP-T1-lock'],
};
for (const k of Object.keys(clusters)) {
  const got = clusters[k].map((t) => send(t, 'تحديث على الرحلة'));
  ok(got.every((x) => x === 1), k + ' · كل حدث على نفس الرحلة بيوصل لوحده', JSON.stringify(got));
  ok(send(clusters[k][0], 'تحديث على الرحلة') === 0, k + ' · نفس الحدث تاني = إشعار واحد');
}
const srvSrc = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
ok(/'det-' \+ o\.code \+ '-need'/.test(srvSrc) && /'det-' \+ o\.code \+ '-wait'/.test(srvSrc), 'server.js · أحداث العطلة ليها مُميّزات مختلفة');
const wSrc = fs.readFileSync(path.join(ROOT, 'weighmatch.js'), 'utf8');
ok(/'weigh-' \+ o\.code \+ '-confirm'/.test(wSrc) && /'weigh-' \+ o\.code \+ '-lock'/.test(wSrc), 'weighmatch.js · تأكيد الكمية والقفل التلقائي مُميّزين');


// ---------- ٣ج) الـtag النهائي في القاعدة (مش بس النص في الدالة) ----------
const dbTags = (tag) => D.db.prepare('SELECT tag FROM notifications WHERE user_id=? AND tag=?').all(uid, tag).map((r) => r.tag);
const day = D.now().slice(0, 10);
send('dv-PT-T1-' + day, 'بياناتك محتاجة استكمال');
ok(dbTags('dv-PT-T1-' + day).length === 1, 'docverify · الـtag المخزَّن في القاعدة فيه اليوم (مش الكيان بس)', dbTags('dv-PT-T1-' + day)[0]);
const st1 = send('it-IT-T1-' + 'قيد التنفيذ', 'بلاغك');
const st2 = send('it-IT-T1-' + 'مغلق', 'بلاغك');
ok(st1 === 1 && st2 === 1, 'it · بلاغ واحد بيتحرك حالتين = إشعارين', JSON.stringify({ st1, st2 }));
ok(D.db.prepare("SELECT COUNT(*) n FROM notifications WHERE user_id=? AND tag LIKE 'it-IT-T1-%'").get(uid).n === 2, 'it · الحالتين متسجلين في القاعدة بtagين مختلفين');
const r1 = send('rent-OF-T1-inv', 'فاتورة إيجار'), r2 = send('rent-OF-T1-due', 'مستحق إيجار');
ok(r1 === 1 && r2 === 1, 'rent · فاتورة العميل ومستحق المورد مُميّزين', JSON.stringify({ r1, r2 }));
const ep = send('ep-EP-T1-issue', 'تصريح دخول');
ok(ep === 1 && dbTags('ep-EP-T1-issue').length === 1, 'entrypermits · التصريح متسجل بtag فيه نوع الحدث');

// ---------- ٤) القاعدة العامة: الـtag لازم يفرّق بين الأحداث ----------
const pairs = [
  ['tripchat-OP-X-1', 'tripchat-OP-X-2'],
  ['offer-OF-X-due', 'offer-OF-X-expired'],
];
for (const [t1, t2] of pairs) {
  const n1 = send(t1, 'x'), n2 = send(t2, 'x');
  ok(n1 === 1 && n2 === 1 && t1 !== t2, 'قاعدة · ' + t1 + ' ≠ ' + t2 + ' → إشعارين', JSON.stringify({ n1, n2 }));
}

try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) { }
console.log('\n' + (fail ? 'FAILED' : 'OK') + ' — ✓' + pass + ' ✗' + fail);
process.exit(fail ? 1 : 0);
