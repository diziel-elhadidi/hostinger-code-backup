'use strict';
// ============================================================================
// غرفة المالك — الوصل والأمان والترجمة (OWNER-ROOM-WIRING)
//
// بيقيس:
//   • المسار موصول في السيرفر، والشاشة في القايمة والراوتر، والسكربت متحمّل
//   • بوابة الصلاحية: المالك/الأدمن/التنفيذي بس (سيرفر + واجهة)
//   • مفيش جداول للقرارات — كروت بزرار
//   • الأزرار بتنادي مسار فعل حقيقي (POST) والفعّل بيتسجل في od_state + od_outbox
//   • «وقّفه» بيغيّر حالة الوكيل في agent_status
//   • كل نص عربي في الشاشة ليه ترجمة إنجليزية في public/i18n-en.js
//   • مفيش أرقام مكتوبة بالإيد في الشاشة
//   node test/owner-room-wiring.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');

let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else { console.log('✓ ' + l); } };

const ROOT = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const SRV = read('server.js');
const APP = read('public/app.js');
const HTML = read('public/index.html');
const BE = read('ownerdash.js');
const UI = read('public/ownerdash.js');
const EN = (() => { const s = read('public/i18n-en.js'); const i = s.indexOf('{'); const j = s.lastIndexOf('}'); return JSON.parse(s.slice(i, j + 1)); })();

// ---------- ١) الوصل ----------
ok(/require\('\.\/ownerdash'\)\.route\(ctx\)/.test(SRV), 'السيرفر موصّل موديول غرفة المالك');
ok(/p\[0\] !== 'owner-room'/.test(BE), 'الموديول بيخدم /api/owner-room');
ok(/NAV\.push\(\['ownerroom', 'غرفة المالك'\]\)/.test(APP), 'الشاشة في قايمة التطبيق (NAV)');
ok(/NAV_GROUPS[\s\S]{0,200}'ownerroom'/.test(APP), 'الشاشة في مجموعة القايمة الأولى');
ok(/k === 'ownerroom'\)/.test(APP) && /pageOwnerRoom\(main\)/.test(APP), 'الراوتر بيفتح صفحة غرفة المالك');
ok(/<script src="\/ownerdash\.js\?v=1"><\/script>/.test(HTML), 'سكربت الشاشة متحمّل في index.html');

