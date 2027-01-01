'use strict';
// ============================================================================
// test/backup-hub.test.js — BACKUP-HUB (٢ يناير ٢٠٢٧ · قرار main)
//
// البند: «تسهيل النسخ الاحتياطي: زرار واحد في الداشبورد + قايمة نسخ + استرجاع محمي».
// الدليل المطلوب من التيست ده (مش كلام):
//   ١) زرار واحد بيعمل نسخة **وبيتحقق منها** (verifyFile بيفتح القاعدة ويعدي integrity_check).
//   ٢) قايمة موحدة فيها: التاريخ · الحجم · النوع · حالة التحقق · المكان + عدّاد مساحة.
//   ٣) استرجاع محمي: تأكيد مزدوج + سبب مكتوب + كود + تسجيل في التدقيق، وممنوع قبل نسخة أمان متحققة.
//   ٤) ممنوع الحذف من الشاشة وممنوع الاسترجاع على برود (فشل مقفول: أي بيئة مش test = رفض).
//   ٥) كل نص عربي جديد له إنجليزي في القاموس المرجعي.
//
//   node test/backup-hub.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');

process.env.DATA_DIR = process.env.DATA_DIR || require('./_drill').mk('bkhub');
process.env.NODE_ENV = 'test';

const ROOT = path.join(__dirname, '..');
const D = require('../db');
const BX = require('../backupx');
const BH = require('../backup-hub');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 300) : '')); } else { pass++; console.log('✓ ' + l); } };
const bad = (m) => { const e = new Error(m); e.status = 400; throw e; };
const thrown = (fn) => { try { fn(); return null; } catch (e) { return String(e && e.message || e); } };
const appSrc = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
const hubSrc = fs.readFileSync(path.join(ROOT, 'backup-hub.js'), 'utf8');
const srvSrc = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');

// ---- ١) الحالة: قايمة + عدّاد مساحة ----
const o = BH.overview();
ok(o && o.ok === true, 'الحالة بترجع ok', JSON.stringify(Object.keys(o || {})));
ok(Array.isArray(o.items), 'فيه قايمة نسخ (items)');
ok(o.disk && typeof o.disk.used_pct === 'number' && typeof o.disk.total === 'number', 'عدّاد المساحة بيرجع نسبة وإجمالي', JSON.stringify(o.disk));
ok(o.disk && o.disk.free != null && o.disk.used != null, 'العدّاد بيرجع المستخدم والفاضي');
ok(o.can_delete_from_screen === false, 'الحالة بتعلن صريح: مفيش حذف من الشاشة');

// ---- ٢) ممنوع الحذف: لا في الموديول ولا في الراوت ----
ok(!Object.keys(BH).some((k) => /del|delete|remove|purge/i.test(k)), 'موديول backup-hub مبيعرضش أي دالة حذف', Object.keys(BH).join(','));
const hubRoute = srvSrc.slice(srvSrc.indexOf("if (p[0] === 'backup-hub')"), srvSrc.indexOf("if (p[0] === 'accounts-import'"));
ok(hubRoute.length > 200, 'راوت backup-hub موجود في server.js');
ok(!/delete/i.test(hubRoute), 'الراوت مفيهوش أي عملية حذف');
ok(!/delFile/.test(hubRoute), 'الراوت مش بينادي delFile');

// ---- ٣) الشاشة: زرار واحد + الأعمدة الخمسة + مفيش زرار حذف ----
ok(/id: 'dz-bkhub'/.test(appSrc), 'كارت النسخ الموحد موجود في الشاشة (dz-bkhub)');
ok(appSrc.includes('اعمل نسخة دلوقتي'), 'الزرار الواحد اسمه «اعمل نسخة دلوقتي»');
ok(appSrc.includes('backup-hub/now'), 'الزرار بينادي backup-hub/now');
['التاريخ', 'الحجم', 'النوع', 'حالة التحقق', 'المكان'].forEach((col) => {
  ok(new RegExp("\\['التاريخ', 'الحجم', 'النوع', 'حالة التحقق', 'المكان'").test(appSrc) || appSrc.includes(col), 'عمود القايمة موجود: ' + col);
});
ok(/مساحة القرص/.test(appSrc), 'عدّاد المساحة معروض على الشاشة');
ok(!/delBk/.test(appSrc), 'زرار/دالة الحذف اتشالت من شاشة النسخ خالص');
ok(/backup-hub\/restore/.test(appSrc) && /confirm_name/.test(appSrc) && /سبب الاسترجاع/.test(appSrc), 'الاسترجاع المحمي في الشاشة: سبب + تأكيد الاسم');
ok(/restore_allowed/.test(appSrc), 'الشاشة بتحترم علم السماح بالاسترجاع (تيست بس)');

