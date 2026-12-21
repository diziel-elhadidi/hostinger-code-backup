'use strict';
// بطاقة حالة التوثيق والأمان للمالك/الأدمن (طلب المالك 51011162 عبر Main): كل بند علامة مؤكد أو ناقص مع إرشاد. الذي لا يقدر النظام على فحصه (مثل التحقق بخطوتين على جيميل) يتأكد يدويًا.
const D = require('./db'), BX = require('./backupx');
D.db.exec('CREATE TABLE IF NOT EXISTS sec_confirm (k TEXT PRIMARY KEY, by TEXT, at TEXT, note TEXT)');
if (!D.db.prepare("SELECT 1 FROM sec_confirm WHERE k='gmail_2sv'").get()) D.db.prepare('INSERT INTO sec_confirm(k,by,at,note) VALUES(?,?,?,?)').run('gmail_2sv', 'المالك (عبر Main)', new Date().toISOString(), 'رسالة المالك 51013082 (عبر Main): التحقق بخطوتين مفعّل على diziel.eg@gmail.com ودخول جوجل متحقق منه');
D.db.exec('CREATE TABLE IF NOT EXISTS sec_platforms (id TEXT PRIMARY KEY, label TEXT NOT NULL, required INTEGER NOT NULL DEFAULT 1, sort INTEGER DEFAULT 100, hint TEXT)');
for (const [id, label, req, sort, hint] of [['desktop', 'متصفح الكمبيوتر', 1, 10, 'ادخل مرة من متصفح الكمبيوتر بحسابك.'], ['mobile_web', 'متصفح الموبايل', 1, 20, 'ادخل مرة من متصفح الموبايل بحسابك.'], ['webview', 'تطبيق WebView', 0, 30, 'يُسجَّل أول ما تدخل من تطبيق الـWebView (غير جاهز بعد: المرحلة 3).'], ['native', 'التطبيق الأصلي (Native)', 0, 40, 'يُسجَّل أول ما تدخل من التطبيق الأصلي (غير جاهز بعد: المرحلة 3).']]) if (!D.db.prepare('SELECT 1 FROM sec_platforms WHERE id=?').get(id)) D.db.prepare('INSERT INTO sec_platforms(id,label,required,sort,hint) VALUES(?,?,?,?,?)').run(id, label, req, sort, hint);
const MANUAL = { gmail_2sv: 'التحقق بخطوتين مفعّل على حساب جيميل المالك (diziel.eg@gmail.com)', offsite: 'نسخة احتياطية محفوظة خارج السيرفر في مكان آمن (جهازك أو تخزين منفصل)' };
function build() {
  const NI = require('./nightly').info(), owners = BX.ownerNames(), ow = owners.length ? D.db.prepare('SELECT username,email,totp_enabled,google_sub FROM users WHERE LOWER(username)=?').get(owners[0]) : null, conf = Object.fromEntries(D.db.prepare('SELECT * FROM sec_confirm').all().map(r => [r.k, r]));
  const staff = D.db.prepare("SELECT username,role,totp_enabled,must_change FROM users WHERE active=1 AND role NOT IN ('portal','driver','applicant','agent')").all(), adminsNo = staff.filter(x => x.role === 'admin' && !x.totp_enabled).map(x => x.username), ML = require('./mail'), dl = BX.status().download_age_days, gcid = !!D.getSettings().google_client_id;
  const I = (key, title, ok, how, link, extra) => Object.assign({ key, title, ok: !!ok, how: ok ? '' : how, link: ok ? '' : (link || '') }, extra || {});
  const items = [
    I('owner', 'حساب المالك موجود', !!ow, 'أنشئ حساب المالك من قسم حساب المالك في شاشة النسخ الاحتياطي. كلمة السر تكتبها بنفسك.', '#/backup', { act: 'افتح النسخ الاحتياطي' }),
    I('owner_email', 'إيميل المالك مسجل على حسابه', ow && /@/.test(ow.email || ''), 'سجّل إيميل المالك من شاشة المستخدمين (خطوة واحدة).', '#/users', { act: 'افتح المستخدمين' }),
    I('google_client', 'الدخول بحساب جوجل مفعّل', gcid, 'من الإعدادات، قسم جوجل: ضع كود العميل الخاص بجوجل.', '#/settings', { act: 'افتح الإعدادات' }),
    I('google_linked', 'حساب المالك مربوط بجوجل', ow && !!ow.google_sub, 'من شاشة الدخول: ادخل مرة واحدة بزر جوجل بإيميل المالك.', ''),
    I('owner_totp', 'تطبيق التحقق مفعّل على حساب المالك', ow && ow.totp_enabled, 'من ملفك الشخصي: فعّل تطبيق التحقق وامسح الكود بتطبيق زي Google Authenticator.', '#/profile', { act: 'افتح ملفي' }),
    I('admins_totp', 'كل المديرين عندهم تطبيق تحقق', !adminsNo.length, 'ناقص عند: ' + adminsNo.join('، ') + '. كل واحد يفعّله من ملفه الشخصي.', '#/users', { act: 'افتح المستخدمين' }),
    I('mail', 'الإيميل مظبوط لإرسال أكواد الدخول', !!ML.config(), 'من الإعدادات: اضبط الإيميل واعمل اختبار إرسال.', '#/settings', { act: 'افتح الإعدادات' }),
    I('nightly', 'النسخة الليلية شغالة ونجحت آخر مرة', NI.enabled && NI.last_ok === true && !NI.alert && NI.verify_ok !== false, NI.enabled ? (NI.alert ? 'تنبيه: ' + NI.alert.msg + ' ' : '') + 'آخر نسخة ' + (NI.last_ok === false ? 'فشلت: ' + (NI.last_note || '') : 'لم تعمل بعد. تعمل 12 س أو اضغط "شغّل نسخة الآن".') : 'فعّلها من شاشة النسخ الاحتياطي (قسم النسخة الليلية).', '#/backup', { act: 'افتح النسخ الاحتياطي' }),
    I('download', 'نزّلت نسخة على جهازك في آخر 7 أيام', dl != null && dl <= 7, dl == null ? 'لم تُنزّل أي نسخة على جهازك بعد.' : `آخر تنزيل من ${dl} يوم. نزّل نسخة جديدة.`, '#/backup', { act: 'نزّل نسخة الآن' }),
  ];
  const PL = D.db.prepare('SELECT * FROM sec_platforms ORDER BY sort,id').all(), seenRows = (() => { try { return D.db.prepare('SELECT user_id,platform,last_seen,n FROM device_platforms').all(); } catch { return []; } })();   // منصات كل حساب: متصفح كمبيوتر، متصفح موبايل، WebView، تطبيق أصلي (قابلة للإضافة). المطلوب منها بيحدده المالك
  for (const x of D.db.prepare("SELECT id,username,name FROM users WHERE active=1 AND role NOT IN ('portal','driver','applicant','agent') ORDER BY username LIMIT 60").all()) {
    const pls = PL.map(p => { const r = seenRows.find(y => y.user_id === x.id && y.platform === p.id); return { id: p.id, label: p.label, required: !!p.required, ok: !!r, last: r ? new Date(r.last_seen).toISOString().slice(0, 16).replace('T', ' ') : null, how: r ? '' : p.hint }; }), req = pls.filter(p => p.required), ok = req.length > 0 && req.every(p => p.ok);
    items.push({ key: 'dev:' + x.username, title: `منصات ${x.name || x.username} (${x.username})`, ok, device: true, username: x.username, platforms: pls, how: ok ? '' : 'ناقص: ' + req.filter(p => !p.ok).map(p => p.label).join('، '), link: '', detail: ok ? `${req.length} من ${req.length} منصة مطلوبة` : '' });
  }
  for (const [k, t] of Object.entries(MANUAL)) { const c = conf[k]; items.push({ key: k, title: t, ok: !!c, manual: true, how: c ? '' : 'النظام لا يستطيع فحص هذا. إن كنت متأكدًا فاضغط "أكّد".', link: '', by: c ? c.by : null, at: c ? c.at : null, note: c ? c.note : null }); }
  return { items, ok: items.filter(x => x.ok).length, total: items.length };
}
function platform(user, b, bad) {   // المالك يحدد المطلوب من المنصات أو يضيف منصة جديدة
  if (b.id) { const p = D.db.prepare('SELECT id FROM sec_platforms WHERE id=?').get(String(b.id)); if (!p) throw bad('منصة غير معروفة'); D.db.prepare('UPDATE sec_platforms SET required=? WHERE id=?').run(b.required ? 1 : 0, p.id); D.audit(user, 'sec_platform_required', 'settings', p.id, { required: !!b.required }); }
  else { const label = String(b.label || '').trim().slice(0, 60); if (label.length < 2) throw bad('اكتب اسم المنصة'); const id = 'p' + Date.now().toString(36); D.db.prepare('INSERT INTO sec_platforms(id,label,required,sort,hint) VALUES(?,?,?,?,?)').run(id, label, b.required ? 1 : 0, 100, 'تُسجَّل عندما يدخل الحساب من هذه المنصة (تحتاج ربط تعريف المنصة بالتطبيق).'); D.audit(user, 'sec_platform_add', 'settings', id, { label }); }
  return build();
}
function confirm(user, b, bad) { const k = String(b.key || ''); if (!MANUAL[k]) throw bad('بند غير معروف'); if (b.confirmed === false) D.db.prepare('DELETE FROM sec_confirm WHERE k=?').run(k); else D.db.prepare('INSERT OR REPLACE INTO sec_confirm(k,by,at,note) VALUES(?,?,?,?)').run(k, user, new Date().toISOString(), 'تأكيد يدوي من ' + user); D.audit(user, b.confirmed === false ? 'sec_unconfirm' : 'sec_confirm', 'settings', k, {}); return build(); }
module.exports = { build, confirm, platform };
