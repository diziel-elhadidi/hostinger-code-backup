'use strict';
// ============================================================================
// 2684 CLIENT-HOME-TRACKING-SCOPE — التتبع في الشاشة الرئيسية للعميل
//
//   نطاق تلاتة: عربية · طلب · الكل — و**٥ حالات** للتتبع:
//   إشارة حية · إشارة قديمة · مفيش إشارة · لسه ما بدأتش · خلصت.
//
//   قواعد محفوظة: لوحة العربية للعميل بعد «تم الاتفاق» بس · مفيش تليفون سواق ·
//   الحالات بتتحسب من `track.live` ونفس حالة النقلة (مفيش رقم مخترع).
//
// التشغيل: node test/client-home-tracking-2684.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
let pass = 0, fail = 0;
const ok = (l, c, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 240) : '')); } else { pass++; console.log('ok ' + l); } };

const DIR = path.join(os.homedir(), '.dz-g4-trk2684');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'X', assertBoot: () => { }, assert: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

const D = require('../db');
const PO = require('../portal');
const mkE = (c, d) => (m) => { const e = new Error(m || d); e.status = c; throw e; };
async function call(p, method, u, qs) {
  const res = { status: null, payload: null };
  const send = (r, code, payload) => { res.status = code; res.payload = payload; };
  const url = '/api/' + p.join('/') + (qs ? '?' + qs : '');
  const req = { url, method, headers: {}, socket: {} };
  try { const prepare = (e, input) => ({ out: Object.assign({}, input) });
    await PO.route({ req, res, url: new URL('http://x' + url), p, method, u, send, prepare, readBody: async () => ({}), bad: mkE(400, 'bad'), forbid: mkE(403, 'forbid'), nf: mkE(404, 'nf') });
    return { status: res.status, payload: res.payload, error: null };
  } catch (e) { return { status: e.status || 500, payload: null, error: e.message }; }
}
const CL = { id: 601, username: 'trk-a', role: 'portal', party: 'PT-TRK' };

