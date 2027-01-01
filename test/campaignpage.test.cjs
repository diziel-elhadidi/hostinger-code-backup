'use strict';
// test/campaignpage.test.cjs — UJ-MKT-8: صفحة هبوط لكل حملة
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x ? ' — ' + x : '')); } else { pass++; console.log('ok ' + l); } };
const DIR = path.join(os.homedir(), '.dz-test-cmp-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'X', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { }, install: () => { } } }; } catch (e) { }
const D = require('../db');
const CP = require('../campaignpage');

CP.ensure();
D.db.exec("CREATE TABLE IF NOT EXISTS campaigns (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, name TEXT, audience TEXT, channel TEXT, start_date TEXT, end_date TEXT, notes TEXT, active INTEGER, created_by TEXT, created_at TEXT)");
const mk = (o) => D.db.prepare('INSERT INTO campaigns(code,name,audience,channel,start_date,end_date,notes,active,created_by,created_at) VALUES(?,?,?,?,?,?,?,?,?,?)').run(o.code, o.name, o.audience || 'الكل', o.channel || 'فيسبوك', o.start_date || null, o.end_date || null, o.notes || null, o.active == null ? 1 : o.active, 't', D.now());
mk({ code: 'CMP-001', name: 'عرض ديسمبر للنقل الثقيل', notes: 'خصم على خط القاهرة ← أسيوط', end_date: '2027-01-31' });
mk({ code: 'CMP-002', name: 'حملة موقوفة', active: 0 });
mk({ code: 'CMP-003', name: 'حملة قديمة', end_date: '2020-01-01' });

const c1 = CP.byCode('CMP-001');
ok(!!c1 && c1.live === true, 'الحملة السارية بتقرا');
ok(CP.byCode('CMP-002').live === false, 'الموقوفة مش لايف');
ok(CP.byCode('CMP-003').live === false, 'المنتهية مش لايف');
ok(CP.byCode('CMP-999') === null, 'كود مش موجود = null');
ok(CP.byCode('XX-1') === null, 'كود بصيغة غلط = null');

const html = CP.page('https://diziel.app', c1, { name: 'ديزل' });
ok(html.includes('عرض ديسمبر للنقل الثقيل'), 'اسم الحملة في الصفحة');
ok(html.includes('خصم على خط القاهرة'), 'نص الحملة من بياناتها مش من الكود');
ok(html.includes('utm_campaign=CMP-001') && html.includes('/quote?'), 'الـCTA بيروح لصفحة عرض السعر ومعاه UTM الحملة', (html.match(/\/quote\?[^"]+/) || [''])[0]);
ok(html.includes('31/01/2027'), 'تاريخ الانتهاء dd/mm/yyyy');
ok(!/undefined/.test(html), 'مفيش undefined');
ok(html.includes('noindex'), 'الصفحة مش للفهرسة (حملة مش صفحة دائمة)');

const v0 = CP.views('CMP-001');
const page = CP.handle('https://x', 'CMP-001', { headers: { 'user-agent': 't', referer: 'https://fb.com' } }, { name: 'ديزل' });
ok(!!page && page.includes('عرض ديسمبر'), 'handle بيرجّع صفحة للحملة السارية');
ok(CP.views('CMP-001') === v0 + 1, 'كل فتح بيتسجل', v0 + '→' + CP.views('CMP-001'));
ok(CP.handle('https://x', 'CMP-002', { headers: {} }) === null, 'الحملة الموقوفة مابتفتحش');
ok(CP.handle('https://x', 'CMP-003', { headers: {} }) === null, 'المنتهية مابتفتحش');
ok(CP.handle('https://x', 'NOPE', { headers: {} }) === null, 'كود غلط مابيفتحش');

console.log('\n' + (fail ? 'FAILED' : 'ALL PASS') + ' — ' + pass + ' ok / ' + fail + ' failed');
try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) { }
process.exit(fail ? 1 : 0);
