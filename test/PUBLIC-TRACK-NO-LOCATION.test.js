'use strict';
// ٢٩ ديسمبر ٢٠٢٦ — بند PUBLIC-TRACK-NO-LOCATION:
// صفحة التتبع العامة بتعرض رقم الشحنة والموقع والحالة بس — ممنوع أي بيانات سواق أو عربية،
// واللينك يموت بعد التسوية (مقفلة مالياً). قبل كده الرد كان فيه كارت سائق (اسم أول) ولوحة عربية،
// والنقلة المسوّاة كانت لسه بتفتح بالتوكن القديم.
const fs = require('node:fs');
const path = require('node:path');
const DIR = path.join(require('node:os').homedir(), '.dz-test-tracknoloc');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
const N = require('./_named')('PUBLIC-TRACK-NO-LOCATION');
const D = require('../db'); const PT = require('../pubtrack');
const db = D.db;
try { db.exec('CREATE TABLE IF NOT EXISTS track_points (id INTEGER PRIMARY KEY AUTOINCREMENT, operation TEXT, lat REAL, lng REAL, acc REAL, speed REAL, ts INTEGER)'); } catch (e) { }
for (const c of ['to_place', 'from_place', 'is_test', 'driver', 'truck']) { try { db.exec('ALTER TABLE operations ADD COLUMN ' + c + ' TEXT'); } catch (e) { } }
db.prepare("INSERT INTO drivers(code,name,phone) VALUES('DRV-001','أحمد محمود السيد','01001234567')").run();
db.prepare("INSERT INTO operations(code,status,approval,from_place,to_place,driver,truck) VALUES('OP-T-1','في الطريق','معتمد','القاهرة','أسيوط','DRV-001','ط أ ب 1234')").run();
db.prepare("INSERT INTO operations(code,status,approval,from_place,to_place,driver,truck) VALUES('OP-T-2','مقفلة مالياً','معتمد','القاهرة','أسيوط','DRV-001','ط أ ب 1234')").run();
const no1 = PT.ensureTrackNo('OP-T-1'), no2 = PT.ensureTrackNo('OP-T-2');
db.prepare('INSERT INTO track_points(operation,lat,lng,acc,speed,ts) VALUES(?,?,?,?,?,?)').run('OP-T-1', 27.18, 31.18, 10, 0, Date.now() - 3 * 60000);

const d = PT.payload(no1);
N.ok(!!d, '١) النقلة الجارية لسه بتفتح بالرقم العام');
const keys = Object.keys(d || {});
N.ok(!keys.includes('driver'), '٢) مفيش أي حقل سواق في الرد العام', keys.join(','));
N.ok(!keys.some((k) => /truck|plate|car|vehicle/i.test(k)), '٣) مفيش لوحة ولا بيانات عربية', keys.join(','));
N.ok(!JSON.stringify(d || {}).includes('أحمد') && !JSON.stringify(d || {}).includes('1234'), '٤) اسم السواق ولوحة العربية مش موجودين في نص الرد');
N.ok(d && d.track_no === no1, '٥) رقم الشحنة موجود');
N.ok(d && d.status === 'في الطريق' && !!d.stage, '٦) الحالة والمرحلة موجودين');
N.ok(d && d.last_position && d.last_position.lat != null, '٧) الموقع (آخر نقطة) موجود');
N.ok(Array.isArray(d && d.path) && d.path.length >= 1, '٨) مسار الموقع موجود');
N.ok(d && !('client_name' in d) && !('price' in d), '٩) مفيش بيانات عميل ولا فلوس');

N.ok(PT.payload(no2) === null, '١٠) النقلة اللي اتسوّت ماليًا (مقفلة مالياً) — اللينك مات', String(PT.payload(no2) && PT.payload(no2).status));
const src = fs.readFileSync(path.join(__dirname, '..', 'pubtrack.js'), 'utf8');
N.ok(!/out\.driver\s*=/.test(src), '١١) [بنيوي] pubtrack مابيكتبش out.driver خلاص');
N.ok(!/truck_plate/.test(src), '١٢) [بنيوي] مفيش truck_plate في كود التتبع');
N.ok(/SETTLED_STATES/.test(src), '١٣) [بنيوي] فيه قايمة حالات التسوية اللي بتقفل اللينك');
const pg = PT.page(no1);
N.ok(!/السواق|لوحة|truck_plate/.test(pg), '١٤) صفحة /t/ مابتطبعش بيانات سواق ولا عربية');

(async () => {
  const mk = (p) => { let out = null, code = 200; const res = { setHeader: () => { }, writeHead: (c) => { code = c; }, end: () => { } };
    return { ctx: { req: { url: '/api/public/track/' + p }, res, p: ['public', 'track', p], method: 'GET', ip: '5.5.5.5', send: (r, c, b) => { code = c; out = b; } }, get: () => ({ code, out }) }; };
  let x = mk(no1); await PT.apiRoute(x.ctx);
  N.ok(x.get().code === 200 && x.get().out && x.get().out.track_no === no1, '١٥) /api/public/track بيرد ٢٠٠ للجارية');
  N.ok(x.get().out && !('driver' in x.get().out), '١٦) والرد العام مافيهوش سواق');
  x = mk(no2); await PT.apiRoute(x.ctx);
  N.ok(x.get().code === 404, '١٧) /api/public/track بيرد ٤٠٤ بعد التسوية', String(x.get().code));
  x = mk('DZ0000000000'); await PT.apiRoute(x.ctx);
  N.ok(x.get().code === 404, '١٨) رقم غلط لسه ٤٠٤');
  // السطح التاني: لينك السواق العام /api/track/<token> — كان بيرد من غير أي موقع خالص
  const src2 = fs.readFileSync(path.join(__dirname, '..', 'track.js'), 'utf8');
  N.ok(/const _pubLive = /.test(src2) && /live: _pubLive, path: _pubPath/.test(src2), '١٩) [بنيوي] رد لينك التتبع العام فيه live و path');
  N.ok(!/_pubTrip\.plate/.test(src2) && !/driver_name: \(c\.maps\.drv/.test(src2), '٢٠) [بنيوي] مفيش لوحة ولا اسم سواق في رد اللينك العام');
  N.done();
})();