(async () => {
  const t = D.now();
  D.db.prepare('INSERT INTO parties(code,name,type,status,client_class,created_at) VALUES(?,?,?,?,?,?)').run('PT-TRK', 'عميل تتبع', 'عميل مباشر', 'نشط', 'فرد', t);
  D.db.prepare('INSERT INTO users(id,username,role,party,active,created_at) VALUES(?,?,?,?,?,?)').run(601, 'trk-a', 'portal', 'PT-TRK', 1, t);
  D.db.prepare('INSERT INTO trucks(code,head_plate,type,status,created_at) VALUES(?,?,?,?,?)').run('TRK-1', 'أ ب ج 1234', 'تريلا', 'متاحة', t);
  const mkOffer = (code, status) => D.db.prepare('INSERT INTO offers(code,date,client,from_place,to_place,status,price,created_at) VALUES(?,?,?,?,?,?,?,?)')
    .run(code, t.slice(0, 10), 'PT-TRK', 'القاهرة', 'أسيوط', status, 9000, t);
  mkOffer('OF-TRK-1', 'تم الاتفاق');
  mkOffer('OF-TRK-2', 'مرسل للعميل');   // مش متفق ⇒ مفيش لوحة
  const mkOp = (code, offer, status, truck, driver) => D.db.prepare('INSERT INTO operations(code,offer,status,start_date,c_rate,c_cur,approval,truck,driver,created_at) VALUES(?,?,?,?,?,?,?,?,?,?)')
    .run(code, offer, status, t.slice(0, 10), 9000, 'جنيه', 'معتمد', truck || null, driver || null, t);
  mkOp('OP-LIVE', 'OF-TRK-1', 'في الطريق', 'TRK-1', 'DRV-1');       // حية
  mkOp('OP-NOSIG', 'OF-TRK-1', 'في الطريق', 'TRK-1', 'DRV-1');      // مسندة وبلا نقاط ⇒ مفيش إشارة
  mkOp('OP-DONE', 'OF-TRK-1', 'تم التسليم', 'TRK-1', 'DRV-1');      // خلصت
  mkOp('OP-NOSTART', 'OF-TRK-2', 'جاري التنفيذ', null, null);       // لسه ما بدأتش
  // نقطة حديثة للنقلة الحية، ونقطة قديمة للنقلة اللي إشارتها بايتة
  const now = Date.now();
  D.db.prepare('INSERT INTO track_points(operation,lat,lng,ts,acc,speed) VALUES(?,?,?,?,?,?)').run('OP-LIVE', 30.05, 31.2, now - 60000, 10, 60);
  mkOp('OP-STALE', 'OF-TRK-1', 'في الطريق', 'TRK-1', 'DRV-1');
  D.db.prepare('INSERT INTO track_points(operation,lat,lng,ts,acc,speed) VALUES(?,?,?,?,?,?)').run('OP-STALE', 30.10, 31.25, now - 3600000, 10, 0);
  D.bump();

  console.log('== النطاق والـ٥ حالات ==');
  const r = await call(['portal', 'home'], 'GET', CL);
  ok('الرئيسية بترد ٢٠٠', r.status === 200, JSON.stringify({ s: r.status, e: r.error }));
  const tk = r.payload && r.payload.tracking;
  ok('التتبع موجود في الرئيسية', !!tk, JSON.stringify(Object.keys(r.payload || {}).slice(0, 26)));
  ok('التلات نطاقات معروضة', !!(tk && JSON.stringify(tk.scopes) === JSON.stringify(['truck', 'request', 'all'])), JSON.stringify(tk && tk.scopes));
  ok('خمس حالات بالظبط', !!(tk && Array.isArray(tk.states) && tk.states.length === 5), JSON.stringify(tk && tk.states && tk.states.map((s) => s.key)));
  ok('الحالات الخمسة هي المطلوبة', !!(tk && JSON.stringify(tk.states.map((s) => s.key)) === JSON.stringify(['live', 'stale', 'no_signal', 'not_started', 'finished'])), JSON.stringify(tk && tk.states.map((s) => s.key)));
  ok('كل حالة ليها اسم عربي', !!(tk && tk.states.every((s) => s.label && s.label.length > 2)), JSON.stringify(tk && tk.states));
  ok('النطاق الافتراضي «الكل»', !!(tk && tk.scope === 'all'), tk && tk.scope);

  console.log('== الحالات بتتحسب من الواقع ==');
  const by = (code) => (tk.items || []).find((i) => i.code === code) || null;
  ok('نقطة حديثة ⇒ إشارة حية', !!(by('OP-LIVE') && by('OP-LIVE').state === 'live'), JSON.stringify(by('OP-LIVE')));
  ok('نقطة أقدم من ٥ دقايق ⇒ إشارة قديمة', !!(by('OP-STALE') && by('OP-STALE').state === 'stale'), JSON.stringify(by('OP-STALE')));
  ok('مسندة بلا نقاط ⇒ مفيش إشارة', !!(by('OP-NOSIG') && by('OP-NOSIG').state === 'no_signal'), JSON.stringify(by('OP-NOSIG')));
  ok('مش مسندة ⇒ لسه ما بدأتش', !!(by('OP-NOSTART') && by('OP-NOSTART').state === 'not_started'), JSON.stringify(by('OP-NOSTART')));
  ok('تم التسليم ⇒ خلصت', !!(by('OP-DONE') && by('OP-DONE').state === 'finished'), JSON.stringify(by('OP-DONE')));
  ok('العدّادات مطابقة للحالات', !!(tk.counts.live === 1 && tk.counts.stale === 1 && tk.counts.no_signal === 1 && tk.counts.not_started === 1 && tk.counts.finished === 1), JSON.stringify(tk.counts));
  ok('الحية ليها إحداثيات ووقت', !!(by('OP-LIVE') && by('OP-LIVE').lat != null && by('OP-LIVE').lng != null && by('OP-LIVE').at), JSON.stringify(by('OP-LIVE')));

  console.log('== لوحة العربية بعد «تم الاتفاق» بس ==');
  ok('النقلة المتفق عليها ⇒ اللوحة ظاهرة', !!(by('OP-LIVE') && by('OP-LIVE').truck_plate === 'أ ب ج 1234'), JSON.stringify(by('OP-LIVE') && by('OP-LIVE').truck_plate));
  ok('نقلة مش متفق عليها ⇒ مفيش لوحة خالص', !!(by('OP-NOSTART') && !by('OP-NOSTART').truck_plate), JSON.stringify(by('OP-NOSTART') && by('OP-NOSTART').truck_plate));

  console.log('== النطاق بيتغيّر ==');
  const rt = await call(['portal', 'home'], 'GET', CL, 'track_scope=request&track_code=OF-TRK-2');
  const tk2 = rt.payload && rt.payload.tracking;
  ok('نطاق «طلب» بيرجّع نقلات الطلب بس', !!(tk2 && tk2.scope === 'request' && tk2.items.length >= 1 && tk2.items.every((i) => i.offer === 'OF-TRK-2')), JSON.stringify(tk2 && tk2.items.map((i) => i.offer)));
  const rr = await call(['portal', 'home'], 'GET', CL, 'track_scope=truck&track_code=TRK-1');
  const tk3 = rr.payload && rr.payload.tracking;
  ok('نطاق «عربية» بيرجّع نقلات العربية دي بس', !!(tk3 && tk3.scope === 'truck' && tk3.items.length >= 1), JSON.stringify(tk3 && tk3.items.length));
  const rbad = await call(['portal', 'home'], 'GET', CL, 'track_scope=xxx');
  ok('النطاق الغلط بيرجع «الكل»', !!(rbad.payload && rbad.payload.tracking && rbad.payload.tracking.scope === 'all'), JSON.stringify(rbad.payload && rbad.payload.tracking && rbad.payload.tracking.scope));

  console.log('== مفيش تسريب ==');
  const blob = JSON.stringify(tk || {});
  ok('مفيش تليفون سواق', !/driver_phone|driver_mobile/i.test(blob), blob.slice(0, 160));
  ok('مفيش فلوس', !/price|ins_|commission|margin|supplier/i.test(blob), blob.slice(0, 160));

  console.log('\nالنتيجة: ' + pass + ' ✓ / ' + fail + ' ✗');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('FAILED: ' + (e && e.stack || e)); process.exit(1); });
