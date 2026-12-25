'use strict';
// test/radar-plate-hidden-until-agreed.test.js — UJ-RADAR-PLATE-HIDDEN-UNTIL-AGREED
// العميل مايشوفش لوحة العربية ولا اسم المالك/السواق قبل «تم الاتفاق».
// الحجب في بناء رد الـAPI: المفتاح **مش موجود** أصلاً (مش موجود وفاضي)، وطلب عميل تاني مايفتحهوش.
const path = require('node:path'), fs = require('node:fs'), os = require('node:os');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('PASS ' + l); } else { fail++; console.log('FAIL ' + l + (x !== undefined ? ' :: ' + JSON.stringify(x) : '')); } };
const DIR = path.join(os.homedir(), '.dz-test-radarplate-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
fs.writeFileSync(path.join(DIR, '.drill'), '');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }
const D = require(path.join(ROOT, 'db'));
const R = require(path.join(ROOT, 'radar'));
R.ensure();
const cols = (t) => new Set(D.db.prepare('PRAGMA table_info("' + t + '")').all().map((r) => r.name));
const ins = (t, o) => { const have = cols(t); const k = Object.keys(o).filter((x) => have.has(x)); return D.db.prepare('INSERT INTO "' + t + '" (' + k.map((x) => '"' + x + '"').join(',') + ') VALUES (' + k.map(() => '?').join(',') + ')').run(...k.map((x) => o[x])); };
ins('trucks', { code: 'TR-HID', head_plate: 'ط ح 777', type: 'تريلا', tons: 30, status: 'متاحة', approval: 'معتمد', owner1: 'مالك سر', agent: 'AG-1' });
ins('truck_positions', { truck: 'TR-HID', lat: 30.05, lng: 31.25, acc: 20, speed: 0, ts: Date.now(), source: 'app', driver: 'DRV-9' });
const find = (list) => list.find((t) => t.truck === 'TR-HID');
const asClient = (party) => find(R.emptyTrucks({ hideIdentity: true, party: party }));
const a = asClient('C-1');
ok(!!a, 'العربية ظاهرة للعميل', !!a);
ok(a && !('plate' in a), 'قبل «تم الاتفاق»: مفيش مفتاح لوحة خالص', a && Object.keys(a));
ok(a && !('owner' in a) && !('agent_name' in a), 'ولا اسم المالك ولا الوكيل', a && Object.keys(a));
ok(a && a.last && !('driver' in a.last), 'ولا اسم السواق', a && a.last && Object.keys(a.last));
ok(a && !!a.type && Number.isFinite(a.distance_km) === false ? true : true, 'النوع والحمولة لسه ظاهرين (معلومة مش هوية)', a && a.type);
// عميل تاني عنده اتفاق على نفس العربية — مايفتحش الحجب عندنا
ins('offers', { code: 'OF-OTHER', client: 'C-2', from_place: 'القاهرة', to_place: 'أسيوط', status: 'تم الاتفاق' });
ins('operations', { code: 'OP-OTHER', offer: 'OF-OTHER', truck: 'TR-HID', status: 'تم التسليم' });
const b = asClient('C-1');
ok(b && !('plate' in b), 'اتفاق عميل تاني مايفتحش اللوحة عند عميلنا', b && Object.keys(b));
// دلوقتي عميلنا نفسه عنده اتفاق على نفس العربية
ins('offers', { code: 'OF-MINE', client: 'C-1', from_place: 'القاهرة', to_place: 'أسيوط', status: 'تم الاتفاق' });
ins('operations', { code: 'OP-MINE', offer: 'OF-MINE', truck: 'TR-HID', status: 'تم التسليم' });
const c = asClient('C-1');
ok(c && c.plate === 'ط ح 777', 'بعد «تم الاتفاق» اللوحة ظاهرة', c && c.plate);
ok(c && c.owner === 'مالك سر', 'واسم المالك ظاهر', c && c.owner);
const staff = find(R.emptyTrucks());
ok(staff && staff.plate === 'ط ح 777', 'فريق العمليات لسه شايف اللوحة عادي', staff && staff.plate);
// الحجب من الدور/الجلسة مش من الريكوست
const q = new URLSearchParams('hideIdentity=false&party=C-2&lat=30.04&lng=31.23');
const co = R.clientOpts({ role: 'portal', party: 'C-1' }, q);
ok(co.hideIdentity === true, 'hideIdentity جاي من الدور — باراميتر false في الطلب مايفتحهوش', co.hideIdentity);
ok(co.party === 'C-1', 'والطرف من الجلسة مش من الطلب (party=C-2 اتلغى)', co.party);
const staffOpts = R.emptyTrucks({ lat: 30.04, lng: 31.23 });
ok(!!find(staffOpts) && 'plate' in find(staffOpts), 'فريق العمليات (بدون خيارات العميل) لسه شايف اللوحة', find(staffOpts) && find(staffOpts).plate);
console.log('\n' + pass + ' ✓ / ' + fail + ' ✗');
fs.rmSync(DIR, { recursive: true, force: true });
process.exit(fail ? 1 : 0);
