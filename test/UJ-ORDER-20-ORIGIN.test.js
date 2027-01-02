'use strict';
// UJ-ORDER-20 — مصدر الطلب (وكيل / مالك / عميل / تشغيل) على شاشة العمليات.
// البند مش كتابة: requester_role بيتكتب من orgteam.js:stampRequester. الناقص هو التصنيف والعرض.
const fs = require('node:fs'); const path = require('node:path');
let PASS = 0; const FAILS = [];
const ok = (c, l, x) => { if (c) { PASS++; console.log('✓ ' + l); } else { FAILS.push(l); console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
const R = path.join(__dirname, '..');
const of = fs.readFileSync(path.join(R, 'orderflow.js'), 'utf8');
const ui = fs.readFileSync(path.join(R, 'public', 'orderflow.js'), 'utf8');

// بناخد الدالة المنشورة نفسها من الملف ونشغّلها — مش نسخة مكتوبة في التيست
const start = of.indexOf('const ORIGIN_ROLES');
const end = of.indexOf('function brief(r, extra) {');
const src = start >= 0 && end > start ? of.slice(start, end) : '';
let originOf = () => ({ key: 'MISSING' });
if (src) { originOf = new Function(src + '\nreturn originOf;')(); }

console.log('\n=== ١) القاعدة واحدة في مكان واحد');
ok(/const ORIGIN_ROLES/.test(of), 'ORIGIN_ROLES + originOf في orderflow.js');
ok((of.match(/function originOf\(/g) || []).length === 1, 'نسخة واحدة بس من originOf');
ok(/origin: originOf\(r\)/.test(of), 'brief بيحط origin على صف الطابور');
ok(/originOf \}/.test(of) || /originOf\s*\}/.test(of), 'originOf متصدّرة من الموديول');

console.log('\n=== ٢) المصدر الحقيقي: requester_role');
ok(JSON.stringify(originOf({ requester_role: 'agent' })) === JSON.stringify({ key: 'agent', label: 'وكيل', from: 'requester_role', party: null }), "requester_role='agent' ⇒ وكيل", originOf({ requester_role: 'agent' }));
ok(originOf({ requester_role: 'owner' }).label === 'مالك', "requester_role='owner' ⇒ مالك");
ok(originOf({ requester_role: 'client' }).label === 'عميل', "requester_role='client' ⇒ عميل");
ok(originOf({ requester_role: 'agent', requester_party: 'AG-9' }).party === 'AG-9', 'requester_party بيتنقل مع التصنيف');

console.log('\n=== ٣) الصفوف القديمة: اشتقاق من source');
ok(originOf({ requester_role: null, source: 'تطبيق (وكيل)' }).key === 'agent', "NULL + source='تطبيق (وكيل)' ⇒ وكيل");
ok(originOf({ requester_role: '', source: 'تطبيق (مالك)' }).key === 'owner', "فاضي + source='تطبيق (مالك)' ⇒ مالك");

console.log('\n=== ٤) الضابط السالب: المكتب مش وكيل');
const office = originOf({ requester_role: null, source: 'موظف' });
ok(office.key === 'ops' && office.label === 'تشغيل', 'طلب من المكتب ⇒ تشغيل', office);
ok(office.from === 'source', 'المكتب مصدره علامة معروفة (from=source)');

console.log('\n=== ٤-ب) اللي مش عارفين مصدره: «غير محدد» صريح — مش مكتب بالسكوت');
const blank = originOf({});
ok(blank.key === 'unknown' && blank.label === 'غير محدد', 'صف بلا requester_role وبلا source ⇒ غير محدد', blank);
ok(blank.from === 'unknown', 'from=unknown (مش default/تشغيل)');
ok(originOf({ requester_role: null, source: 'تطبيق' }).key === 'unknown', "'تطبيق' لوحده بلا دور ⇒ غير محدد (مش مكتب ومش وكيل)");
ok(originOf({ requester_role: null, source: 'حاجة غريبة' }).key === 'unknown', 'مصدر مش معروف ⇒ غير محدد');
ok(/origin_unknown/.test(of) && /r\.origin\.from === 'unknown'/.test(of), 'الغير محدد بيتعدّ على الطابور (origin_unknown) — ظاهر في التقرير');

console.log('\n=== ٥) الشارة على الشاشة');
ok(/r\.origin && r\.origin\.key !== 'ops'/.test(ui), 'الشارة بتترسم من origin');
ok(/r\.origin\.label/.test(ui), 'نص الشارة = label (وكيل/مالك/عميل)');
ok((ui.match(/dz-origin/g) || []).length === 0, 'مفيش كلاس/تصميم جديد — badge الموجود');
ok(!/orderBy|sort\(/.test(ui.slice(ui.indexOf("h('td', {}, r.route"), ui.indexOf("h('td', {}, r.route") + 40)), 'مفيش إعادة ترتيب للأعمدة');

console.log('\n=== ٦) الفلتر (٦٣ تيست / ٥٥ برود صفوف NULL ⇒ الـfallback هو المسار الأساسي)');
ok(/originPick\[q\.key\]/.test(ui), 'الفلتر حالة لكل طابور');
ok(/r\.origin && r\.origin\.key\) \|\| 'unknown'/.test(ui), 'الفلتر بيفلتر على origin مش على العمود الخام');
ok(/\['unknown', 'غير محدد'\]/.test(ui), '«غير محدد» قيمة في الفلتر نفسه');
ok(/\['agent', 'وكيل'\]/.test(ui) && /\['owner', 'مالك'\]/.test(ui) && /\['client', 'عميل'\]/.test(ui), 'وكيل · مالك · عميل في الفلتر');
ok(/shown\.length \+ ' \/ ' \+ q\.count/.test(ui), 'العدّاد بيعرض المعروض/الإجمالي');
ok(/pick \? 'مفيش طلبات بالمصدر ده\.'/.test(ui), 'فلتر فاضي ⇒ رسالة واضحة');

console.log('\n=== ٧) المسارات: كل طلب جديد بيتسجل مصدره (٩ مسارات مكتب + ٣ عميل)');
const fileSrc = (f) => { try { return fs.readFileSync(path.join(R, f), 'utf8'); } catch (e) { return ''; } };
const paths = [
  ['server.js', 'createOffer', 'ops'], ['bulkorder.js', 'طلب مجمع', 'ops'], ['bulkorders.js', 'الطلبات المجمعة', 'ops'],
  ['contractplans.js', 'خطط العقود', 'ops'], ['loadboard.js', 'لوحة الأحمال (قبول المالك)', 'owner'], ['onboard.js', 'التسجيل', 'ops'],
  ['tenders.js', 'المناقصات', 'ops'], ['transportplans.js', 'خطط النقل', 'ops'], ['portal.js', 'طلب من عقد (عميل)', 'client'],
  ['public-api.js', 'API عام (عميل)', 'client'], ['reqquote.js', 'طلب عرض سعر (عميل)', 'client'],
];
for (const [f, label, role] of paths) {
  const txt = fileSrc(f);
  const n = (txt.match(/stampRole\(/g) || []).length;
  ok(n === 1 && new RegExp("stampRole\\([^,]+,\\s*'" + role + "'").test(txt), label + ' ⇒ stampRole(…, \'' + role + '\')', { n });
}
ok(!/stampRole\([^,]+,\s*'agent'/.test(paths.map((p) => fileSrc(p[0])).join('\n')), 'الضابط السالب: مفيش مسار مكتب بيكتب agent');

console.log('\n=== ٨) stampRole نفسها');
const og = fs.readFileSync(path.join(R, 'orgteam.js'), 'utf8');
const a2 = og.indexOf('function stampRole('); const b2 = og.indexOf('// عرض الأدوار للمفوَّض');
let stampRole = () => (() => ({ ok: false, role: null, MISSING: true }));
if (a2 >= 0 && b2 > a2) stampRole = new Function('D', 'require', og.slice(a2, b2) + '\nreturn stampRole;');
let runs = [];
const mkD = (boom) => ({ db: { prepare: (sql) => { if (boom) throw new Error('db down'); return { all: () => [{ name: 'requester_role' }, { name: 'requester_party' }], run: (...args) => { if (/UPDATE offers/.test(sql)) runs.push({ sql, args }); } }; }, exec: () => {} } });
const st1 = stampRole(mkD(false), () => ({ note: () => {} }));
const r1 = st1('OP-9', 'ops');
ok(r1.ok === true && r1.role === 'ops', 'stampRole بترجع الدور', r1);
ok(runs.length === 1 && !!runs[0] && runs[0].args[0] === 'ops' && runs[0].args[2] === 'OP-9', 'بتكتب الدور على الصف الصح', runs[0] && runs[0].args);
ok(!!runs[0] && /requester_role IS NULL OR requester_role=''/.test(runs[0].sql), 'مابتكتبش فوق دور مسجّل');
let threw2 = false; try { stampRole(mkD(true), () => ({ note: () => {} }))('OP-8', 'ops'); } catch (e) { threw2 = true; }
ok(!threw2, 'فشل الكتابة مايكسرش إنشاء الطلب');
ok(originOf({ requester_role: 'ops' }).label === 'تشغيل', "requester_role='ops' ⇒ تشغيل مش غير محدد");
ok((of.match(/const ORIGIN_ROLES = \{ agent: 'وكيل', owner: 'مالك', client: 'عميل', ops: 'تشغيل' \};/) || []).length === 1, 'ops في ORIGIN_ROLES');

console.log('\n=== ٩) الشاشة موصولة (كانت مش محمّلة خالص)');
const idx = fileSrc('public/index.html');
ok(/<script src="\/orderflow\.js\?v=[^"]+"><\/script>/.test(idx), 'index.html بيحمّل /orderflow.js');
ok(/window\.DZ_ORDERFLOW = async function/.test(fileSrc('public/orderflow.js')), 'orderflow.js بيعرّف window.DZ_ORDERFLOW');
ok(/k === 'orderflow' && window\.DZ_ORDERFLOW/.test(fileSrc('public/app.js')), 'الراوتر في app.js بينادي الهوك');
ok((idx.match(/orderflow\.js/g) || []).length === 1, 'محمّل مرة واحدة (مفيش تحميل مكرر)');

console.log('\n' + (FAILS.length ? '✗ فشل ' + FAILS.length + ' / نجح ' + PASS : '✓ كله نجح — ' + PASS + ' فحص'));
process.exit(FAILS.length ? 1 : 0);
