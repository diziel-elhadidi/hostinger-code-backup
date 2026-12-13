const D = require('./db');
require('./followups'); // ينشئ الجدول لو مش موجود
const n = D.db.prepare('SELECT COUNT(*) c FROM followups').get().c;
if (n > 0) { console.log('SKIP: followups already has', n, 'rows'); process.exit(0); }
const rows = [
  ['استرداد جوجل ٣٠٫٦٢ دولار', 'جوجل', '', '', '', '', '', 'مفتوح', 'قضية 77191435'],
  ['بلاغ أوراكل', 'أوراكل', '', '', '', '', '', 'مفتوح', 'بلاغ 26107-001589'],
  ['شهادة ختم تراست', 'تراست', '', '', '', '', '', 'مفتوح', ''],
  ['التميمي ومشاركوه — عرض سعر ثابت', 'التميمي ومشاركوه', '', 'اتبعت رسالة ١٠ ديسمبر ٩:٠٨م', '2026-12-10T21:08:00+02:00', 'عرض سعر ثابت بنطاق', '', 'مستني رد', 'infoegypt@tamimi.com'],
  ['شحاتة وشركاه — عرض سعر ثابت', 'شحاتة وشركاه', '', 'اتبعت رسالة ١٠ ديسمبر ٩:٠٨م', '2026-12-10T21:08:00+02:00', 'عرض سعر ثابت بنطاق', '', 'مستني رد', 'info@shehatalaw.com'],
  ['الديب وشركاه — عرض سعر ثابت', 'الديب وشركاه', '', 'اتبعت رسالة ١٠ ديسمبر ٩:٠٨م', '2026-12-10T21:08:00+02:00', 'عرض سعر ثابت بنطاق', '', 'مستني رد', 'mail@eldib.com'],
  ['حسونة وأبو علي — عرض سعر ثابت', 'حسونة وأبو علي', '', 'اتبعت رسالة ١٠ ديسمبر ٩:٠٨م', '2026-12-10T21:08:00+02:00', 'عرض سعر ثابت بنطاق', '', 'مستني رد', 'info@hassouna-abouali.com'],
];
const at = new Date().toISOString();
const ins = D.db.prepare('INSERT INTO followups(title,party,owner,last_action,last_action_at,next_step,due_date,status,evidence,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)');
for (const r of rows) ins.run(r[0], r[1], r[2], r[3], r[4], r[5], r[6], r[7], r[8], at, at);
console.log('INSERTED', D.db.prepare('SELECT COUNT(*) c FROM followups').get().c);
console.log(JSON.stringify(D.db.prepare('SELECT id,title,party,status,due_date,evidence FROM followups ORDER BY id').all(), null, 1));