// ---------- ٢) بوابة الصلاحية ----------
ok(/const canSee = \(u\) => !!\(u && \(u\.is_owner \|\| OWNER_ROLES\.includes/.test(BE), 'السيرفر: canSee = مالك أو الأدوار الإدارية');
ok(/if \(!canSee\(u\)\) \{ forbid\('غرفة المالك للمالك والإدارة بس\.'\); return true; \}/.test(BE), 'السيرفر بيرفض غير المالك بـ403');
ok(/S\.meta\.user\.is_owner \|\| \['admin', 'executive'\]\.includes\(S\.meta\.user\.role\)/.test(APP), 'الواجهة بتخفي الشاشة عن غير المالك/الإدارة');

// ---------- ٣) كروت مش جداول ----------
const decFn = UI.slice(UI.indexOf('function decisionsBlock'), UI.indexOf('function alertsBlock'));
ok(/class: 'od-dec'/.test(decFn), 'القرارات بتتعرض ككروت (od-dec)');
ok(!/h\('table'/.test(decFn), 'مفيش جدول جوه طابور القرارات');
ok(/od-dcard/.test(decFn), 'كارت القرار له كلاس خاص');
ok(/PRIO\[r\.prio\]/.test(decFn), 'شريط الأولوية (P0/P1/P2) بيتلوّن من التوكِنز');

// ---------- ٤) الأزرار شغالة ----------
ok(/'approve'/.test(decFn) && /'skip'/.test(decFn) && /'stop'/.test(decFn), 'كل كارت قرار فيه ٣ أفعال: موافق · اتخطّاه · وقّفه');
ok(/api\('owner-room\/' \+ kind \+ '\/' \+ encodeURIComponent\(target\) \+ '\/action', \{ method: 'POST'/.test(UI), 'الأزرار بتبعت POST على مسار الفعل');
ok(/const ACTIONS = \['approve', 'skip', 'stop', 'on', 'off'\]/.test(BE), 'السيرفر بيقبل خمس أفعال بس');
ok(/p\[1\] === 'decision' && p\[3\] === 'action' && method === 'POST'/.test(BE), 'مسار فعل القرار موجود');
ok(/p\[1\] === 'team' && p\[3\] === 'action' && method === 'POST'/.test(BE), 'مسار فعل الفريق موجود');
ok(/INSERT INTO od_state/.test(BE) && /INSERT INTO od_outbox/.test(BE), 'كل فعل بيتسجل في od_state وبيتحط في طابور الشيت (od_outbox)');
ok(/UPDATE agent_status SET state=\?/.test(BE), '«وقّفه» بيغيّر حالة الوكيل فعلاً في agent_status');
ok(/queued: r\.id/.test(BE), 'الرد بيرجّع رقم الطلب اللي اتحط في الطابور');

// ---------- ٥) زرار ممتلئ واحد ----------
ok(/var filled = r\.id === topId;/.test(decFn), 'الزرار الممتلئ بيتحدد لأعلى قرار أولوية مفتوح');
ok(/class: 'btn ' \+ \(filled \? 'p' : 'po'\)/.test(decFn), 'الأعلى أولوية ممتلئ والباقي إطار');
ok(/var topId = openDec\.length \? openDec\[0\]\.id : null;/.test(UI), 'topId بيتحسب من أول قرار مفتوح (بعد الترتيب P0→P2)');

// ---------- ٦) الفريق ----------
ok(/kind: 'agent'/.test(BE) && /kind: 'human'/.test(BE), 'الفريق فيه وكلاء وبشر بنفس الشكل');
ok(/'on' : 'off'/.test(UI), 'كل صف فريق فيه مفتاح تشغيل/إطفاء مع الأفعال التلاتة');

// ---------- ٧) مفيش حساب في الشاشة ----------
ok(!/84000|84300|142500|38 \/ 45|49 وكيل/.test(UI), 'مفيش أرقام تجريبية مكتوبة في الشاشة');
ok(/await api\('owner-room'\)/.test(UI), 'الشاشة بتقرا كل حاجة من /api/owner-room');
ok(/كل رقم جنبه مصدره/.test(UI), 'مكتوب على الشاشة إن كل رقم جنبه مصدره');

// ---------- ٨) الترجمة ----------
const literals = [...UI.matchAll(/tr\('([^']*[\u0600-\u06FF][^']*)'\)/g)].map((m) => m[1]);
const missing = [...new Set(literals)].filter((s) => !EN[s]);
ok(missing.length === 0, 'كل نص عربي في الشاشة ليه ترجمة إنجليزية', missing.join(' | '));
ok(EN['غرفة المالك'] === 'Owner room', 'اسم الشاشة مترجَم');
ok(EN['بعد التصفير — الحالات بتترجع بالفحص'], 'ملاحظة التصفير مترجَمة');

// ---------- ٩) snapshot الشيت ----------
ok(fs.existsSync(path.join(ROOT, 'data', 'owner-room', 'plans.json')), 'snapshot الشيت مرفق في الريبو');
const snapMeta = JSON.parse(read('data/owner-room/plans.json')).source || {};
ok(Array.isArray(snapMeta.data_rows) && snapMeta.data_rows[0] === 97 && snapMeta.data_rows[1] === 3415, 'snapshot مسجّل إن بياناته ٩٧–٣٤١٥');

console.log(fails ? 'FAIL ' + fails : 'PASS');
process.exit(fails ? 1 : 0);
