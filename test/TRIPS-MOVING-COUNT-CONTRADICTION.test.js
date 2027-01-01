'use strict';
// ============================================================================
// TRIPS-MOVING-COUNT-CONTRADICTION — «١٢ رحلة جارية» في البوابة و«No trips are moving» في التطبيق
//
//   السبب: شاشة التتبع (ويب + تطبيق) كانت بتعرض **اللي بيبعت موقع بس** (`x.live`)،
//   فحساب عنده رحلات جارية ومفيش ولا واحدة بعتت نقطة موقع كان بيشوف شاشة فاضية
//   ورسالة «مفيش رحلات بتتحرك» — بينما قايمة الرحلات بتقول ١٢ جارية. تناقض لصاحب الحساب.
//
//   الحل: `track_state` على كل شحنة (live · stale · no_signal · finished)، وشاشة التتبع
//   بتعرض الجارية كلها؛ الخريطة والقايمة بيفرّقوا بين «بيبعت» و«لسه ما بعتش».
//
// التشغيل: node test/TRIPS-MOVING-COUNT-CONTRADICTION.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
let pass = 0, fail = 0;
const ok = (l, c, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 240) : '')); } else { pass++; console.log('ok ' + l); } };

const DIR = path.join(os.homedir(), '.dz-mvcontradiction');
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
  try {
    const prepare = (e, input) => ({ out: Object.assign({}, input) });
    await PO.route({ req, res, url: new URL('http://x' + url), p, method, u, send, prepare, readBody: async () => ({}), bad: mkE(400, 'bad'), forbid: mkE(403, 'forbid'), nf: mkE(404, 'nf') });
    return { status: res.status, payload: res.payload, error: null };
  } catch (e) { return { status: e.status || 500, payload: null, error: e.message }; }
}

const SP = { id: 702, username: 'mv-owner', role: 'portal', party: 'SP-MV' };

