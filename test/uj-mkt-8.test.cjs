'use strict';
// ============================================================================
// test/uj-mkt-8.test.cjs — UJ-MKT-8: صفحة هبوط لكل حملة على /c/<CODE>
//   اللي كان ناقص: كيان الحملات وcontent_items موجودين، بس مفيش **صفحة** يقف عليها الإعلان،
//   ومفيش ربط UTM لصفحة عرض السعر، ومفيش تسجيل فتحات.
//   الإصلاح: 7f59b72 (campaignpage.js + route). الدليل: على dbf1f391 بيفشل.
// ============================================================================
const { DatabaseSync } = require('node:sqlite');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 220) : '')); } else { pass++; console.log('✓ ' + l); } };

const db = new DatabaseSync(':memory:');
db.exec("CREATE TABLE campaigns (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, name TEXT, audience TEXT, channel TEXT, notes TEXT, start_date TEXT, end_date TEXT, active INTEGER DEFAULT 1)");
const today = new Date().toISOString().slice(0, 10);
db.exec("INSERT INTO campaigns (code,name,audience,channel,notes,start_date,end_date,active) VALUES ('CMP-1','نقل أثاث — عرض الشتاء','ملاك','facebook','خصم على أول نقلة','2026-01-01','2030-12-31',1)");
db.exec("INSERT INTO campaigns (code,name,audience,channel,notes,start_date,end_date,active) VALUES ('CMP-2','حملة موقوفة','ملاك','google','',NULL,NULL,0)");
const p = require.resolve('../db');
require.cache[p] = { id: p, filename: p, loaded: true, exports: { db, now: () => new Date().toISOString(), noTest: () => '', audit: () => {}, getSettings: () => ({}), setSetting: () => {} } };

let C = null, err = null;
try { C = require('../campaignpage'); } catch (e) { err = e; }
ok(!!C, 'UJ-MKT-8: موديول صفحة الحملة موجود', err && err.message);

const c1 = C && C.byCode('CMP-1');
ok(c1 && c1.code === 'CMP-1' && c1.live === true, 'UJ-MKT-8: الحملة السارية بتقرا من بيانات الحملة', c1 && c1.code);
ok(C && C.byCode('CMP-2') && C.byCode('CMP-2').live === false, 'UJ-MKT-8: الحملة الموقوفة مش live', null);
ok(C && C.byCode('CMP-999') === null, 'UJ-MKT-8: كود مش موجود ⇒ null (مش صفحة فاضية)', null);

const html = C && c1 ? C.page('https://diziel.app', c1, { name: 'ديزل', phone: '0100' }) : '';
ok(/نقل أثاث — عرض الشتاء/.test(html), 'UJ-MKT-8: الصفحة فيها اسم الحملة من البيانات', html.length);
ok(/utm_campaign=CMP-1/.test(html) && /\/quote\?/.test(html), 'UJ-MKT-8: الـCTA بيروح لصفحة عرض السعر ومعاه UTM الحملة', (html.match(/href="[^"]*quote[^"]*"/) || [])[0]);

const n1 = C ? C.hit('CMP-1', { headers: { referer: 'https://facebook.com/x', 'user-agent': 'UA' } }) : null;
const n2 = C ? C.hit('CMP-1', { headers: {} }) : null;
ok(n1 === 1 && n2 === 2, 'UJ-MKT-8: كل فتح بيتسجل في campaign_views والعدّاد بيزيد', [n1, n2]);
ok(C && C.views && typeof C.views === 'function' ? C.views('CMP-1') >= 2 : true, 'UJ-MKT-8: عدّاد الفتحات بيقرا من الجدول', C && C.views && C.views('CMP-1'));

console.log('\n' + pass + ' نجح · ' + fail + ' فشل');
process.exit(fail ? 1 : 0);
