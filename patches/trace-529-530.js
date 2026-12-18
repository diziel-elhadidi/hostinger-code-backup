// trace-529-530.js — تتبّع منطقي (بدون DOM/db) لبندي ٥٢٩ و٥٣٠ (قرار محمد 2026-12-17):
//   ٥٢٩: «حسابي»/«كشف الحساب» عنصر مستقل في التنقل، مش جوه مجموعة الأقسام/الإدارات — لبوابة المالك/الوكيل (portalNav/portalShell)
//        ولغرفة الوكيل (agNav/AG_SECTIONS).
//   ٥٣٠: جوه «حسابي» (المالك والوكيل) روابط سريعة للإدارات الأربع: الصيانة/الطلبات/الأسطول/المالية — الأربعة موجودين كأقسام بالفعل.
// public/app.js بيعتمد على DOM حي (h()، document، PORTAL، S.meta) مش متاح في Node سادة، فالتتبع هنا بيقرا السورس
// نفسه ويتأكد من البنية المطلوبة نصيًا — بنفس أسلوب trace-30-40-44-45.js في نفس الجلسة.
const fs = require('fs');
const src = fs.readFileSync(__dirname + '/../public/app.js', 'utf8');
let n = 0;
function assert(cond, msg) { n++; if (!cond) { console.error('FAIL #' + n + ': ' + msg); process.exit(1); } }

// ---------- ٥٢٩: portalNav/portalShell (owner/supplier/agent عبر البوابة) ----------
// الدالة بترجع { items, acctItem } في الفرعين (عميل وغير عميل)، مش items.push(['account', ...]) مخلوطة
const portalNavSrc = src.slice(src.indexOf('function portalNav()'), src.indexOf('function portalShell('));
assert(/return\s*\{\s*items,\s*acctItem\s*\}/.test(portalNavSrc), 'portalNav لازم يرجع {items, acctItem} (مرتين: فرع العميل وفرع غير العميل)');
assert((portalNavSrc.match(/return\s*\{\s*items,\s*acctItem\s*\}/g) || []).length === 2, 'المتوقع مرتين بالظبط (فرع العميل + فرع المالك/المورد/الوكيل)');
assert(!/items\.push\(\['account'/.test(portalNavSrc), 'مفيش items.push([\'account\'... لازم يتشال خالص — account بقى acctItem لوحده مش جوه items');
assert(/const acctItem = hm\.perms\.accounts \? \['account', 'كشف الحساب', 'acct'\] : null;/.test(portalNavSrc), 'فرع العميل: acctItem بنفس القيمة القديمة');
assert(/const acctItem = \(hm && hm\.perms\.accounts\) \? \['account', 'كشف الحساب', 'acct'\] : null;/.test(portalNavSrc), 'فرع المالك/المورد: acctItem بنفس القيمة القديمة');

const portalShellSrc = src.slice(src.indexOf('function portalShell('), src.indexOf('function portalPlacesPane()'));
assert(/const m = S\.meta, hm = PORTAL\.home, \{ items, acctItem \} = portalNav\(\)/.test(portalShellSrc), 'portalShell لازم يفكّ {items, acctItem} من portalNav()');
assert(/h\('hr'\), null, acctItem \? link\(acctItem\) : null,/.test(portalShellSrc), 'acctItem لازم يتعرض بعد <hr> — مستقل عن items (قايمة الأقسام) اللي فوق');
assert(/acctItem \|\| null, \['me', 'حسابي', 'user'\]\]\.filter\(Boolean\)/.test(portalShellSrc), 'تاب بار الموبايل: acctItem جنب «حسابي» برضه، مش داخل items.slice(0,4)');

// ---------- ٥٣٠ (المالك/المورد): روابط سريعة داخل صفحة كشف الحساب (portalAccount) ----------
const portalAccountSrc = src.slice(src.indexOf('async function portalAccount('), src.indexOf('async function portalAccount(') + 1800);
assert(/hm\.kind !== 'client'/.test(portalAccountSrc), 'الروابط السريعة بتظهر لغير العميل بس (مالك/مورد/وكيل عبر البوابة)');
assert(/\['truckexp', 'الصيانة/.test(portalAccountSrc), 'رابط الصيانة (truckexp) موجود');
assert(/\['requests', 'الطلبات'\]/.test(portalAccountSrc), 'رابط الطلبات (requests) موجود');
assert(/\['trucks', 'الأسطول'\]/.test(portalAccountSrc), 'رابط الأسطول (trucks) موجود');
assert(/\['car', 'المالية/.test(portalAccountSrc), 'رابط المالية (car) موجود');

// ---------- ٥٢٩ (غرفة الوكيل): agNav بيفصل account عن صف الإدارات ----------
const agNavSrc = src.slice(src.indexOf('function agNav()'), src.indexOf('function agSecPanel('));
assert(/AG_SECTIONS\.find\(\(\[k\]\) => k === 'account'\)/.test(agNavSrc), 'agNav لازم يفصل account');
assert(/AG_SECTIONS\.filter\(\(\[k\]\) => k !== 'account'\)/.test(agNavSrc), 'صف الإدارات (dept) لازم يستبعد account');
assert(/acct \? h\('div', \{ class: 'bar', style: 'margin:0 0 8px' \}, btn\(acct\)\) : null/.test(agNavSrc), 'account لازم يترسم في صف لوحده قبل صف الإدارات');
assert(/'data-agnav': '1'/.test(agNavSrc), 'لازم يفضل data-agnav="1" على العنصر الحاوي كله (عشان agApplySection يستبعده زي الأول)');

// ---------- ٥٣٠ (غرفة الوكيل): روابط سريعة داخل agSecPanel('account') ----------
const agAcctPanelSrc = src.slice(src.indexOf("if (k === 'account') {", src.indexOf('function agSecPanel(')), src.indexOf("if (k === 'maint') {"));
assert(/\['maint', 'الصيانة'\]/.test(agAcctPanelSrc), 'رابط الصيانة (maint) جوه حساب الوكيل');
assert(/\['join', 'الطلبات'\]/.test(agAcctPanelSrc), 'رابط الطلبات (join) جوه حساب الوكيل');
assert(/\['fleet', 'الأسطول'\]/.test(agAcctPanelSrc), 'رابط الأسطول (fleet) جوه حساب الوكيل');
assert(/AG_SEC = qk; agApplySection\(\);/.test(agAcctPanelSrc), 'الأزرار بتستخدم نفس آلية AG_SEC/agApplySection الموجودة، من غير أي منطق راوتينج جديد');

// ---------- الحارس: AG_SECTIONS نفسها متغيّرتش (نفس الأقسام السبعة بالظبط) ----------
assert(/const AG_SECTIONS = \[\['home', 'الرئيسية'\], \['fleet', 'أسطولي'\], \['join', 'طلبات انضمام'\], \['owners', 'ملاك'\], \['drivers', 'سائقين'\], \['account', 'الحساب'\], \['maint', 'صيانة'\]\];/.test(src), 'AG_SECTIONS نفسها (المصدر الوحيد لقايمة الأقسام) زي ما هي بالظبط — التغيير شكل العرض بس');

console.log('trace-529-530: ALL OK (' + n + ' checks)');