(async () => {
  const t = D.now();
  D.db.prepare('INSERT INTO parties(code,name,type,status,created_at) VALUES(?,?,?,?,?)').run('SP-MV', 'مالك التحريك', 'مورد', 'نشط', t);
  D.db.prepare('INSERT INTO users(id,username,role,party,active,created_at) VALUES(?,?,?,?,?,?)').run(702, 'mv-owner', 'portal', 'SP-MV', 1, t);
  D.db.prepare('INSERT INTO trucks(code,head_plate,type,status,supplier,created_at) VALUES(?,?,?,?,?,?)').run('TRK-MV', 'س ص ع 5566', 'تريلا', 'متاحة', 'SP-MV', t);
  D.db.prepare('INSERT INTO offers(code,date,client,from_place,to_place,status,price,created_at) VALUES(?,?,?,?,?,?,?,?)')
    .run('OF-MV', t.slice(0, 10), 'CL-MV', 'الإسكندرية', 'أسوان', 'تم الاتفاق', 12000, t);
  const mkOp = (code, status, driver) => D.db.prepare('INSERT INTO operations(code,offer,status,start_date,s_rate,s_cur,approval,truck,driver,created_at) VALUES(?,?,?,?,?,?,?,?,?,?)')
    .run(code, 'OF-MV', status, t.slice(0, 10), 12000, 'جنيه', 'معتمد', 'TRK-MV', driver || 'DRV-MV', t);
  // ٣ جارية وواحدة خلصت — ولا واحدة فيهم بعتت موقع (الحالة اللي عملت التناقض)
  mkOp('OP-MV-1', 'في الطريق');
  mkOp('OP-MV-2', 'جاري التنفيذ');
  mkOp('OP-MV-3', 'تم التحميل');
  mkOp('OP-MV-DONE', 'تم التسليم');
  D.bump();

  console.log('== نفس الحساب: الرحلات الجارية كلها موجودة في الرد ==');
  const r = await call(['portal', 'home'], 'GET', SP);
  ok('الرئيسية بترد ٢٠٠', r.status === 200, JSON.stringify({ s: r.status, e: r.error }));
  const ships = (r.payload && r.payload.shipments) || [];
  const by = (code) => ships.find((x) => x.code === code) || null;
  ok('التلات نقلات الجارية موجودة', ['OP-MV-1', 'OP-MV-2', 'OP-MV-3'].every((c) => !!by(c)), JSON.stringify(ships.map((x) => x.code)));
  ok('كل واحدة عليها track_state', ['OP-MV-1', 'OP-MV-2', 'OP-MV-3'].every((c) => by(c) && by(c).track_state), JSON.stringify(ships.map((x) => [x.code, x.track_state])));
  ok('ومفيش نقطة موقع ⇒ no_signal (مش finished ومش مختفية)', ['OP-MV-1', 'OP-MV-2', 'OP-MV-3'].every((c) => by(c) && by(c).track_state === 'no_signal'), JSON.stringify(ships.map((x) => [x.code, x.track_state])));
  ok('مفيش live مخترع', ['OP-MV-1', 'OP-MV-2', 'OP-MV-3'].every((c) => by(c) && !by(c).live), JSON.stringify((by('OP-MV-1') || {}).live));
  ok('المنتهية finished', !!(by('OP-MV-DONE') && by('OP-MV-DONE').track_state === 'finished'), JSON.stringify(by('OP-MV-DONE') && by('OP-MV-DONE').track_state));
  const running = ships.filter((x) => x.track_state && x.track_state !== 'finished');
  ok('عدد الجارية في الرد = ٣ (نفس اللي قايمة الرحلات بتقوله)', running.length === 3, String(running.length));

  console.log('== لما واحدة تبعت موقع، الحالة تتغيّر ==');
  D.db.prepare('INSERT INTO track_points(operation,lat,lng,ts,acc,speed) VALUES(?,?,?,?,?,?)').run('OP-MV-1', 30.6, 31.1, Date.now() - 60000, 8, 55);
  D.bump();
  const r2 = await call(['portal', 'home'], 'GET', SP);
  const s2 = (r2.payload && r2.payload.shipments) || [];
  const g = (code) => s2.find((x) => x.code === code) || null;
  ok('اللي بعتت موقع بقت live', !!(g('OP-MV-1') && g('OP-MV-1').track_state === 'live'), JSON.stringify(g('OP-MV-1') && g('OP-MV-1').track_state));
  ok('وإحداثياتها ظاهرة', !!(g('OP-MV-1') && g('OP-MV-1').live && g('OP-MV-1').live.lat != null), JSON.stringify(g('OP-MV-1') && g('OP-MV-1').live));
  ok('والتانية لسه no_signal', !!(g('OP-MV-2') && g('OP-MV-2').track_state === 'no_signal'), JSON.stringify(g('OP-MV-2') && g('OP-MV-2').track_state));
  ok('والعدد لسه ٣ جارية', s2.filter((x) => x.track_state && x.track_state !== 'finished').length === 3, String(s2.filter((x) => x.track_state && x.track_state !== 'finished').length));

  console.log('== شاشة التتبع في الويب بقت تعرض الجارية كلها ==');
  const APP = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
  const seg = APP.slice(APP.indexOf('async function portalTrack('), APP.indexOf('async function portalTrack(') + 6000);
  ok('القايمة بتفلتر بـ track_state مش بـ live بس', /isRunning/.test(seg) && /track_state\s*!==\s*'finished'/.test(seg), seg.slice(0, 120));
  ok('فيها حالة «لسه ما بعتش موقع»', /لسه ما بعتش موقع/.test(seg), '');
  ok('الخريطة بترسم اللي بيبعت موقع بس', /rows\.filter\(x => x\.live\)/.test(seg), '');
  ok('رسالة الفاضي مبقتش «مفيش شاحنات بتتحرك»', !/لا توجد شاحنات ترسل موقعها الآن/.test(seg), '');

  console.log('\nالنتيجة: ' + pass + ' ✓ / ' + fail + ' ✗');
  if (!pass) { console.log('x صفر فحوص = دليل باطل'); process.exit(1); }
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('FAILED: ' + (e && e.stack || e)); process.exit(1); });
