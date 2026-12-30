'use strict';
// ============================================================================
// UJ-RP-5 — «متوسط زمن الرد» (البند ٣٠٠): الرقم نفسه محسوب من البيانات.
//   متوسط الزمن من وقت إرسال طلب السعر للمورد (requested_at) لوقت ردّه (replied_at).
//   node test/uj-rp-5.test.cjs
// ============================================================================
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + x : '')); } else { pass++; console.log('✓ ' + l); } };
const DIR = path.join(os.homedir(), '.dz-test-rp5-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { }, install: () => { } } }; } catch (e) { }
const D = require('../db');
const Q = require('../quotes');

const iso = (h) => new Date(Date.parse('2026-12-20T08:00:00.000Z') + h * 3600000).toISOString();
const ins = (code, offer, supplier, status, reqH, repH, via) => D.db.prepare('INSERT INTO supplier_quotes(code,offer,supplier,status,requested_at,replied_at,via,updated_at) VALUES(?,?,?,?,?,?,?,?)')
  .run(code, offer, supplier, status, iso(reqH), repH == null ? null : iso(repH), via, iso(reqH));

// ٣ ردود: بعد ساعتين، ٤ ساعات، ٦ ساعات → المتوسط ٤ والوسيط ٤
ins('SPQ-9001', 'OP-1', 'SP-1', 'تم الرد', 0, 2, 'تطبيق المورد');
ins('SPQ-9002', 'OP-1', 'SP-2', 'تم الرد', 0, 4, 'تطبيق المورد');
ins('SPQ-9003', 'OP-2', 'SP-3', 'اعتذر', 0, 6, 'الموظف');
// طلب لسه مستني رد — مايدخلش المتوسط
ins('SPQ-9004', 'OP-2', 'SP-4', 'بانتظار الرد', 0, null, null);

const st = Q.responseStats();
ok(st.answered === 3, 'عدد الردود المحسوبة ٣', st.answered);
ok(st.avg_hours === 4, 'متوسط زمن الرد = ٤ ساعات (٢+٤+٦ ÷ ٣)', st.avg_hours);
ok(st.median_hours === 4, 'الوسيط = ٤ ساعات', st.median_hours);
ok(st.fastest_hours === 2 && st.slowest_hours === 6, 'أسرع رد ساعتين وأبطأ رد ٦ ساعات', st.fastest_hours + '/' + st.slowest_hours);
ok(st.pending === 1, 'الطلب اللي مستني رد متعدّد لوحده ومش داخل في المتوسط', st.pending);
ok(st.avg_hours_30d === 4, 'متوسط آخر ٣٠ يوم = ٤ ساعات (الردود جوه الـ٣٠ يوم)', st.avg_hours_30d);
const ch = st.by_channel.find((x) => x.via === 'تطبيق المورد');
ok(ch && ch.answered === 2 && ch.avg_hours === 3, 'التقسيم حسب القناة: تطبيق المورد متوسطه ٣ ساعات', JSON.stringify(st.by_channel));
ok(typeof st.rule === 'string' && st.rule.length > 20, 'الرقم معاه شرح من إين اتجاب');

// اعتذار المورد بيتحسب رد (وقت الرد = وقت الاعتذار)
const dec = D.db.prepare("SELECT requested_at, replied_at FROM supplier_quotes WHERE code='SPQ-9003'").get();
ok(!!dec.replied_at, 'اعتذار المورد متسجل كوقت رد');

// الرقم موصول بالتقرير: تحليل الأسعار بيرجّعه
const A = require('../analysis');
let built = null; try { built = A.build(); } catch (e) { built = null; }
ok(built && built.response && built.response.answered === 3, 'تحليل الأسعار والأرباح بيرجّع متوسط زمن الرد', built && built.response && built.response.avg_hours);

// وموصول بالواجهة: سطر متوسط الرد في شاشة عروض الأسعار وشاشة التحليل
const appSrc = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
// ٢٥ ديسمبر ٢٠٢٦: الشرطين دول كانوا بيقروا نفس الملف مرتين — فحص واحد متكرر اسمه فحصين.
// التاني بقى على ملف الترجمة: الشاشة لازم يكون ليها ليبل إنجليزي، وإلا الشاشة مقسومة عربي/إنجليزي.
const enSrc = fs.readFileSync(path.join(__dirname, '..', 'public', 'i18n-en.js'), 'utf8');
ok(appSrc.includes('متوسط زمن الرد'), 'شاشة عروض الأسعار بتعرض متوسط زمن الرد (app.js)');
ok(appSrc.includes('متوسط زمن رد الموردين'), 'شاشة تحليل الأسعار بتعرض متوسط زمن رد الموردين (app.js)');
ok(/"متوسط زمن رد الموردين":\s*"[^"]+"/.test(enSrc), 'ليبل «متوسط زمن رد الموردين» مترجم إنجليزي (i18n-en.js)');
ok(/response:\s*responseStats\(rows\)/.test(fs.readFileSync(path.join(__dirname, '..', 'quotes.js'), 'utf8')), 'لوحة عروض الأسعار بترجّع response من quotes.js');
ok(/s\.response\.avg_hours\s*!=\s*null/.test(appSrc), 'الشاشة بتبني السطر من avg_hours اللي راجع من الـAPI — مش رقم مكتوب في الواجهة');

console.log(fail ? '\nFAILED UJ-RP-5 — ' + fail + '/' + (pass + fail) : '\nOK UJ-RP-5 — ' + pass + '/' + pass + ' فحص: متوسط زمن الرد محسوب من البيانات');
console.log('COUNTER ok=' + pass + ' bad=' + fail);
process.exit(fail ? 1 : 0);
