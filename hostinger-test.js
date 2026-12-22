// 2026-12-16: نسخة تشغيل بيئة التيست — نفس hostinger.js بالحرف مع تعطيل كل الوظايف الخلفية
// (بوتات تليجرام/الأتمتة/تذكيرات الدفعات/weighmatch/النسخ التلقائي) لأنها هتشتغل على بيانات التيست وتبعت رسايل حقيقية.
'use strict';
// نقطة تشغيل لاستضافة Hostinger (Web Apps / Node.js).
// الاستضافة بتستبدل مجلد التطبيق مع كل نشر جديد، فلازم قاعدة البيانات تتحفظ خارجه.
// الملف ده بيحدد مجلد بيانات ثابت خارج مجلد النشر، وبيشغّل السيرفر حتى لو الاستضافة حمّلته عن طريق loader.
const path = require('node:path');

// 2026-12-11 (وكيل المهام، بموافقة محمد): تحميل مفتاح تشفير الأسرار.
// إيه: بيقرا سطر DIZIEL_SECRET_KEY من .env في نفس المجلد ويحطه في process.env وقت التشغيل بس — مش بيعدّل الملف.
// ليه: secrets.js بيقرا المفتاح من البيئة، ومفيش dotenv في المشروع ولا أي حاجة بتحمّل .env، فالمفتاح كان موجود في الملف ومش واصل للتطبيق.
// ليه المفتاح بس مش كل .env: باقي السطور (DZOPS_TOKEN / EASYKASH_*) ليها قراء تانية من جدول settings، وتحميلها كان بيغيّر سلوك مسارات شغالة من غير طلب.
// سلوك تيست فقط: قبل نقله لبرود لازم موافقة محمد — برود ممكن يكون شغال بمفتاح تاني، والترحيل ساعتها بيكسر الأسرار هناك.
try {
  if (!String(process.env.DIZIEL_SECRET_KEY || '').trim()) {
    // 2026-12-17 (أمر main): المفتاح بقى في ops-data/keys/diziel_secret.env (600 داخل مجلد 700) بره public_html — .env يفضل كاحتياطي.
    const _fsx = require('node:fs'), _dm = __dirname.match(/^(\/home\/[^/]+\/domains\/[^/]+)\//);
    const _cands = [_dm ? path.join(_dm[1], 'ops-data', 'keys', 'diziel_secret.env') : null, path.join(__dirname, '.env')].filter(Boolean);
    const _envTxt = _cands.map((f) => { try { return _fsx.readFileSync(f, 'utf8'); } catch (e) { return ''; } }).join('\n');
    const _line = _envTxt.split(/\r?\n/).find((l) => /^\s*DIZIEL_SECRET_KEY\s*=/.test(l));
    if (_line) { const _v = _line.slice(_line.indexOf('=') + 1).trim().replace(/^["']|["']$/g, ''); if (_v) process.env.DIZIEL_SECRET_KEY = _v; }
  }
} catch (e) { try { console.error('env key load', e.message); } catch (e2) {} }

// مسار التطبيق على Hostinger: /home/<user>/domains/<domain>/hbuilds/.../nodejs
const m = __dirname.match(/^(\/home\/[^/]+\/domains\/[^/]+)\//);
if (m) {
  if (!process.env.DATA_DIR) process.env.DATA_DIR = m[1] + '/ops-data';   // المسار بيتحسب من الدومين نفسه، فمستحيل ops يكتب في بيانات test
  if (!process.env.COOKIE_SECURE) process.env.COOKIE_SECURE = '1';
  if (!process.env.TZ) process.env.TZ = 'Africa/Cairo';
}

const D = require('./db');
const { server } = require('./server');
const PORT = +process.env.PORT || 3000;

const pw = D.ensureAdmin();
require('./hr').backfill();   // كل مستخدم ليه سجل موظف (المستخدمين القدام بياخدوا موظف مرة واحدة)
if (pw) console.log(`\n=== تم إنشاء مستخدم admin ===\nكلمة المرور: ${pw}\n(غيّرها بعد أول دخول)\n`);
server.listen(PORT, () => console.log(`Server on :${PORT}  data=${D.DATA_DIR}`));
if (process.env.DZ_STAGING_NO_JOBS !== '1') { D.backup(); setInterval(() => D.backup(), 24 * 3600 * 1000).unref(); } if (process.env.DZ_STAGING_NO_JOBS !== '1') { require('./activity').start(); require('./automation').start(); }
// بوتات تليجرام: على Hostinger التشغيل بيدخل من الملف ده مش من server.js، فالبلوك اللي جوه `if (require.main === module)`
// في server.js ما بيتنفذش خالص — يعني من غير السطور دي البوتات التلاتة عمرها ما بتشتغل.
if (process.env.DZ_STAGING_NO_JOBS !== '1') { require('./telegrambot').start(); require('./advisorbot').start(); require('./chatbot').start(); }
if (process.env.DZ_STAGING_NO_JOBS !== '1') setInterval(() => require('./payreview').tick().catch(() => {}), 60 * 1000).unref();   // ملخص الدفعات المعلّقة (قرار ٩ ديسمبر ٢٠٢٦)
if (process.env.DZ_STAGING_NO_JOBS !== '1') { try { require('./weighmatch').start(); } catch (e) { console.error('weighmatch start', e.message); } }
// 2026-12-22 (TEST-JOBS-DISABLED): النداء ده اتشال — collect.js **مش بيصدّر start** أصلاً (صدّر setDb/cfg/ensure/rate/ops/status/guard/... وبس)،
// فالسطر ده كان بيرمي TypeError جوه try/catch ويتبلع في الصمت، وأي حد يقرا اللوج يفتكر «مسح التحصيل» شغال.
// التحصيل الآلي الفعلي = payremindtick (تذكير ٣/٧/١٤/٣٠ يوم) ومسجّل في ops/run-jobs-once.js.
// لو المطلوب مسح تحصيل بمنطق warn/block (اللي في collect.guard) — ده شغل منتج جديد بقرار محمد، مش استخراج دالة موجودة.   // 2026-12-19: مسح التحصيل (تذكير/تأخير/تحذير/إيقاف)   // القفل التلقائي بعد ٢٤ ساعة بدون تأكيد العميل (قرار محمد ٩ ديسمبر ٢٠٢٦)   // تذكيرات النشاطات والأتمتة كل دقيقة
// 2026-12-18 (أمر main): فلاج ضيق للمُوزّع بس — الأدوار المجدولة بتقرا وتبلّغ، مش بتبعت إيميلات ولا بتلمس فلوس.
// DZ_STAGING_NO_JOBS بيفضل شغال زي ما هو لكل الوظايف التانية؛ ده بيفتح المُوزّع لوحده على التيست.
if (process.env.DZ_STAGING_ROSTER === '1') {
  try { const _R = require('./ops/roster'); require('./ops/roster_roles').registerAll(_R); _R.start(); console.log('roster: started (DZ_STAGING_ROSTER=1)'); }
  catch (e) { console.error('roster:', e && e.message); }
}
const stop = () => { server.close(() => process.exit(0)); setTimeout(() => process.exit(0), 3000); };
process.on('SIGTERM', stop); process.on('SIGINT', stop);
