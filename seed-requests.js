/* seed-requests.js — بذور سجل الطلبات من المهام المفتوحة الحالية (88 بند).
   التشغيل من مجلد nodejs على تيست:
     DATA_DIR=/home/u203575446/domains/test.diziel.app/ops-data /opt/alt/alt-nodejs22/root/bin/node seed-requests.js
   idempotent: بيتخطى أي عنوان موجود بنفس source_ref. */
'use strict';
const R = require('./requests');
const D = require('./db');
R.ensure();

const ITEMS = [
 {
  "title": "تشغيل ديزل محليًا بنموذج قليل التكلفة ودخل حقيقي",
  "details": "",
  "source": "system",
  "source_ref": "todo:todo-01M83EH1AFPVH1GVJCPD14KK6F",
  "status": "working",
  "owner_label": "النظام",
  "created_at": "2026-11-23 05:37:11"
 },
 {
  "title": "تجهيز الوصول الآمن لأدوات ديزل",
  "details": "",
  "source": "system",
  "source_ref": "todo:todo-01M83HZA0FZ1RK8EM1SV795JJP",
  "status": "working",
  "owner_label": "طرف خارجي",
  "created_at": "2026-11-23 06:37:24"
 },
 {
  "title": "فكرة إبداعية خارج الصندوق لبناء هوية ديزل",
  "details": "",
  "source": "telegram",
  "source_ref": "todo:todo-01M8AQ8CDSAC7TMZC7CX04YYZ1",
  "status": "waiting",
  "owner_label": "محمد",
  "created_at": "2026-11-26 01:24:26"
 },
 {
  "title": "خطة تسويق اسم الحديدي لخدمة نقل عاجلة للمنشآت الصغيرة (بدون ديزل حاليًا)",
  "details": "",
  "source": "telegram",
  "source_ref": "todo:todo-01M8AQSZQ1ZVKRBJEEQB4RYDNP",
  "status": "waiting",
  "owner_label": "محمد",
  "created_at": "2026-11-26 01:34:02"
 },
 {
  "title": "مواصفات تطبيق ديزل كاملة (أدوار، صلاحيات، طلبات، تتبع)",
  "details": "",
  "source": "system",
  "source_ref": "todo:todo-01M8B3KSCKRQDRBG52YHWJJC50",
  "status": "working",
  "owner_label": "طرف خارجي",
  "created_at": "2026-11-26 05:00:22"
 },
 {
  "title": "خطة اختبار ديزل مكتوبة ومنفذة (الاستاف زر بزر ثم التطبيقات)",
  "details": "",
  "source": "telegram",
  "source_ref": "todo:todo-01M8JB2QHJS3ZJFPNCZXSECSFB",
  "status": "waiting",
  "owner_label": "محمد",
  "created_at": "2026-11-29 00:25:33"
 },
 {
  "title": "وكيل يبحث بره ويقترح تحسينات برمجية لديزل (أسبوعيًا)",
  "details": "",
  "source": "system",
  "source_ref": "todo:todo-01M8M1P7BWKDB77N2NA27RS49H",
  "status": "working",
  "owner_label": "النظام",
  "created_at": "2026-11-29 16:19:55"
 },
 {
  "title": "تتبع دفعات الإصلاح داخل نظام ديزل (بدل Notion)",
  "details": "",
  "source": "telegram",
  "source_ref": "todo:todo-01M8M215HGTWWEAFY4AAQHRYNR",
  "status": "waiting",
  "owner_label": "محمد",
  "created_at": "2026-11-29 16:25:53"
 },
 {
  "title": "هيكل موظفين agents ومدير تنفيذي لديزل + التكلفة الشهرية + خدمة تطوير للغير",
  "details": "",
  "source": "system",
  "source_ref": "todo:todo-01M8M3AZSR9SNWN1WB65194PPT",
  "status": "working",
  "owner_label": "النظام",
  "created_at": "2026-11-29 16:48:44"
 },
 {
  "title": "مواصفات البوليصة الإلكترونية داخل نظام ديزل",
  "details": "",
  "source": "telegram",
  "source_ref": "todo:todo-01M8RHG8GJY57FFN0483W2082N",
  "status": "waiting",
  "owner_label": "محمد",
  "created_at": "2026-12-01 10:13:14"
 },
 {
  "title": "تنفيذ برومبت المشروع الرقمي (٤ أجزاء، ٥٠ مهمة)",
  "details": "",
  "source": "telegram",
  "source_ref": "todo:todo-01M8S08YFSQZXGQCEM8SYZPRJG",
  "status": "waiting",
  "owner_label": "محمد",
  "created_at": "2026-12-01 14:31:23"
 },
 {
  "title": "خطة قناة يوتيوب عن النقل والشحن بالمصري (بعد انتهاء الموقع)",
  "details": "",
  "source": "system",
  "source_ref": "todo:todo-01M8SJZ69EAF5QKYZGWSPP0AMP",
  "status": "working",
  "owner_label": "النظام",
  "created_at": "2026-12-01 19:58:07"
 },
 {
  "title": "تصحيح ادعاءات صفحة الهبوط (مخاطر قانونية)",
  "details": "",
  "source": "system",
  "source_ref": "todo:todo-01M8WYYDPX074BV8VQNJ076YNP",
  "status": "working",
  "owner_label": "النظام",
  "created_at": "2026-12-03 03:25:08"
 },
 {
  "title": "ربط السائق بالشاحنة: تطبيق القواعد العشرة",
  "details": "",
  "source": "system",
  "source_ref": "todo:todo-01M8Y2B3YQ2ZR8Z7S02NAKB6BT",
  "status": "working",
  "owner_label": "النظام",
  "created_at": "2026-12-03 13:43:44"
 },
 {
  "title": "شاشة إدارة التحقق بخطوتين (حالة، تفعيل، أكواد طوارئ، إيقاف) في النظام",
  "details": "",
  "source": "telegram",
  "source_ref": "todo:todo-01M8Y9NGN6G4HKF4EACHCH43M0",
  "status": "waiting",
  "owner_label": "محمد",
  "created_at": "2026-12-03 15:51:45"
 },
 {
  "title": "توحيد ٨ قوائم أسعار و١٥ كشف حساب في ملف منظم + مواصفات الأعمدة",
  "details": "",
  "source": "telegram",
  "source_ref": "todo:todo-01M8YDXFT3XRS1VWJ2XMJRP6EV",
  "status": "waiting",
  "owner_label": "محمد",
  "created_at": "2026-12-03 17:06:00"
 },
 {
  "title": "وحدة تسعير داخل النظام بمعادلة من أرقام ٣ شهور تشغيل حقيقية",
  "details": "",
  "source": "system",
  "source_ref": "todo:todo-01M8YEZS1NFVFMZ8PETENWEXJM",
  "status": "working",
  "owner_label": "النظام",
  "created_at": "2026-12-03 17:24:44"
 },
 {
  "title": "تدفق عرض السعر المرقم: تسويق ← مبيعات ← عرض ← عمليات ← فاتورة مرقمة",
  "details": "",
  "source": "telegram",
  "source_ref": "todo:todo-01M8YQTNBDTD3MNCZWCPAJKD6K",
  "status": "waiting",
  "owner_label": "محمد",
  "created_at": "2026-12-03 19:59:13"
 },
 {
  "title": "مفهوم صفحة هبوط ديزل بأسلوب Callistox + اقتراحات النظام والموقع",
  "details": "",
  "source": "telegram",
  "source_ref": "todo:todo-01M8YQX4PKMRYAW54FADY95YGZ",
  "status": "waiting",
  "owner_label": "محمد",
  "created_at": "2026-12-03 20:00:35"
 },
 {
  "title": "إصلاح قفل طباعة البوليصة (print gate) + إضافة قاعدة المحاسب للشروط",
  "details": "",
  "source": "telegram",
  "source_ref": "todo:todo-01M8YT82DG0X9G2SNZW88J4C6K",
  "status": "waiting",
  "owner_label": "محمد",
  "created_at": "2026-12-03 20:41:30"
 },
 {
  "title": "قائمة القرارات المجمعة — المهم فوق والفرعي تحت",
  "details": "",
  "source": "system",
  "source_ref": "todo:todo-01M8Z16FG1S5DJ96AZP44Q35DC",
  "status": "working",
  "owner_label": "النظام",
  "created_at": "2026-12-03 22:42:58"
 },
 {
  "title": "صفحة شركاء ديزل (منهجية الدراسة + صفر مصروف)",
  "details": "",
  "source": "telegram",
  "source_ref": "todo:todo-01M8Z3ZPR5VS9HHSQC5KC6YWQ2",
  "status": "waiting",
  "owner_label": "محمد",
  "created_at": "2026-12-03 23:31:41"
 },
 {
  "title": "رفع تطبيقات ديزل على Google Play",
  "details": "",
  "source": "telegram",
  "source_ref": "todo:todo-01M8ZBH6G8YYAAP6SPVCMN7SF7",
  "status": "waiting",
  "owner_label": "محمد",
  "created_at": "2026-12-04 01:43:35"
 },
 {
  "title": "إعادة صياغة كل نقطة وكل صورة في إعلانات وبروفايل وموقع ديزل",
  "details": "",
  "source": "system",
  "source_ref": "todo:todo-01M8ZD4G3JFP1NAF7AA9NH7DG6",
  "status": "working",
  "owner_label": "النظام",
  "created_at": "2026-12-04 02:11:36"
 },
 {
  "title": "مخطط حالات الشحنة التفاعلي (ألوان + سحب + قفل عند الإتمام)",
  "details": "",
  "source": "system",
  "source_ref": "todo:todo-01M8ZDD9TS7HP2PVNAVZSZX4PK",
  "status": "working",
  "owner_label": "النظام",
  "created_at": "2026-12-04 02:16:24"
 },
 {
  "title": "خطة كلمات SEO لموقع ديزل + خريطة الصفحات",
  "details": "",
  "source": "telegram",
  "source_ref": "todo:todo-01M8ZEG73RFADB3RCV3ENESB3G",
  "status": "waiting",
  "owner_label": "محمد",
  "created_at": "2026-12-04 02:35:28"
 },
 {
  "title": "تنضيف السيرفر: جرد كامل وقايمة حذف بموافقة محمد",
  "details": "",
  "source": "telegram",
  "source_ref": "todo:todo-01M8ZETFMFYTE31VY8JK0YB8HZ",
  "status": "waiting",
  "owner_label": "محمد",
  "created_at": "2026-12-04 02:41:05"
 },
 {
  "title": "سلسلة «النقل دايرة التنمية» — ٧ حلقات",
  "details": "",
  "source": "telegram",
  "source_ref": "todo:todo-01M8ZHAGN6K7J70WDAD8ZV3Z94",
  "status": "waiting",
  "owner_label": "محمد",
  "created_at": "2026-12-04 03:24:47"
 },
 {
  "title": "مراجعة صارمة وتنظيف الكود + إثبات الـ34 بند",
  "details": "",
  "source": "system",
  "source_ref": "todo:todo-01M8ZM98SJSKQSRRD1HH888HQE",
  "status": "working",
  "owner_label": "النظام",
  "created_at": "2026-12-04 04:16:32"
 },
 {
  "title": "تأمين حسابات الأدمن (2FA + الحسابات التجريبية)",
  "details": "",
  "source": "telegram",
  "source_ref": "todo:todo-01M8ZMYEN6RC1NX5MQHY331NNM",
  "status": "waiting",
  "owner_label": "محمد",
  "created_at": "2026-12-04 04:28:06"
 },
 {
  "title": "تشديد الرقابة على الحسابات المالية",
  "details": "",
  "source": "system",
  "source_ref": "todo:todo-01M8ZN1E5P48NDPGRJRT1PMB9M",
  "status": "working",
  "owner_label": "النظام",
  "created_at": "2026-12-04 04:29:44"
 },
 {
  "title": "كل دور يشوف بنود قسمه بس في صفحة الخطط",
  "details": "",
  "source": "system",
  "source_ref": "todo:todo-01M8ZN5197C92JR33RN4JXSAGQ",
  "status": "working",
  "owner_label": "النظام",
  "created_at": "2026-12-04 04:31:42"
 },
 {
  "title": "إصلاح isOwner: تفشل مقفولة لو جدول المالكين فضى",
  "details": "",
  "source": "system",
  "source_ref": "todo:todo-01M8ZNDRR9G628C8F7663TKH1S",
  "status": "working",
  "owner_label": "النظام",
  "created_at": "2026-12-04 04:36:28"
 },
 {
  "title": "مراجع مستقل يراجع ورا الأدمن كل يوم",
  "details": "",
  "source": "system",
  "source_ref": "todo:todo-01M8ZPQMPCNFF7G2PFVQQ42X43",
  "status": "working",
  "owner_label": "النظام",
  "created_at": "2026-12-04 04:59:20"
 },
 {
  "title": "مراجعة المسميات والوصف والتدقيق والمساعدة في النظام",
  "details": "",
  "source": "telegram",
  "source_ref": "todo:todo-01M8ZQ3Z77NWJH1QG7E1Q3TP95",
  "status": "waiting",
  "owner_label": "محمد",
  "created_at": "2026-12-04 05:06:04"
 },
 {
  "title": "قسم عربيات ديزل: أصول وصيانة وقطع غيار",
  "details": "",
  "source": "telegram",
  "source_ref": "todo:todo-01M8ZR5YYNQAK4KYPV16Z21CWX",
  "status": "waiting",
  "owner_label": "محمد",
  "created_at": "2026-12-04 05:24:38"
 },
 {
  "title": "غرفة العمليات: ٤ بوابات + الواقف النهاردة",
  "details": "",
  "source": "system",
  "source_ref": "todo:todo-01M8ZS8GVDEDY8WRRWH3YFQX8H",
  "status": "working",
  "owner_label": "النظام",
  "created_at": "2026-12-04 05:43:30"
 },
 {
  "title": "حساب جوجل مخصص لديزل على دومين diziel.eg",
  "details": "",
  "source": "telegram",
  "source_ref": "todo:todo-01M8ZSH7136C4Q2TT8EKW2WFF6",
  "status": "waiting",
  "owner_label": "محمد",
  "created_at": "2026-12-04 05:48:15"
 },
 {
  "title": "مكان للمالك والوكيل لإدارة عربيته ومصاريفها داخل أسطوله",
  "details": "",
  "source": "telegram",
  "source_ref": "todo:todo-01M90W23JEYT92ZDZ0JAA17M1J",
  "status": "waiting",
  "owner_label": "محمد",
  "created_at": "2026-12-04 15:51:40"
 },
 {
  "title": "ترخيص UTRA 1421/2025 متجدد ومحدّث في جدول الأرقام",
  "details": "",
  "source": "telegram",
  "source_ref": "todo:todo-01M90W2HBXPV4GT7YNGPVPDBKK",
  "status": "waiting",
  "owner_label": "محمد",
  "created_at": "2026-12-04 15:51:55"
 },
 {
  "title": "لون تحذير لأي تاريخ انتهاء: أصفر قبل، أحمر بعد",
  "details": "",
  "source": "telegram",
  "source_ref": "todo:todo-01M90WVJHQ289NGBSH75PMR395",
  "status": "waiting",
  "owner_label": "محمد",
  "created_at": "2026-12-04 16:05:35"
 },
 {
  "title": "خريطة إحداثيات لكل معمل وكل وجهة + كيلومترات الطريق",
  "details": "",
  "source": "system",
  "source_ref": "todo:todo-01M90X940KY7BKAY7XCWXQPB35",
  "status": "working",
  "owner_label": "النظام",
  "created_at": "2026-12-04 16:12:59"
 },
 {
  "title": "تقرير الفريق مجمّع لمحمد + خطة التسويق",
  "details": "",
  "source": "system",
  "source_ref": "todo:todo-01M90XR668ZKQN63C37E6SGHD0",
  "status": "working",
  "owner_label": "النظام",
  "created_at": "2026-12-04 16:21:13"
 },
 {
  "title": "مراقبة IT والتسويق شغالة وبتوصل لمحمد",
  "details": "",
  "source": "system",
  "source_ref": "todo:todo-01M90Z5ZAVES1WMBJ3HNYKZYX7",
  "status": "working",
  "owner_label": "النظام",
  "created_at": "2026-12-04 16:46:13"
 },
 {
  "title": "خطة تجهيز السواقين وأصحاب العربيات (المؤدي) قبل العميل",
  "details": "",
  "source": "system",
  "source_ref": "todo:todo-01M90ZV2HRG72ZY8X7XNPSMXQA",
  "status": "working",
  "owner_label": "النظام",
  "created_at": "2026-12-04 16:57:44"
 },
 {
  "title": "مراجعة كل كلمة في موقع ديزل من زاوية تسويق ومبيعات",
  "details": "",
  "source": "system",
  "source_ref": "todo:todo-01M911FZ1SX9PH3KZ7J316K1ZK",
  "status": "working",
  "owner_label": "النظام",
  "created_at": "2026-12-04 17:26:37"
 },
 {
  "title": "صياغة بنود المسؤولية في عقود الناقل والسائق وشروط العميل",
  "details": "",
  "source": "system",
  "source_ref": "todo:todo-01M911QQS88SEZ3J9JB5VK24HR",
  "status": "working",
  "owner_label": "النظام",
  "created_at": "2026-12-04 17:30:52"
 },
 {
  "title": "مراجع لكل وظيفة قبل ما الشغل يوصل لمحمد",
  "details": "",
  "source": "system",
  "source_ref": "todo:todo-01M91323M46T8NM6CTJN6KEYPV",
  "status": "working",
  "owner_label": "النظام",
  "created_at": "2026-12-04 17:54:00"
 },
 {
  "title": "تجهيز تسجيل الدخول بجوجل: ٥ خطوات تقنية",
  "details": "",
  "source": "system",
  "source_ref": "todo:todo-01M913GPQ49G1NJ348T2P4XDY6",
  "status": "working",
  "owner_label": "النظام",
  "created_at": "2026-12-04 18:01:59"
 },
 {
  "title": "عروض تأمين على البضاعة (سنوي ولكل شحنة)",
  "details": "",
  "source": "system",
  "source_ref": "todo:todo-01M913JWW5S169Q6168HMRWVKC",
  "status": "working",
  "owner_label": "النظام",
  "created_at": "2026-12-04 18:03:11"
 },
 {
  "title": "دليل الأعطال والبدائل + قائمة المشاكل المتوقعة + تقليل الأسئلة على محمد",
  "details": "",
  "source": "system",
  "source_ref": "todo:todo-01M9140YF3MKGM1JNGYTNEBSQ3",
  "status": "working",
  "owner_label": "النظام",
  "created_at": "2026-12-04 18:10:51"
 },
 {
  "title": "مراجعة حسابات لملف الأسعار (مسؤول الحسابات)",
  "details": "",
  "source": "system",
  "source_ref": "todo:todo-01M9148HTH003Z6XSVYVZAWJ2B",
  "status": "working",
  "owner_label": "النظام",
  "created_at": "2026-12-04 18:15:00"
 },
 {
  "title": "مساعد ذكي داخل نظام ديزل يعرف كل شاشة وكل زرار وكل حالة",
  "details": "",
  "source": "system",
  "source_ref": "todo:todo-01M9178KV34QDB6JWS529CEGVQ",
  "status": "working",
  "owner_label": "النظام",
  "created_at": "2026-12-04 19:07:28"
 },
 {
  "title": "نظام تصميم واحد للتطبيقات الأربعة + تحديث الخطط والأدلة على نفس الشكل",
  "details": "",
  "source": "system",
  "source_ref": "todo:todo-01M91DGW6AY5KP2B78XYWBSWF7",
  "status": "working",
  "owner_label": "النظام",
  "created_at": "2026-12-04 20:56:50"
 },
 {
  "title": "شاشة مقر الشركة داخل النظام مربوطة بالمهام والرحلات",
  "details": "",
  "source": "system",
  "source_ref": "todo:todo-01M91DM5X30S147Y17TASHBCSQ",
  "status": "working",
  "owner_label": "النظام",
  "created_at": "2026-12-04 20:58:38"
 },
 {
  "title": "نشر صفحة الشركاء الجديدة + endpoint تسجيل الموردين",
  "details": "",
  "source": "system",
  "source_ref": "todo:todo-01M91DR1WD67V76XPMBMT2W3RA",
  "status": "working",
  "owner_label": "النظام",
  "created_at": "2026-12-04 21:00:45"
 },
 {
  "title": "فيديوهات تعليم قصيرة بصوت مصري للسواق والعمليات",
  "details": "",
  "source": "system",
  "source_ref": "todo:todo-01M91E1SKNRH86HQKC6PG14B4Z",
  "status": "working",
  "owner_label": "النظام",
  "created_at": "2026-12-04 21:06:05"
 },
 {
  "title": "تقسيم كل القوايم لمورد عام ومورد فرد في النظام",
  "details": "",
  "source": "telegram",
  "source_ref": "todo:todo-01M91GCS1QREN9ZNEMRNR06ZQB",
  "status": "waiting",
  "owner_label": "محمد",
  "created_at": "2026-12-04 21:47:02"
 },
 {
  "title": "توقيت مستقل لكل مرحلة في النقلة + تأكيد العزل في النظام كله",
  "details": "",
  "source": "telegram",
  "source_ref": "todo:todo-01M91GN8ZANV6770F3563RP94C",
  "status": "waiting",
  "owner_label": "محمد",
  "created_at": "2026-12-04 21:51:40"
 },
 {
  "title": "شاشة أنواع الشحنات: زرار إضافة نوع + تسمية المركبات المطابقة",
  "details": "",
  "source": "system",
  "source_ref": "todo:todo-01M91GT96QMAGHBTPNS0Q4T0XE",
  "status": "working",
  "owner_label": "النظام",
  "created_at": "2026-12-04 21:54:24"
 },
 {
  "title": "إمكانية تتبع أي مستخدم من خريطة الأجهزة",
  "details": "",
  "source": "system",
  "source_ref": "todo:todo-01M91GYG3A7TWGGE21Q3ZR688Y",
  "status": "working",
  "owner_label": "النظام",
  "created_at": "2026-12-04 21:56:42"
 },
 {
  "title": "تصميم بوليصة جديد: QR + مراحل الرحلة + المدفوعات + تأكيد كل مستخدم",
  "details": "",
  "source": "system",
  "source_ref": "todo:todo-01M91H3DSYD7JYHX6S4AH7JEGG",
  "status": "working",
  "owner_label": "النظام",
  "created_at": "2026-12-04 21:59:24"
 },
 {
  "title": "تأكيد وصول استرداد 34.27 دولار على كارت 1612 (قضية 77191435)",
  "details": "",
  "source": "system",
  "source_ref": "todo:todo-01M91X02QZZPN204MMXG7GQ34Q",
  "status": "working",
  "owner_label": "طرف خارجي",
  "created_at": "2026-12-05 01:27:17"
 },
 {
  "title": "تنظيم ميلات diziel.eg@gmail.com: المهم يتعرف والغير مهم يتشال",
  "details": "",
  "source": "telegram",
  "source_ref": "todo:todo-01M91X1A0H5W3PNC1XCN3W7AHC",
  "status": "waiting",
  "owner_label": "محمد",
  "created_at": "2026-12-05 01:27:57"
 },
 {
  "title": "المقر التفاعلي لوكلاء الـAI جوه الداشبورد",
  "details": "",
  "source": "system",
  "source_ref": "todo:todo-01M920PJTQ78M5VANC12JCD1VX",
  "status": "working",
  "owner_label": "النظام",
  "created_at": "2026-12-05 02:32:00"
 },
 {
  "title": "وكيل صوت وأفاتار مكان دليل الاستخدام",
  "details": "",
  "source": "system",
  "source_ref": "todo:todo-01M921DD6213R9KXB6RGAMM1WS",
  "status": "working",
  "owner_label": "النظام",
  "created_at": "2026-12-05 02:44:28"
 },
 {
  "title": "تثبيت صوت الوكيل (Zubenelgenubi) في التطبيق",
  "details": "",
  "source": "telegram",
  "source_ref": "todo:todo-01M924070895N7H0GGV42DH7EF",
  "status": "waiting",
  "owner_label": "محمد",
  "created_at": "2026-12-05 03:29:41"
 },
 {
  "title": "مصمم مخصص لهوية ديزل وشاشات التطبيقات",
  "details": "",
  "source": "system",
  "source_ref": "todo:todo-01M929FK5H52RBKZ3QCTCBWMYC",
  "status": "working",
  "owner_label": "النظام",
  "created_at": "2026-12-05 05:05:28"
 },
 {
  "title": "مراجعة شاشات الويب فيو على الموبايل",
  "details": "",
  "source": "telegram",
  "source_ref": "todo:todo-01M92B1SCB5HSC5TQ64PJWDYB5",
  "status": "waiting",
  "owner_label": "محمد",
  "created_at": "2026-12-05 05:32:53"
 },
 {
  "title": "تسجيل ديزل كشركة على Microsoft Store",
  "details": "",
  "source": "telegram",
  "source_ref": "todo:todo-01M92BBGEBC1TCBMBE4PVQWW01",
  "status": "waiting",
  "owner_label": "محمد",
  "created_at": "2026-12-05 05:38:12"
 },
 {
  "title": "نسخة ويندوز من داشبورد ديزل على Microsoft Store",
  "details": "",
  "source": "telegram",
  "source_ref": "todo:todo-01M92BCERQ8V4VDTRQ3XZESPWX",
  "status": "waiting",
  "owner_label": "محمد",
  "created_at": "2026-12-05 05:38:43"
 },
 {
  "title": "فيديوهات تفاعلية لكل مرحلة وكل دور داخل التطبيق",
  "details": "",
  "source": "system",
  "source_ref": "todo:todo-01M92BQ4MAABWCJZHS5N6PMJXA",
  "status": "working",
  "owner_label": "النظام",
  "created_at": "2026-12-05 05:44:33"
 },
 {
  "title": "١٠٠ رحلة اختبار بكل السيناريوهات والحالات",
  "details": "",
  "source": "system",
  "source_ref": "todo:todo-01M92BS4WB2TVZRPJFE97AQE8G",
  "status": "working",
  "owner_label": "النظام",
  "created_at": "2026-12-05 05:45:38"
 },
 {
  "title": "تجهيز أدوات مجانية: Sentry + أوراكل ستيدج",
  "details": "",
  "source": "system",
  "source_ref": "todo:todo-01M92C0WRVHYAZR5GHMX0Y7WAD",
  "status": "working",
  "owner_label": "النظام",
  "created_at": "2026-12-05 05:49:52"
 },
 {
  "title": "أدوات التسويق مفتوحة وجاهزة (جوجل + فيسبوك + كانفا)",
  "details": "",
  "source": "system",
  "source_ref": "todo:todo-01M92D6Z2P4V08D4MTCT81VDRC",
  "status": "working",
  "owner_label": "النظام",
  "created_at": "2026-12-05 06:10:40"
 },
 {
  "title": "مراجعة IT كاملة (سيرفر، حسابات، أمان، باك أب، أدوات)",
  "details": "",
  "source": "telegram",
  "source_ref": "todo:todo-01M92F8VG3MHHKQC2KY6R9NSRS",
  "status": "waiting",
  "owner_label": "محمد",
  "created_at": "2026-12-05 06:46:39"
 },
 {
  "title": "تدقيق الكود + مراجعة الصياغة والقانوني والتسويقي والأخلاقي ومعايير الوصول",
  "details": "",
  "source": "telegram",
  "source_ref": "todo:todo-01M92FHG732B32MHRTB5TFMK24",
  "status": "waiting",
  "owner_label": "محمد",
  "created_at": "2026-12-05 06:51:22"
 },
 {
  "title": "دليل النظام الداخلي: كل شاشة وكل زرار + نسخة ويب",
  "details": "",
  "source": "system",
  "source_ref": "todo:todo-01M92G8H7RMNEBWX7CFT4H5XYV",
  "status": "working",
  "owner_label": "النظام",
  "created_at": "2026-12-05 07:03:57"
 },
 {
  "title": "طلب مجمع: العميل يوافق على كل عربية ويشوف الكل على الخريطة",
  "details": "",
  "source": "telegram",
  "source_ref": "todo:todo-01M92J2XDN1PN9E236FW7P3FWN",
  "status": "waiting",
  "owner_label": "محمد",
  "created_at": "2026-12-05 07:35:50"
 },
 {
  "title": "عارض مستندات محمي: رخصة السواق ورخصة العربية بدون تصوير شاشة",
  "details": "",
  "source": "system",
  "source_ref": "todo:todo-01M92KR2FXY1APV2YVF90GV9HF",
  "status": "working",
  "owner_label": "النظام",
  "created_at": "2026-12-05 08:04:52"
 },
 {
  "title": "فهرس المشروع الشامل — قرارات وملفات وصور ومصطلحات قابلة للبحث",
  "details": "",
  "source": "telegram",
  "source_ref": "todo:todo-01M92NZSMCJB44EYZ32WTB6TRC",
  "status": "waiting",
  "owner_label": "محمد",
  "created_at": "2026-12-05 08:44:02"
 },
 {
  "title": "شاشة الخطط التفاعلية بالشكل الجديد",
  "details": "",
  "source": "telegram",
  "source_ref": "todo:todo-01M92PXRNQVBT8CK09RVDHWCK6",
  "status": "waiting",
  "owner_label": "محمد",
  "created_at": "2026-12-05 09:00:24"
 },
 {
  "title": "الدليل العام تفاعلي للمستخدمين مع فيديوهات",
  "details": "",
  "source": "telegram",
  "source_ref": "todo:todo-01M92QZVVQMPD4ZPXNGPK3SC12",
  "status": "waiting",
  "owner_label": "محمد",
  "created_at": "2026-12-05 09:19:02"
 },
 {
  "title": "إرجاع صفحة الهبوط لشكلها غير المزدحم",
  "details": "",
  "source": "telegram",
  "source_ref": "todo:todo-01M92RG1RG9GJBKPY8JC5TS1NP",
  "status": "waiting",
  "owner_label": "محمد",
  "created_at": "2026-12-05 09:27:52"
 },
 {
  "title": "خطة عرض وتسويق + أفضل الشاشات لفيديوهات تسويقية",
  "details": "",
  "source": "system",
  "source_ref": "todo:todo-01M93HS1F35GYANKY81YH901V2",
  "status": "working",
  "owner_label": "النظام",
  "created_at": "2026-12-05 16:49:41"
 },
 {
  "title": "رقم واسم مستخدم لكل سواق بدل رقمه الشخصي",
  "details": "",
  "source": "system",
  "source_ref": "todo:todo-01M93HS2YYGTGPX0XK7409X2JB",
  "status": "working",
  "owner_label": "النظام",
  "created_at": "2026-12-05 16:49:42"
 },
 {
  "title": "رقم واسم مستخدم لكل سواق بدل رقمه الشخصي",
  "details": "",
  "source": "system",
  "source_ref": "todo:todo-01M93HSG3T0X9BNTCDF2C5W9EY",
  "status": "working",
  "owner_label": "النظام",
  "created_at": "2026-12-05 16:49:56"
 },
 {
  "title": "شاشة داخل النظام لكل الأوامر والطلبات بين محمد والنظام",
  "details": "نص محمد: «اعمل شاشة داخل النظام للأوامر والطلبات مابينا عشان انت بتوقع كلام وطلبات»",
  "source": "telegram",
  "source_ref": "tg:64409145",
  "status": "working",
  "owner_label": "النظام",
  "created_at": "2026-12-05 17:51:52"
 }
];

let added = 0, skipped = 0;
const has = D.db.prepare('SELECT id FROM dz_requests WHERE source_ref = ?');
const ins = D.db.prepare(`INSERT INTO dz_requests(ref, title, details, source, source_ref, status, owner_label, created_at, updated_at, done_at)
  VALUES ('', ?, ?, ?, ?, ?, ?, ?, ?, NULL)`);
const setRef = D.db.prepare("UPDATE dz_requests SET ref = 'REQ-' || printf('%03d', id) WHERE id = ?");
const ev = D.db.prepare('INSERT INTO dz_request_events(request_id, at, actor, kind, from_status, to_status, note) VALUES (?,?,?,?,?,?,?)');

D.tx(() => {
  for (const it of ITEMS) {
    if (has.get(it.source_ref)) { skipped++; continue; }
    const r = ins.run(it.title, it.details, it.source, it.source_ref, it.status, it.owner_label, it.created_at, it.created_at);
    const id = Number(r.lastInsertRowid);
    setRef.run(id);
    ev.run(id, it.created_at, 'النظام', 'created', null, it.status, 'اتسجل من سجل المهام المفتوحة');
    added++;
  }
});
D.bump();
console.log('seed done: added=' + added + ' skipped=' + skipped);