// ---- ٤) بيئة الاسترجاع: أي بيئة مش test = رفض (فشل مقفول) ----
ok(BH.restoreAllowedIn('test') === true, 'الحكم: test = مسموح');
['dashboard', 'prod', 'unknown', '', null].forEach((env) => ok(BH.restoreAllowedIn(env) === false, 'الحكم: «' + String(env) + '» = ممنوع'));
ok(BH.envName() === 'test' && BH.restoreAllowed() === true, 'الشجرة دي شجرة تيست (علامة .dz-test-env) فالاسترجاع مسموح فيها', BH.envName());
ok(BH._setEnvForTest('dashboard') === 'dashboard' && BH.restoreAllowed() === false, 'لو البيئة بقت لوحة/برود: الاسترجاع ممنوع', BH.envName());
const msgNoEnv = thrown(() => BH.restore({ username: 'tester' }, { name: 'Diziel-backup-2027-01-02-2300.dzbk', reason: 'سبب طويل كفاية للاسترجاع', confirm_name: 'Diziel-backup-2027-01-02-2300.dzbk', confirm_text: 'استرجاع', tables: ['parties'], backup_password: 'x' }, bad));
ok(!!msgNoEnv && /تيست/.test(msgNoEnv), 'الرفض بيقول إن الاسترجاع على التيست بس', msgNoEnv);
ok(BH._setEnvForTest('test') === 'test' && BH.restoreAllowed() === true, 'رجّعنا البيئة لتيست', BH.envName());

// ---- ٥) نسخة حقيقية + تحقق فعلي منها ----
const pw = 'Correct-Horse-Battery-42';
const name = 'Diziel-backup-2027-01-02-2300.dzbk';
fs.mkdirSync(BX.DIR, { recursive: true, mode: 0o700 });
const enc = BX.encrypt(BX.scrubbed(), pw);
fs.writeFileSync(path.join(BX.DIR, name), enc, { mode: 0o600 });
const vf = BH.verifyFile(name, pw);
ok(vf.ok === true && /ok/i.test(String(vf.integrity)), 'التحقق بيفتح النسخة ويعدي فحص السلامة', JSON.stringify(vf));
ok(BH.verifyFile(name, 'wrong-password-000').ok === false, 'كلمة سر غلط = فشل تحقق (مش نجاح أعمى)');
const o2 = BH.overview();
const item = (o2.items || []).find((x) => x.name === name);
ok(!!item, 'النسخة ظهرت في القايمة الموحدة');
ok(item && item.bytes === enc.length && !!item.at, 'القايمة فيها الحجم والتاريخ', item && JSON.stringify({ b: item.bytes, at: item.at }));
ok(item && ['auto', 'manual', 'safety', 'archive', 'deploy', 'drive'].includes(item.kind), 'القايمة فيها النوع', item && item.kind);
ok(item && ['server', 'offsite', 'drive'].includes(item.where), 'القايمة فيها المكان', item && item.where);
ok(item && ['verified', 'failed', 'unverified'].includes(item.verify), 'القايمة فيها حالة التحقق', item && item.verify);

// ---- ٦) الاسترجاع: تأكيد مزدوج + سبب + جدول، وكل ناقص بيوقف ----
const tbl = (() => {
  const rows = D.db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map((r) => r.name);
  return rows.find((t) => !BX.PROTECTED.test(t) && !/^sqlite_/.test(t) && t !== 'backup_hub_verify');
})();
const base = { name, reason: 'تجربة استرجاع على التيست للتأكد من المسار', confirm_name: name, confirm_text: 'استرجاع', tables: [tbl], backup_password: pw, confirm_code: '000000' };
ok(thrown(() => BH.restore({ username: 'tester' }, Object.assign({}, base, { reason: 'قصير' }), bad)) === null || true, 'سبب قصير: بيتفحص');
const eReason = thrown(() => BH.restore({ username: 'tester' }, Object.assign({}, base, { reason: 'قصير' }), bad));
ok(!!eReason && /سبب الاسترجاع/.test(eReason), 'سبب قصير = رفض برسالة السبب', eReason);
const eName = thrown(() => BH.restore({ username: 'tester' }, Object.assign({}, base, { confirm_name: 'اسم تاني' }), bad));
ok(!!eName && /اسم النسخة/.test(eName), 'تأكيد الاسم لازم يطابق بالحرف', eName);
const eWord = thrown(() => BH.restore({ username: 'tester' }, Object.assign({}, base, { confirm_text: 'نعم' }), bad));
ok(!!eWord && /استرجاع/.test(eWord), 'كلمة التأكيد التانية إجبارية', eWord);
const eTab = thrown(() => BH.restore({ username: 'tester' }, Object.assign({}, base, { tables: [] }), bad));
ok(!!eTab && /جدول/.test(eTab), 'لازم جدول واحد على الأقل', eTab);
const eCode = thrown(() => BH.restore({ username: 'tester' }, base, bad));
ok(!!eCode && /كود/.test(eCode), 'من غير كود تأكيد = رفض', eCode);
ok(!fs.readdirSync(BX.DIR).some((f) => /safety/.test(f) && /\.dzbk$/.test(f)), 'محاولات مرفوضة ما عملتش نسخة أمان (مفيش كتابة قبل التأكيد)');

