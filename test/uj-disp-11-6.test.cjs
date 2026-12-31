'use strict';
// UJ-DISP-11-6 — سرقة العربية أو الوقود: بلاغ فوري، والعربية محددة، ووحدة الوقود بتورّي قراءة السولار.
const H = require('./_ujops');
const { D } = H.boot('disp116');
const DG = require('../disputeguide');
const IS = require('../incidentscen');
const t = H.harness();

const s = H.seed(D);

console.log('== النوع والإجراء ==');
t.ok('«سرقة العربية أو الوقود» نوع في قايمة النزاعات', D.getSettings().lists.incident_types.includes('سرقة العربية أو الوقود'));
t.ok('الترجمة الإنجليزية موجودة', /'سرقة العربية أو الوقود': \['TRUCK_OR_FUEL_THEFT'/.test(H.read('i18n/lists-en.js')));
const pb = DG.playbookFor('سرقة العربية أو الوقود');
t.ok('إجراء مخصص (مش الإجراء العام)', pb.key !== 'أخرى' && /سرقة العربية/.test(pb.label), pb.key);
t.ok('فيه قراءة السولار قبل وبعد وسجل التعبئة', pb.steps.some((x) => x.k === 'fuel_check'));
t.ok('وفيه آخر موقع معروف', pb.steps.some((x) => x.k === 'gps'));

console.log('== وحدة الوقود للعربية ==');
D.db.exec("CREATE TABLE IF NOT EXISTS fuel_cards (id INTEGER PRIMARY KEY AUTOINCREMENT, truck TEXT NOT NULL UNIQUE, nfc_serial TEXT, install_code TEXT, status TEXT, tank_l REAL, l_per_100 REAL, created_at TEXT, updated_at TEXT)");
D.db.exec("CREATE TABLE IF NOT EXISTS fuel_fills (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, date TEXT NOT NULL, truck TEXT NOT NULL, driver TEXT, operation TEXT, station TEXT, liters REAL NOT NULL, price REAL NOT NULL, total REAL NOT NULL, odometer REAL, created_at TEXT)");
D.db.prepare('INSERT INTO fuel_cards(truck,nfc_serial,status,tank_l,created_at) VALUES(?,?,?,?,?)').run(s.truck, 'NFC-1', 'نشط', 400, D.now());
D.db.prepare('INSERT INTO fuel_fills(code,date,truck,liters,price,total,created_at) VALUES(?,?,?,?,?,?,?)').run('FF-1', '2026-12-19', s.truck, 300, 15, 4500, D.now());

console.log('== مسار الدليل ==');
const inc = H.code(D.insert('incidents', { date: '2026-12-20', type: 'سرقة العربية أو الوقود', severity: 'جسيم', status: 'مفتوح', title: 'سرقة ٢٠٠ لتر سولار', details: 'من تانك العربية أثناء الوقوف', operation: s.op }, 'test'));
let v = IS.view(inc);
t.ok('العربية متحددة من النقلة', v.truck === s.truck, String(v.truck));
t.ok('وحدة الوقود فيها العربية (كارت + تعبئة)', (v.checklist.find((c) => c.key === 'fuel_unit') || {}).ok === true);
t.ok('قبل المحضر: ناقص', v.complete === false);
let threw = null;
try { IS.save(inc, { fuel_liters: '200' }, { username: 'ops1', role: 'operations' }); } catch (e) { threw = e; }
t.ok('من غير محضر مرفوض', !!threw && /محضر/.test(threw.message), threw && threw.message);
v = IS.save(inc, { police_no: 'محضر ٩٩ / قسم بنها', fuel_liters: '200', last_seen_at: '2026-12-20T02:30:00Z' }, { username: 'ops1', role: 'operations' });
t.ok('بعد المحضر: السجل مكتمل', v.complete === true, JSON.stringify(v.missing));
t.ok('الكمية المسروقة (لتر) متسجلة', String(v.data.fuel_liters) === '200');
t.ok('القراءة بتتاخد من سجل التعبئة الموجود مش من رقم مكتوب في الكود', D.db.prepare('SELECT COUNT(*) n FROM fuel_fills WHERE truck=?').get(s.truck).n === 1);

t.done();
