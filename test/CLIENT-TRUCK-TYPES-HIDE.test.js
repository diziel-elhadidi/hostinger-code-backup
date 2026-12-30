'use strict';
// CLIENT-TRUCK-TYPES-HIDE — شاشة طلب العميل تخفي ٦ أنواع (صهريج · قلاب · سيارات · حاويات · فرداني · رأس)
// قرار محمد (217223490): الأنواع دي تفضل في trucks.type لتسجيل العربية عند المالك، ومتظهرش للعميل في طلب جديد.
// الفحص: تنقية المصدر على السيرفر + إخفاء في شاشة الطلب، والقايمة الاحتياطية كمان مفيهاش ممنوع.
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
const G = require('../clienttrucktypes');
const M = require('../meta');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 240) : '')); } else { pass++; console.log('✓ ' + l); } };

const HIDDEN = ['صهريج', 'قلاب', 'سيارات', 'حاويات', 'فرداني', 'رأس'];
ok(HIDDEN.every((w) => G.HIDDEN.includes(w)), 'الستة الممنوعة معرّفة في الحارس', G.HIDDEN);

const ALL = M.DEFAULT_LISTS.truck_types || [];
ok(ALL.length >= 15, 'قايمة المالك فيها الأنواع كلها', ALL.length);
ok(HIDDEN.every((w) => ALL.some((t) => String(t).includes(w))), 'الأنواع الستة موجودة في قايمة المالك (لتسجيل العربية)', ALL.filter((t) => HIDDEN.some((w) => String(t).includes(w))));

const CLI = G.clientTruckTypes(ALL);
ok(CLI.length < ALL.length, 'تنقية المصدر شالت الأنواع الممنوعة', { all: ALL.length, client: CLI.length });
ok(!CLI.some((t) => HIDDEN.some((w) => String(t).includes(w))), 'مفيش نوع ممنوع في القايمة اللي بتوصل للعميل', CLI.filter((t) => HIDDEN.some((w) => String(t).includes(w))));
ok(CLI.includes('تريلا ستارة') && CLI.includes('جامبو') && CLI.includes('ديل'), 'الأنواع المسموحة فضلت', CLI.slice(0, 6));

// جدول المواصفات بنفس المنطق
const SPECS = { 'تريلا صهريج': 30, 'تريلا ستارة': 25, 'قلاب': 20, 'جامبو': 10 };
const CS = G.clientTruckSpecs(SPECS);
ok(!Object.keys(CS).some((k) => HIDDEN.some((w) => k.includes(w))), 'جدول المواصفات مفيهوش نوع ممنوع', Object.keys(CS));
ok(CS['تريلا ستارة'] === 25 && CS['جامبو'] === 10, 'المواصفات المسموحة فضلت بقيمها', CS);

// الشاشة: بتاخد القايمة من السيرفر وبتفلتر بالحارس نفسه
const APP = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
ok(/const TRUCK_TYPES = \(\) => \{[\s\S]{0,240}PORTAL\.home[\s\S]{0,160}truck_types/.test(APP), 'شاشة الطلب بتاخد أنواع الشاحنات من السيرفر (PORTAL.home.lists.truck_types)');
ok(/const CLIENT_HIDDEN_TYPES = \/صهريج\|قلاب\|سيارات\|حاويات\|فرداني\|رأس\//.test(APP), 'الشاشة معرّفة الستة الممنوعة', (APP.match(/const CLIENT_HIDDEN_TYPES[^\n]*/) || [''])[0].slice(0, 120));
ok(/TRUCK_TYPES\(\)\.filter\(x => x !== 'أخرى' && !CLIENT_HIDDEN_TYPES\.test\(String\(x\)\)\)/.test(APP), 'الشاشة بتفلتر القايمة بالحارس قبل العرض');

// القايمة الاحتياطية (لو السيرفر مش راجع) ممنوع يفضل فيها نوع ممنوع بعد الفلتر
const fb = (APP.match(/const TRUCK_TYPES = \(\) => \{[\s\S]*?\};/) || [''])[0];
const fallback = (fb.match(/\[([^\]]*)\]/) || ['', ''])[1].split(',').map((s) => s.trim().replace(/^'|'$/g, '')).filter(Boolean);
ok(fallback.length > 0, 'القايمة الاحتياطية موجودة', fallback);
ok(!fallback.some((t) => HIDDEN.some((w) => t.includes(w))), 'القايمة الاحتياطية مفيهاش نوع ممنوع', fallback.filter((t) => HIDDEN.some((w) => t.includes(w))));

console.log('\nCLIENT-TRUCK-TYPES-HIDE: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
