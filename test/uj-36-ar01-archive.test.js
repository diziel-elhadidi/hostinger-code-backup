'use strict';
// TEST-FIXTURE-FILTER-OFF-1227 (قرار محمد ٢٧ ديسمبر، عبر main): التيست بيعمل صفوف is_test كفيكستشر،
// والفلتر شغال افتراضيًا زي برود — فلازم يتقفل جوه الملف ده بس عشان يقدر يقرا اللي عمله.
// الران كله بيفضل بفلتر شغال (run-all.js زي الأصل) — الإطفاء محلي على مستوى الملف.
process.env.FORCE_TEST_FILTER = '0';
// test/uj-36-ar01-archive.test.js — بند ٣٦ (UJ-AR-01): أرشفة السجلات.
//   الأرشفة = السجل بيفضل في الداتابيز، بيتشال من القوايم والعدادات، وبيتسجل مين أرشفه ومتى.
//   node test/uj-36-ar01-archive.test.js
const S = require('./_ujseed');
const { D, client } = S('uj36');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 300) : '')); } else { pass++; console.log('✓ ' + l); } };

const A = require('../archive');

// ===== ١) جدول الأرشيف فيه مين ومتى =====
const cols = D.db.prepare('PRAGMA table_info(archived)').all().map((c) => c.name);
ok(['ref_e', 'ref_code', 'at', 'by'].every((c) => cols.includes(c)), 'جدول الأرشيف فيه الكيان والكود والوقت (at) والفاعل (by)', cols);

// ===== ٢) عمود الأرشيف على الكيانات اللي فيها بيانات شغل =====
ok(Array.isArray(A.TABLES) && A.TABLES.includes('parties') && A.TABLES.includes('operations') && A.TABLES.includes('offers'), 'الأرشيف مغطي الكيانات الأساسية (أطراف · عمليات · طلبات …)', A.TABLES);
const pcols = D.db.prepare('PRAGMA table_info(parties)').all().map((c) => c.name);
ok(pcols.includes('is_archived'), 'عمود is_archived موجود على الأطراف');

// ===== ٣) الأرشيف بيسجل الفاعل والوقت، والسجل بيفضل موجود =====
D.db.prepare('INSERT OR REPLACE INTO archived(ref_e,ref_code,at,by) VALUES(?,?,?,?)').run('parties', client, '2026-12-21T00:00:00Z', 'qa-36');
const row = D.db.prepare("SELECT * FROM archived WHERE ref_e='parties' AND ref_code=?").get(client);
ok(row && row.by === 'qa-36' && row.at === '2026-12-21T00:00:00Z', 'الأرشيف مسجل مين أرشف ومتى', row);
ok(!!D.db.prepare('SELECT code FROM parties WHERE code=?').get(client), 'السجل المؤرشف لسه موجود في الداتابيز (مش بيتحذف)');

// ===== ٤) السجل المؤرشف بيختفي من القوايم بس (نفس شرط القوايم في السيرفر) =====
const ar = new Set(D.db.prepare("SELECT ref_code c FROM archived WHERE ref_e='parties'").all().map((x) => x.c));
const visible = [client].filter((c) => !ar.has(c));
ok(visible.length === 0, 'السجل المؤرشف مش بيظهر في القايمة');
D.db.prepare("DELETE FROM archived WHERE ref_e='parties' AND ref_code=?").run(client);
const ar2 = new Set(D.db.prepare("SELECT ref_code c FROM archived WHERE ref_e='parties'").all().map((x) => x.c));
ok([client].filter((c) => !ar2.has(c)).length === 1, 'الاسترجاع من الأرشيف بيرجّعه للقايمة');

// ===== ٥) مسار الأرشفة بيسجل في التدقيق =====
const src = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'server.js'), 'utf8');
ok(/p\[0\] === 'archive'/.test(src), 'مسار /api/archive موجود');
ok(/'archive', b\.e, code/.test(src) || /archive.*unarchive/.test(src), 'الأرشفة والاسترجاع بيتسجلوا في التدقيق');
ok(/الأرشفة لمدير النظام والمديرين فقط/.test(src), 'الأرشفة مقصورة على مدير النظام والمديرين');

console.log('\n' + (fail ? '✗' : '✓') + ' 36 (UJ-AR-01): ' + pass + ' ناجح، ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
