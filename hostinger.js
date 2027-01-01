'use strict';
// نقطة تشغيل لاستضافة Hostinger (Web Apps / Node.js).
// الاستضافة بتستبدل مجلد التطبيق مع كل نشر جديد، فلازم قاعدة البيانات تتحفظ خارجه.
// الملف ده بيحدد مجلد بيانات ثابت خارج مجلد النشر، وبيشغّل السيرفر حتى لو الاستضافة حمّلته عن طريق loader.
const path = require('node:path');

// 2026-12-11 (وكيل المهام، بموافقة محمد): تحميل مفتاح تشفير الأسرار.
// ماذا: يقرأ سطر DIZIEL_SECRET_KEY من .env في نفس المجلد ويضعه في process.env وقت التشغيل فقط — لا يعدّل الملف.
// لماذا: secrets.js يقرأ المفتاح من البيئة، ولا dotenv في المشروع ولا أي شيء يحمّل .env، فالمفتاح كان موجودًا في الملف وغير واصل للتطبيق.
// لماذا المفتاح فقط لا كل .env: باقي السطور (DZOPS_TOKEN / EASYKASH_*) لها قراءات أخرى من جدول settings، وتحميلها كان يغيّر سلوك مسارات شغالة من غير طلب.
// سلوك تيست فقط: قبل نقله لبرود لازم موافقة محمد — برود ممكن يكون شغال بمفتاح تاني، والترحيل ساعتها بيكسر الأسرار هناك.
try {
  if (!String(process.env.DIZIEL_SECRET_KEY || '').trim()) {
    // 2026-12-17 (أمر main): المفتاح صار في ops-data/keys/diziel_secret.env (600 داخل مجلد 700) خارج public_html — .env يبقى كاحتياطي.
    const _fsx = require('node:fs'), _dm = __dirname.match(/^(\/home\/[^/]+\/domains\/[^/]+)\//);
    const _cands = [_dm ? path.join(_dm[1], 'ops-data', 'keys', 'diziel_secret.env') : null, path.join(__dirname, '.env')].filter(Boolean);
    const _envTxt = _cands.map((f) => { try { return _fsx.readFileSync(f, 'utf8'); } catch (e) { return ''; } }).join('\n');
    const _line = _envTxt.split(/\r?\n/).find((l) => /^\s*DIZIEL_SECRET_KEY\s*=/.test(l));
    try {
      if (!String(process.env.DIZIEL_EMERGENCY_CODE || '').trim()) {
        const _em = _envTxt.split(/\r?\n/).find((l) => /^\s*DIZIEL_EMERGENCY_CODE\s*=/.test(l));
        if (_em) process.env.DIZIEL_EMERGENCY_CODE = String(_em.split('=').slice(1).join('=')).trim().replace(/^["']|["']$/g, '');
      }
    } catch (e) {}
    if (_line) { const _v = _line.slice(_line.indexOf('=') + 1).trim().replace(/^["']|["']$/g, ''); if (_v) process.env.DIZIEL_SECRET_KEY = _v; }
  }
} catch (e) { try { console.error('env key load', e.message); } catch (e2) {} }

// مسار التطبيق على Hostinger: /home/<user>/domains/<domain>/hbuilds/.../nodejs
const m = __dirname.match(/^(\/home\/[^/]+\/domains\/[^/]+)\//);
if (m) {
  if (!process.env.DATA_DIR) process.env.DATA_DIR = m[1] + '/ops-data';   // المسار يُحسب من الدومين نفسه، فمستحيل أن يكتب ops في بيانات test
  if (!process.env.COOKIE_SECURE) process.env.COOKIE_SECURE = '1';
  if (!process.env.TZ) process.env.TZ = 'Africa/Cairo';
}

// 2026-12-18: تسجيل الأخطاء القاتلة قبل أي require — فشل الإقلاع نفسه يتكتب في api-errors.log بدل ما يضيع
try { require('./procsafe').install({ dir: process.env.DATA_DIR || path.join(__dirname, 'data') }); } catch (e) { try { console.error('procsafe', e.message); } catch (e2) {} }

const D = require('./db');
const { server } = require('./server');
const PORT = +process.env.PORT || 3000;

const pw = D.ensureAdmin();
require('./hr').backfill();   // كل مستخدم له سجل موظف (المستخدمون القدام يأخذون موظفًا مرة واحدة)
if (pw) console.log(`\n=== تم إنشاء مستخدم admin ===\nكلمة المرور: ${pw}\n(غيّرها بعد أول دخول)\n`);
server.listen(PORT, () => console.log(`Server on :${PORT}  data=${D.DATA_DIR}`));
D.backup();
setInterval(() => D.backup(), 24 * 3600 * 1000).unref(); require('./activity').start(); require('./automation').start();
// بوتات تليجرام: على Hostinger التشغيل يدخل من هذا الملف لا من server.js، فالبلوك الذي داخل `if (require.main === module)`
// في server.js لا يُنفَّذ أصلًا — أي أنه بدون هذه السطور لا تعمل البوتات الثلاثة أبدًا.
require('./telegrambot').start(); require('./advisorbot').start(); require('./chatbot').start();
setInterval(() => require('./payreview').tick().catch(() => {}), 60 * 1000).unref();   // ملخص الدفعات المعلّقة (قرار ٩ ديسمبر ٢٠٢٦)
try { require('./weighmatch').start(); } catch (e) { console.error('weighmatch start', e.message); }
try { require('./collect').start(); } catch (e) { console.error('collect start', e.message); }   // 2026-12-19: مسح التحصيل اليومي (تذكير/تأخير/تحذير/إيقاف)   // القفل التلقائي بعد ٢٤ ساعة بدون تأكيد العميل (قرار محمد ٩ ديسمبر ٢٠٢٦)   // تذكيرات النشاطات والأتمتة كل دقيقة
const stop = () => { server.close(() => process.exit(0)); setTimeout(() => process.exit(0), 3000); };
process.on('SIGTERM', stop); process.on('SIGINT', stop);