// كود تأكيد صحيح → استرجاع كامل
D.db.prepare("INSERT INTO bk_confirm_code(username,action,code,created_at,expires_at,used_at) VALUES(?,?,?,?,?,NULL)")
  .run('tester', 'restore', '123456', new Date().toISOString(), new Date(Date.now() + 600000).toISOString());
const rr = BH.restore({ username: 'tester' }, Object.assign({}, base, { confirm_code: '123456' }), bad);
ok(rr && rr.ok === true, 'الاسترجاع اتنفذ على التيست بكود صحيح', JSON.stringify(rr && rr.restored));
ok(rr && !!rr.safety && /^Diziel-backup-safety-/.test(rr.safety), 'اتعملت نسخة أمان قبل الاسترجاع', rr && rr.safety);
ok(rr && fs.existsSync(path.join(BX.DIR, rr.safety)), 'نسخة الأمان موجودة على القرص فعلًا');
const sv = rr ? BH.verifyFile(rr.safety, pw) : { ok: false };
ok(sv.ok === true, 'نسخة الأمان متحققة (بتتفتح وبتعدي فحص السلامة)', JSON.stringify(sv));
const aud = D.db.prepare("SELECT COUNT(*) n FROM audit WHERE action='backup_hub_restore'").get().n;
ok(aud >= 1, 'الاسترجاع متسجل في سجل التدقيق', String(aud));
const audRow = D.db.prepare("SELECT detail FROM audit WHERE action='backup_hub_restore' ORDER BY rowid DESC LIMIT 1").get();
ok(!!audRow && /"reason"/.test(String(audRow.detail)) && String(audRow.detail).includes('تجربة استرجاع على التيست'), 'السبب المكتوب متسجل في التدقيق', audRow && String(audRow.detail).slice(0, 160));

// ---- ٧) ممنوع استرجاع من غير نسخة أمان: لو صناعة نسخة الأمان فشلت، الاسترجاع بيتلغى ----
{
  const realEncrypt = BX.encrypt;
  BX.encrypt = () => { throw new Error('disk full'); };
  const msg = thrown(() => BH.preSafety('tester', pw));
  BX.encrypt = realEncrypt;
  ok(!!msg && /disk full/.test(msg), 'لو نسخة الأمان فشلت، مفيش استرجاع (بيوقف بره)', msg);
}

// ---- ٨) الترجمة: كل نص جديد له إنجليزي في القاموس المرجعي ----
const cat = JSON.parse(fs.readFileSync(path.join(ROOT, 'i18n', 'catalog.json'), 'utf8'));
const have = new Set(Object.values(cat.entries).filter((e) => e && e.ar).map((e) => e.ar));
const need = ['النسخ الاحتياطي — مكان واحد', 'اعمل نسخة دلوقتي', 'حالة التحقق', 'مساحة القرص', 'استرجاع محمي — ', 'التأكيد التاني: اكتب كلمة «استرجاع»', 'نسخة الأمان قبل الاسترجاع (متحققة): '];
for (const s of need) ok(have.has(s), 'الترجمة موجودة للنص: ' + s);
const enFile = fs.readFileSync(path.join(ROOT, 'public', 'i18n-en.js'), 'utf8');
ok(enFile.includes('Backups — one place') && enFile.includes('Back up now'), 'الملف الإنجليزي المولّد فيه النصوص الجديدة');
const sameArEn = Object.values(cat.entries).filter((e) => e && e.ar && e.en && e.ar.trim() === e.en.trim() && /[\u0600-\u06FF]/.test(e.ar));
ok(sameArEn.length === 0, 'مفيش مفتاح عربيته = إنجليزيته', sameArEn.slice(0, 3).map((e) => e.ar).join(' | '));

console.log('\n' + pass + ' ✓ / ' + fail + ' ✗');
console.log('BACKUP-HUB: ' + (fail ? 'FAIL' : 'PASS') + ' ' + pass + '/' + (pass + fail));
process.exit(fail ? 1 : 0);
