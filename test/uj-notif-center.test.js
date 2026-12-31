'use strict';
// ============================================================================
// UJ-NOTIF-CENTER — مركز إشعارات واحد: فلترة بالنوع · عدّاد لكل نوع · حالة تسليم لكل إشعار
//   node test/uj-notif-center.test.js
// ============================================================================
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + x : '')); } else { pass++; console.log('✓ ' + l); } };
const DIR = path.join(os.homedir(), '.dz-test-notif-center-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }
const D = require(path.join(ROOT, 'db'));
const N = require(path.join(ROOT, 'notify'));
const db = D.db;
const uid = Number(db.prepare("INSERT INTO users(username,name,role,salt,hash,active,phone,created_at) VALUES(?,?,?,?,?,1,?,?)").run('u-c', 'مستخدم', 'operations', 's', 'h', '01000000077', D.now()).lastInsertRowid);

// ٣ أنواع + واحد محبوس (نافذة صمت حوالين الوقت الحالي) + واحد تسليمه ناجح وواحد فاشل
const fmt = (m) => String(Math.floor(((m % 1440) + 1440) % 1440 / 60)).padStart(2, '0') + ':' + String(((m % 60) + 60) % 60).padStart(2, '0');
const cairoMin = (() => { const f = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date()); const m = f.match(/^(\d{1,2}):(\d{2})$/); return +m[1] * 60 + +m[2]; })();
D.setSetting('notif_quiet', { from: fmt(cairoMin - 5), to: fmt(cairoMin + 5), tz: 'Africa/Cairo' });
N.notify([uid], { title: 'نقلة بدأت', body: 'x', url: '/staff/#/operations/OP-1', ref_type: 'trip', ref_code: 'OP-1', tag: 'c1' });
N.notify([uid], { title: 'فاتورة', body: 'x', url: '/staff/#/ledger', ref_type: 'billing', tag: 'c2' });
N.notify([uid], { title: 'مهمة', body: 'x', url: '/staff/#/tasks', ref_type: 'tasks', tag: 'c3' });
N.notify([uid], { title: 'استغاثة', body: 'x', url: '/staff/#/sos/OP-1', ref_type: 'sos', kind: 'sos', tag: 'c4' });
const ids = db.prepare('SELECT id, ref_type, hold_until FROM notifications WHERE user_id=? ORDER BY id').all(uid);
ok(ids.length === 4, 'أربع إشعارات اتسجلت', ids.length);
// نافذة الصمت خلصت على التانيين (تحرير طبيعي) — المهمة تفضل محبوسة، والاستغاثة ما اتحبستش أصلًا
db.prepare('UPDATE notifications SET hold_until=NULL WHERE id IN (?,?)').run(ids[0].id, ids[1].id);
ok(ids[3].hold_until === null, 'الاستغاثة مش محبوسة في الصمت', ids[3].hold_until);
ok(ids[2].hold_until, 'الإشعار العادي اتحبس', ids[2].hold_until);
// سجل تسليم: الأول وصل، التاني فشل
db.prepare('INSERT INTO push_delivery(nid,sub_id,ok,err,at) VALUES(?,?,?,?,?)').run(ids[0].id, 1, 1, null, D.now());
db.prepare('INSERT INTO push_delivery(nid,sub_id,ok,err,at) VALUES(?,?,?,?,?)').run(ids[1].id, 1, 0, '500', D.now());

async function get(qs) {
  let out = null, err = null;
  const ctx = { req: { headers: {}, url: '/api/notify' + (qs || ''), method: 'GET' }, res: {}, p: ['notify'], method: 'GET', u: { id: uid, role: 'operations', username: 'u-c' }, url: new URL('http://local/api/notify' + (qs || '')), send: (r, c, p) => { out = { code: c, payload: p }; return true; }, readBody: async () => ({}), bad: (m) => { const e = new Error(m); e.status = 400; return e; }, forbid: (m) => { const e = new Error(m || 'f'); e.status = 403; return e; }, nf: (m) => { const e = new Error(m || 'nf'); e.status = 404; return e; } };
  try { await N.route(ctx); } catch (e) { err = e; }
  return { out, err };
}

(async () => {
  const all = await get('');
  ok(!all.err && all.out && all.out.payload.items.length === 4, 'المركز بيرجّع كل الإشعارات', all.err && all.err.message);
  const counts = all.out.payload.counts;
  ok(counts.length >= 3, 'عدّاد لكل نوع', JSON.stringify(counts.map((c) => c.t + ':' + c.n)));
  const byT = Object.fromEntries(counts.map((c) => [c.t, c.n]));
  ok(byT.trip === 1 && byT.billing === 1 && byT.tasks === 1, 'العدّاد بيوزّع صح', JSON.stringify(byT));

  const filtered = await get('?type=billing');
  ok(filtered.out.payload.items.length === 1 && filtered.out.payload.items[0].title === 'فاتورة', 'الفلترة بالنوع شغالة', JSON.stringify(filtered.out.payload.items.map((i) => i.title)));

  const items = all.out.payload.items;
  const del = items.find((i) => i.title === 'نقلة بدأت').delivery;
  const failed = items.find((i) => i.title === 'فاتورة').delivery;
  const held = items.find((i) => i.title === 'مهمة').delivery;
  const sos = items.find((i) => i.title === 'استغاثة').delivery;
  ok(del === 'delivered', 'حالة الإشعار اللي وصل = delivered', del);
  ok(failed === 'failed', 'حالة الإشعار اللي فشل = failed', failed);
  ok(held === 'held', 'حالة المحبوس في الصمت = held', held);
  ok(sos === 'in_app', 'الاستغاثة اتسجلت في المركز (مش محبوسة)', sos);
  ok(all.out.payload.items.every((i) => !!i.delivery), 'كل إشعار ليه حالة تسليم', '');
  console.log((fail ? 'FAIL' : 'OK') + ' — ✓' + pass + ' ✗' + fail);
  process.exit(fail ? 1 : 0);
})();
