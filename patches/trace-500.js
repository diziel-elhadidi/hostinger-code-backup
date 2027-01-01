// trace-500.js — تتبّع منطقي (بدون db حي، envguard) لبند ٥٠٠ (محمد 2026-12-18):
// "الإعداد gl_approve_limit موجود على برود في gl.js بقيمة ٥٠٠٠. الناقص إنه معروض في شاشة الإعدادات —
//  مفيش أي ذكر ليه في public/app.js. المطلوب حقل في شاشة الإعدادات بيتقرا ويحفظ، والقيمة الجديدة تبان بعد إعادة التحميل."
// gl.js نفسه (منطق الاعتماد/الترحيل) ما اتلمسش خالص — القراءة والحفظ والعرض بس، زي ما الطلب نص بالظبط.
const fs = require('fs');
const srcServer = fs.readFileSync(__dirname + '/../server.js', 'utf8');
const srcApp = fs.readFileSync(__dirname + '/../public/app.js', 'utf8');
const srcGl = fs.readFileSync(__dirname + '/../gl.js', 'utf8');
let n = 0;
function assert(cond, msg) { n++; if (!cond) { console.error('FAIL #' + n + ': ' + msg); process.exit(1); } }

// ---------- gl.js نفسه زي ما هو بالظبط (مفيش أي لمس لمنطق الاعتماد/الترحيل) ----------
assert(/const GL_APPROVE_LIMIT_DEFAULT = 5000;/.test(srcGl), 'gl.js: القيمة الافتراضية 5000 زي ما هي');
assert(/function approveLimitRaw\(\)/.test(srcGl) && /function approveLimitSet\(\)/.test(srcGl) && /function approveLimit\(\)/.test(srcGl), 'gl.js: دوال السقف الثلاثة زي ما هي، من غير أي تعديل');
assert(/سقف الاعتماد gl_approve_limit مش مضبوط في الإعدادات/.test(srcGl), 'gl.js: رسالة القفل لو السقف مش مضبوط زي ما هي');

// ---------- server.js: القراءة (GET /meta) والحفظ (PUT /settings) ----------
assert(/'gl_approve_limit'\]/.test(srcServer), 'gl_approve_limit لازم يكون في KNOWN whitelist (PUT /settings)');
assert(/otp_breakglass_until: S\.otp_breakglass_until \|\| '', gl_approve_limit: S\.gl_approve_limit \},/.test(srcServer), 'gl_approve_limit لازم يترجع في جسم GET /meta (settings:{...}) عشان الشاشة تقرا القيمة المحفوظة فعلاً بعد إعادة التحميل');
const valBlockM = srcServer.match(/if \('gl_approve_limit' in b\) \{[\s\S]*?D\.audit\(u\.username, 'gl_approve_limit', 'settings', 'gl_approve_limit', \{ value: v \}\); \}/);
assert(!!valBlockM, 'فالديتور gl_approve_limit في PUT /settings لازم يكون موجود (الفتح والقفل سوا)');
assert(/u\.role !== 'admin'/.test(valBlockM[0]), 'فالديتور gl_approve_limit لازم يتقفل على admin بس (زي casual_leave_cap بالظبط)');
assert(/D\.setSetting\('gl_approve_limit', v\)/.test(valBlockM[0]), 'الفالديتور لازم يحفظ بـ D.setSetting');
assert(/if \(!\(v >= 0\)\) throw bad\(/.test(valBlockM[0]), 'الفالديتور لازم يرفض قيمة سالبة');

// ---------- public/app.js: الحقل في شاشة الإعدادات ----------
assert(/const glCap = h\('input', \{ type: 'number', step: '1', min: 0, value: \(s\.gl_approve_limit != null \? s\.gl_approve_limit : 5000\) \}\);/.test(srcApp), 'حقل glCap لازم يتقرا من s.gl_approve_limit، وافتراضي 5000 لو مفيش قيمة محفوظة');
assert(/h\('h4', \{\}, 'اعتماد ترحيل قيود اليومية'\)/.test(srcApp), 'لازم بانل واضح بعنوان مفهوم في شاشة الإعدادات');
assert(/gl_approve_limit: \+arDigits\(glCap\.value\)/.test(srcApp), 'زرار الحفظ لازم يبعت gl_approve_limit في جسم PUT /settings');
// الحقل جوه نفس الشرط isAdmin اللي باقي حقول الإدارة الحساسة (casual_leave_cap, pricing_factor) بتتبعت فيه
const saveBodyM = srcApp.match(/\.\.\.\(isAdmin \? \{ pricing_factor:[^}]*gl_approve_limit: \+arDigits\(glCap\.value\) \} : \{\}\)/);
assert(!!saveBodyM, 'gl_approve_limit لازم يتبعت جوه نفس ...(isAdmin ? {...} : {}) بتاع باقي إعدادات الإدارة الحساسة، مش بند منفصل بيتبعت لأي حد');

console.log('trace-500: ALL OK (' + n + ' checks)');
