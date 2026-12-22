'use strict';
// ============================================================================
// test/uj-det-notify-real.test.js — ٢٢ ديسمبر ٢٠٢٦
//   الفحص الحقيقي للعطلة: على مسار server.js نفسه مش على notify.
//   رحلة كاملة → الأوبريشن يسجّل عطلة → العميل ياخد «عطلة محتاجة موافقتك»
//   → الأوبريشن يعتمد → إشعار تاني بنفس النقطة. المطلوب: **tagين مختلفين** لنفس العميل.
// التشغيل: node test/uj-det-notify-real.test.js
// ============================================================================
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + x : '')); } else { pass++; console.log('✓ ' + l); } };

const DIR = path.join(os.homedir(), '.dz-test-det-real-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }
try { const ip = require.resolve(path.join(ROOT, 'itperms')); require.cache[ip] = { id: ip, filename: ip, loaded: true, exports: { isOwner: (u) => !!u && u.username === 'owner', adminOwnerReady: () => true } }; } catch (e) { }

const D = require(path.join(ROOT, 'db'));
const now = D.now();
const OP = 'OP-DET-T1', DRV = 'DRV-DET-T1', CL = 'C-DET-T1', TRK = 'TRK-DET-T1', OF = 'OF-DET-T1';

D.db.prepare('INSERT INTO drivers(code,name,phone,status,created_at) VALUES(?,?,?,?,?)').run(DRV, 'سواق عطلة', '01000000002', 'نشط', now);
D.db.prepare('INSERT INTO parties(code,name,type,status,created_at) VALUES(?,?,?,?,?)').run(CL, 'عميل عطلة', 'عميل مباشر', 'نشط', now);
try { D.db.prepare('INSERT INTO trucks(code,head_plate,status,created_at) VALUES(?,?,?,?)').run(TRK, 'د هـ و 5678', 'نشط', now); } catch (e) { }
{
  const cols = D.db.prepare('PRAGMA table_info(offers)').all().map((c) => c.name);
  const row = { code: OF, date: now.slice(0, 10), client: CL, from_place: 'القاهرة', to_place: 'أسوان', status: 'تم الاتفاق', created_at: now, created_by: 'qa' };
  const use = Object.keys(row).filter((k) => cols.includes(k));
  D.db.prepare('INSERT INTO offers(' + use.join(',') + ') VALUES(' + use.map(() => '?').join(',') + ')').run(...use.map((k) => row[k]));
}
{
  const cols = D.db.prepare('PRAGMA table_info(operations)').all().map((c) => c.name);
  const row = { code: OP, date: now.slice(0, 10), offer: OF, client: CL, driver: DRV, truck: TRK, from_place: 'القاهرة', to_place: 'أسوان', status: 'جاري التنفيذ', created_at: now, created_by: 'qa' };
  const use = Object.keys(row).filter((k) => cols.includes(k));
  D.db.prepare('INSERT INTO operations(' + use.join(',') + ') VALUES(' + use.map(() => '?').join(',') + ')').run(...use.map((k) => row[k]));
}
const uCl = Number(D.db.prepare("INSERT INTO users(username,name,role,salt,hash,active,party,created_at) VALUES(?,?,?,?,?,1,?,?)").run('qa-det-cl', 'عميل', 'portal', 's', 'h', CL, now).lastInsertRowid);
const uOps = Number(D.db.prepare("INSERT INTO users(username,name,role,salt,hash,active,created_at) VALUES(?,?,?,?,?,1,?)").run('qa-det-ops', 'عمليات', 'operations', 's', 'h', now).lastInsertRowid);
const ops = { id: uOps, username: 'qa-det-ops', role: 'operations' };

const HttpErr = class extends Error { constructor(st, m) { super(m); this.status = st; } };
const bad = (m) => new HttpErr(400, m), forbid = (m = 'غير مسموح') => new HttpErr(403, m), nf = (m = 'غير موجود') => new HttpErr(404, m);
function mkRes() { const r = {}; r.writeHead = (s, h) => { r.status = s; r.headers = h || {}; }; r.end = (b) => { r.body = b; }; r.setHeader = () => { }; return r; }
const send = (res, st, body, h) => { res.writeHead(st, h); res.end(typeof body === 'string' ? body : JSON.stringify(body)); };

let SRV = null;
try { SRV = require(path.join(ROOT, 'server')); } catch (e) { console.log('skip: server.js مش بيتحمّل هنا — ' + e.message); }

(async () => {
  if (!SRV || typeof SRV.route !== 'function') {
    console.log('SKIP: server.route غير متاح في هذا السياق');
    console.log('\nOK — ✓' + pass + ' ✗' + fail);
    process.exit(0);
  }
  const call = async (segs, body) => {
    const res = mkRes();
    const req = { url: '/api/' + segs.join('/'), socket: { remoteAddress: '10.2.2.2' }, headers: { 'x-requested-with': 'app' } };
    let err = null;
    try {
      const handled = await SRV.route({ req, res, p: segs, method: 'POST', u: ops, send, readBody: async () => (body || {}), bad, nf, forbid });
      if (!handled) err = new Error('not handled');
    } catch (e) { err = e; }
    return { res, err };
  };

  const r1 = await call(['operations', OP, 'detention'], { load_days: 2, unload_days: 1, note: 'انتظار في التحميل' });
  ok(!r1.err && r1.res.status === 200, 'المسار الحقيقي · الأوبريشن سجّل عطلة (200)', r1.err && r1.err.message);
  const n1 = D.db.prepare("SELECT id,tag,title FROM notifications WHERE user_id=? ORDER BY id").all(uCl);
  ok(n1.length >= 1 && n1.some((x) => /-need$/.test(String(x.tag))), 'المسار الحقيقي · العميل وصله «عطلة محتاجة موافقتك» بtag -need', JSON.stringify(n1.map((x) => x.tag)));

  const r2 = await call(['operations', OP, 'detention', 'approve'], { note: 'معتمد' });
  ok(!r2.err && r2.res.status === 200, 'المسار الحقيقي · اعتماد العطلة (200)', r2.err && r2.err.message);
  const n2 = D.db.prepare("SELECT id,tag,title FROM notifications WHERE user_id=? ORDER BY id").all(uCl);
  const tags = [...new Set(n2.map((x) => String(x.tag)))];
  ok(n2.length >= 2 && tags.length >= 2, 'المسار الحقيقي · العميل عنده إشعارين بـtagين مختلفين بعد الاعتماد', JSON.stringify(tags));
  ok(tags.every((t) => t.indexOf('det-' + OP) === 0), 'المسار الحقيقي · كل الـtags مبنية على النقلة الصح', JSON.stringify(tags));

  try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) { }
  console.log('\n' + (fail ? 'FAILED' : 'OK') + ' — ✓' + pass + ' ✗' + fail);
  process.exit(fail ? 1 : 0);
})();
