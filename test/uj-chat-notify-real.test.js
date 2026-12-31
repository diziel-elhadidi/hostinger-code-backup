'use strict';
// ============================================================================
// test/uj-chat-notify-real.test.js — ٢٢ ديسمبر ٢٠٢٦
//   الفحص الحقيقي لمحادثة الرحلة: مش على مستوى notify، لأ على مسار chat.route نفسه.
//   بنركّب رحلة كاملة (operations + سواق + عميل + مستخدمين)، السواق يبعت **رسالتين نصيتين
//   ورا بعض في نفس الساعة**، ونتأكد إن:
//     • العميل عنده **صفّين** في notifications
//     • الـtag بتاع كل صف **مختلف** وفيه رقم الرسالة
//     • الرسالتين متسجلين في trip_chat (الإشعار مايوقفش تسجيل الرسالة)
// التشغيل: node test/uj-chat-notify-real.test.js
// ============================================================================
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + x : '')); } else { pass++; console.log('✓ ' + l); } };

const DIR = path.join(os.homedir(), '.dz-test-chat-real-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

const D = require(path.join(ROOT, 'db'));
const CH = require(path.join(ROOT, 'chat'));
const now = D.now();

const OP = 'OP-CHAT-T1', DRV = 'DRV-CHAT-T1', CL = 'C-CHAT-T1', TRK = 'TRK-CHAT-T1';
D.db.prepare('INSERT INTO drivers(code,name,phone,status,created_at) VALUES(?,?,?,?,?)').run(DRV, 'سواق محادثة', '01000000001', 'نشط', now);
D.db.prepare('INSERT INTO parties(code,name,type,status,created_at) VALUES(?,?,?,?,?)').run(CL, 'عميل محادثة', 'عميل مباشر', 'نشط', now);
try { D.db.prepare('INSERT INTO trucks(code,head_plate,status,created_at) VALUES(?,?,?,?)').run(TRK, 'أ ب ج 1234', 'نشط', now); } catch (e) { }
// العرض هو مصدر عميل النقلة (compute: of_ = off.get(o.offer) ولازم 'تم الاتفاق')
{
  const ocols = D.db.prepare('PRAGMA table_info(offers)').all().map((c) => c.name);
  const orow = { code: 'OF-CHAT-T1', date: now.slice(0, 10), client: CL, from_place: 'القاهرة', to_place: 'أسوان', status: 'تم الاتفاق', created_at: now, created_by: 'qa' };
  const ouse = Object.keys(orow).filter((k) => ocols.includes(k));
  D.db.prepare('INSERT INTO offers(' + ouse.join(',') + ') VALUES(' + ouse.map(() => '?').join(',') + ')').run(...ouse.map((k) => orow[k]));
}
// بنكتب الأعمدة اللي موجودة فعلًا في الجدول (المخطط بيتبني من meta.js)
{
  const cols = D.db.prepare('PRAGMA table_info(operations)').all().map((c) => c.name);
  const row = { code: OP, date: now.slice(0, 10), offer: 'OF-CHAT-T1', client: CL, supplier: null, driver: DRV, truck: TRK, from_place: 'القاهرة', to_place: 'أسوان', status: 'جاري التنفيذ', created_at: now, created_by: 'qa' };
  const use = Object.keys(row).filter((k) => cols.includes(k));
  D.db.prepare('INSERT INTO operations(' + use.join(',') + ') VALUES(' + use.map(() => '?').join(',') + ')').run(...use.map((k) => row[k]));
}

const uDrv = Number(D.db.prepare("INSERT INTO users(username,name,role,salt,hash,active,party,created_at) VALUES(?,?,?,?,?,1,?,?)").run('qa-chat-drv', 'سواق', 'driver', 's', 'h', DRV, now).lastInsertRowid);
const uCl = Number(D.db.prepare("INSERT INTO users(username,name,role,salt,hash,active,party,created_at) VALUES(?,?,?,?,?,1,?,?)").run('qa-chat-cl', 'عميل', 'portal', 's', 'h', CL, now).lastInsertRowid);
const driver = { id: uDrv, username: 'qa-chat-drv', role: 'driver', party: DRV };
const client = { id: uCl, username: 'qa-chat-cl', role: 'portal', party: CL };

const HttpErr = class extends Error { constructor(st, m) { super(m); this.status = st; } };
const bad = (m) => new HttpErr(400, m), forbid = (m = 'غير مسموح') => new HttpErr(403, m), nf = (m = 'غير موجود') => new HttpErr(404, m);
function mkRes() { const r = {}; r.writeHead = (s, h) => { r.status = s; r.headers = h || {}; }; r.end = (b) => { r.body = b; }; r.setHeader = () => { }; return r; }
const send = (res, st, body, h) => { res.writeHead(st, h); res.end(typeof body === 'string' ? body : JSON.stringify(body)); };

async function post(u, body) {
  const res = mkRes();
  const req = { url: '/api/chat/' + OP, socket: { remoteAddress: '10.1.1.1' }, headers: {} };
  let err = null;
  try {
    const handled = await CH.route({ req, res, p: ['chat', OP], method: 'POST', u, send, readBody: async () => (body), bad, nf, forbid });
    if (!handled) err = new Error('not handled');
  } catch (e) { err = e; }
  return { res, err };
}

(async () => {
  const m1 = await post(driver, { body: 'وصلت نقطة التحميل' });
  ok(!m1.err && m1.res.status === 200, 'المسار الحقيقي · السواق بعت الرسالة الأولى (200)', m1.err && m1.err.message);
  const m2 = await post(driver, { body: 'التحميل خلص وفاضل المشوار' });
  ok(!m2.err && m2.res.status === 200, 'المسار الحقيقي · السواق بعت الرسالة الثانية (200)', m2.err && m2.err.message);

  const chats = D.db.prepare('SELECT id,body FROM trip_chat WHERE op=? ORDER BY id').all(OP);
  ok(chats.length === 2, 'المسار الحقيقي · الرسالتين متسجلين في trip_chat', chats.length);

  const notes = D.db.prepare("SELECT id,tag,body FROM notifications WHERE user_id=? ORDER BY id").all(uCl);
  ok(notes.length === 2, 'المسار الحقيقي · العميل عنده إشعارين (رسالة لكل رسالة)', notes.length);
  ok(notes.length === 2 && notes[0].tag !== notes[1].tag, 'المسار الحقيقي · الـtag مختلف بين الرسالتين', notes.map((n) => n.tag).join(' | '));
  const ids = chats.map((c) => c.id);
  ok(notes.length === 2 && ids.every((id) => notes.some((n) => String(n.tag).indexOf('-m' + id) >= 0)), 'المسار الحقيقي · كل tag فيه رقم رسالته', JSON.stringify(notes.map((n) => n.tag)));
  ok(notes.length === 2 && notes.every((n) => String(n.tag).indexOf('tripchat-' + OP) === 0), 'المسار الحقيقي · الـtag مبني على النقلة الصح', notes.map((n) => n.tag).join(' | '));

  // نفس الرسالة لو اتبعتت تاني (نفس الـtag) ما تعملش إشعار تالت
  const NT = require(path.join(ROOT, 'notify'));
  const dup = NT.notify([uCl], { title: 'رسالة جديدة', body: 'تكرار', url: '/', tag: notes[1].tag });
  ok(dup === 0, 'المسار الحقيقي · نفس الحدث مرتين = مفيش إشعار زيادة (منع التكرار شغال)', dup);

  try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) { }
  console.log('\n' + (fail ? 'FAILED' : 'OK') + ' — ✓' + pass + ' ✗' + fail);
  process.exit(fail ? 1 : 0);
})();
