'use strict';
// test/notiftypes.test.cjs — UJ-NT-02: قائمة أنواع الإشعارات
const { DatabaseSync } = require('node:sqlite');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else { pass++; console.log('✓ ' + l); } };
const eq = (g, w, l) => ok(String(g) === String(w), l, `متوقع ${w} · طلع ${g}`);

const DIR = path.join(os.homedir(), '.dz-test-ntt-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
for (const [m, ex] of [['envguard', { ROOTS: {}, TEST_ALLOW_ENV: 'X', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) }], ['procsafe', { alert: () => { }, note: () => { }, warn: () => { }, install: () => { } }]]) {
  try { const p = require.resolve('../' + m); require.cache[p] = { id: p, filename: p, loaded: true, exports: ex }; } catch (e) { }
}
const D = require('../db');
const NT = require('../notiftypes');

// ١) السجل نفسه سليم ومتطابق مع كود الإرسال
const a = NT.audit();
ok(a.ok, 'كل المُرسِلين في notify.js ليهم نوع في السجل', JSON.stringify(a));
eq(a.dup.length, 0, 'مفيش مفتاح مكرر');
eq(a.no_cat.length, 0, 'كل نوع تحت تصنيف موجود');
ok(NT.SENDERS.length >= 20, 'القايمة فيها ٢٠ مُرسِل أو أكتر', NT.SENDERS.length);
ok(NT.SENDERS.every((t) => t.ar && t.en), 'كل مُرسِل عربي وإنجليزي');
ok(NT.SENDERS.every((t) => /\.js:\d+$/.test(t.src)), 'كل مُرسِل معاه مكانه في الكود (file:line)');
ok(NT.SENDERS.every((t) => t.who), 'وكل مُرسِل معروف مين بيستقبله');
ok(a.types.length >= 5, 'المفاتيح هي اللي الكود بيبعتها فعلًا في type', a.types.join(','));
ok(a.untyped.length > 0, 'وفي مُرسِلين مابيبعتوش نوع خالص — ده اللي البند بيسأل عنه', a.untyped.length + ' مُرسِل');
eq(NT.CATS.length, 5, '٥ تصنيفات (٤ من EVENTS + المهام)');
ok(NT.SENDERS.every((t) => !t.type || /^[a-z_0-9]+$/.test(t.type)), 'مفيش مفتاح مخترع بصيغة غريبة');
ok(NT.CATS.filter((c) => ['offers', 'trip', 'billing', 'account'].includes(c.key)).length === 4, 'التصنيفات الأربعة الأصلية موجودة زي ما هي');

// ٢) القايمة بتحسب اللي اتبعت فعلًا من جدول الإشعارات
D.db.exec("CREATE TABLE IF NOT EXISTS notifications(id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, title TEXT, body TEXT, title_en TEXT, body_en TEXT, url TEXT, tag TEXT, at TEXT, kind TEXT, ref_type TEXT, ref_code TEXT, read_at TEXT)");
const ins = D.db.prepare('INSERT INTO notifications(user_id,title,body,at,kind) VALUES(?,?,?,?,?)');
const now = new Date().toISOString();
for (let i = 0; i < 3; i++) ins.run(1, 'حادث', 'حادث مفتوح', now, 'incident');
ins.run(1, 'عهدة', 'عهدة', now, 'custodyFlow');
ins.run(1, 'قديم', 'قديم', new Date(Date.now() - 90 * 864e5).toISOString(), 'incident');
ins.run(1, 'مجهول', 'مجهول', now, 'some_old_type');

const L = NT.list({ days: 30 });
eq(L.total, NT.SENDERS.length, 'القايمة بترجّع كل المُرسِلين');
eq(L.typed + L.untyped, L.total, 'كل مُرسِل إما بنوع أو من غيره — مفيش حالة تالتة');
const inc = L.items.find((i) => i.sender === 'incident');
eq(inc.sent, 3, 'عدّاد الحادث = ٣ في آخر ٣٠ يوم (القديم مش محسوب)');
ok(inc.last_at, 'ومعاه آخر مرة اتبعت');
eq(L.items.find((i) => i.sender === 'rentFlow').sent, 0, 'مُرسِل مابعتش خالص = صفر مش فراغ');
eq(L.unknown.length, 1, 'نوع مش في السجل بيتحسب «مجهول» — دليل إن السجل ناقص', JSON.stringify(L.unknown));
eq(L.unknown[0].kind, 'some_old_type', 'وبيظهر باسمه');
ok(L.cats.reduce((s, c) => s + c.senders, 0) === NT.SENDERS.length, 'كل المُرسِلين متوزعين على التصنيفات');

// ٣) قراءة بس: مفيش أي كتابة في جداول الفلوس ولا في الإشعارات
const count = (t) => { try { return D.db.prepare('SELECT COUNT(*) c FROM ' + t).get().c; } catch (e) { return 'no-table'; } };
const before = ['notifications', 'notif_prefs', 'ledger', 'client_credits'].map(count).join('|');
NT.list({ days: 7 }); NT.audit(); NT.list({});
eq(['notifications', 'notif_prefs', 'ledger', 'client_credits'].map(count).join('|'), before, 'القايمة قراءة بس — مفيش صف اتكتب في الإشعارات ولا في أي جدول فلوس');

// ٤) المسار: الإدارة بس
const mk = (role) => { const o = { u: role ? { role, username: 'x' } : null }; o.res = o; o.send = (r, code, body) => { o.code = code; o.body = body; }; o.url = new URL('http://x/notiftypes/list'); o.p = ['notiftypes', 'list']; o.method = 'GET'; o.forbid = (m) => Object.assign(new Error(m), { status: 403 }); o.nf = () => Object.assign(new Error('nf'), { status: 404 }); return o; };
(async () => {
  let r = mk('admin'); ok(await NT.route(r) === true && r.code === 200 && r.body.items, 'الأدمن بيشوف القايمة');
  r = mk('operations'); ok(await NT.route(r) === true, 'التشغيل بيشوف القايمة');
  r = mk('driver'); let threw = 0; try { await NT.route(r); } catch (e) { threw = e.status; }
  eq(threw, 403, 'السواق ممنوع');
  r = mk(null); threw = 0; try { await NT.route(r); } catch (e) { threw = e.status; }
  eq(threw, 403, 'من غير دخول ممنوع');
  r = mk('admin'); r.p = ['notiftypes', 'audit']; ok(await NT.route(r) === true && r.body.ok === true, 'مسار الفحص بيرجّع السجل سليم');
  console.log('\n' + (fail ? 'FAILED' : 'ALL PASS') + ' — ' + pass + ' ok / ' + fail + ' failed');
  try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) { }
  process.exit(fail ? 1 : 0);
})();
