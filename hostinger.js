'use strict';
// نقطة تشغيل لاستضافة Hostinger (Web Apps / Node.js).
// الاستضافة بتستبدل مجلد التطبيق مع كل نشر جديد، فلازم قاعدة البيانات تتحفظ خارجه.
// الملف ده بيحدد مجلد بيانات ثابت خارج مجلد النشر، وبيشغّل السيرفر حتى لو الاستضافة حمّلته عن طريق loader.
const path = require('node:path');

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
D.backup();
setInterval(() => D.backup(), 24 * 3600 * 1000).unref(); require('./activity').start(); require('./automation').start();
// بوتات تليجرام: على Hostinger التشغيل بيدخل من الملف ده مش من server.js، فالبلوك اللي جوه `if (require.main === module)`
// في server.js ما بيتنفذش خالص — يعني من غير السطور دي البوتات التلاتة عمرها ما بتشتغل.
require('./telegrambot').start(); require('./advisorbot').start(); require('./chatbot').start();
setInterval(() => require('./payreview').tick().catch(() => {}), 60 * 1000).unref();   // ملخص الدفعات المعلّقة (قرار ٩ ديسمبر ٢٠٢٦)
try { require('./weighmatch').start(); } catch (e) { console.error('weighmatch start', e.message); }   // القفل التلقائي بعد ٢٤ ساعة بدون تأكيد العميل (قرار محمد ٩ ديسمبر ٢٠٢٦)   // تذكيرات النشاطات والأتمتة كل دقيقة
const stop = () => { server.close(() => process.exit(0)); setTimeout(() => process.exit(0), 3000); };
process.on('SIGTERM', stop); process.on('SIGINT', stop);
