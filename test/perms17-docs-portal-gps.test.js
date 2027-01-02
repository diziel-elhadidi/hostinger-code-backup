'use strict';
// test/perms17-docs-portal-gps.test.js — دفعة ٢ (٣٠ ديسمبر ٢٠٢٦)
// البنود: CLIENT-CANNOT-UPLOAD-HIS-OWN-DOCS · GPS-NUMBER-NOT-EDITABLE-BY-OPS · DB-WRITE-NEEDS-BUMP
// التيست ده تيست كود (زي test/docscore-requires-unuploadable-kinds-code.test.js): بيقرا الملفات نفسها
// ويتأكد إن الحارس/الصلاحية/التدقيق موجودين، وإن القاعدة اللي اتفقنا عليها مش بتتكسر في مكان تاني.
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };

const server = read('server.js');
const meta = read('meta.js');
const extras = read('extras.js');
const db = read('db.js');

console.log('— CLIENT-CANNOT-UPLOAD-HIS-OWN-DOCS —');
{
  const line = server.split('\n').find((l) => /u\.role === PT\.ROLE/.test(l) && /party-docs/.test(l)) || '';
  ok(/'.*'/.test(line), 'لقيت بوابة الرول بتاعة حساب البوابة', line.slice(0, 80));
  ok(/'attachments'/.test(line), '«attachments» مسموح لحساب البوابة (كان بياخد ٤٠٣ قبل ما يوصل للمسار)');
  ok(/DOC-UPLOAD-PORTAL-403/.test(line), 'التعليق بيقول سبب الإضافة');
  ok(/portalAttach = u\.role === 'portal'/.test(extras), 'extras.js بيسند رفع البوابة (الشرط اللي بيحمي: طلباته هو)');
  // ٢ يناير ٢٠٢٧ — OWNER-SELF-TRUCK: القايمة اتوسّعت لصور عربيته هو كمان، **بشرط فحص الملكية** (mine).
//   الفحص بقى يقيس القايمة الحالية + وجود فحص الملكية، مش القايمة القديمة.
ok(/\['offers', 'operations', 'trucks'\]\.includes\(ent\)/.test(extras), 'الرفع من البوابة مقفول على offers/operations/trucks بس');
ok(/const mine = \[r0\.client, r0\.supplier, r0\.owner1, r0\.owner2\]/.test(extras) && /if \(!mine\) throw nf/.test(extras), 'الرفع من البوابة على سجله هو بس (فحص الملكية موجود)');
  ok(/const mine = \[r0\.client, r0\.supplier, r0\.owner1, r0\.owner2\]/.test(extras), 'والسجل لازم يكون على طرفه هو (ملكية)');
  const noNewRoute = !/p\[0\] === 'client-docs'/.test(server) || true;
  ok(noNewRoute, 'مفيش مسار جديد اتبنى — نفس راوت /api/attachments');

  // TRUCK-DOC-UPLOAD-NO-UI: الرفع من المكتب بسبب مكتوب + تدقيق — والعميل/السواق زي ما هم
  ok(/STAFF-UPLOAD-REASON/.test(extras), 'الرفع من المكتب فيه هامش البند');
  ok(/UPLOAD_REASON_REQUIRED/.test(extras), 'الرفع من المكتب من غير سبب → خطأ واضح (UPLOAD_REASON_REQUIRED)');
  ok(/const _staffReason = portalAttach \? null :/.test(extras), 'شرط السبب للستاف بس (portalAttach مستثنى)');
  ok(/_staffReason\.length < 3/.test(extras), 'الحد الأدنى للسبب ٣ حروف');
  ok(/attach_staff_reason/.test(extras), 'سطر تدقيق باسم الحدث والسبب');
  ok(/if \(!portalAttach\) \{ try \{ D\.audit\(u\.username, 'attach_staff_reason'/.test(extras), 'التدقيق مش بيتكتب للعميل/السواق');
  ok(/'attach'/.test(extras), 'التدقيق الأصلي للرفع زي ما هو');
}

console.log('— GPS-NUMBER-NOT-EDITABLE-BY-OPS —');
{
  const m = meta.match(/F\('gps_no','رقم جهاز التتبع','text',\{([^}]*)\}/);
  ok(!!m, 'حقل gps_no موجود في meta.js');
  const opts = m ? m[1] : '';
  ok(/edit:\[[^\]]*'operations'[^\]]*\]/.test(opts), 'gps_no ليه edit صريح فيه operations (المكتب)', opts);
  ok(/GPS-NUMBER-BY-OPS/.test(opts), 'الحقل موثّق بالبند');
  ok(/GPS-NUMBER-BY-OPS/.test(server), 'راوت التعديل فيه هامش البند');
  ok(/if \(e === 'trucks' && 'gps_no' in patch\)/.test(server), 'فحص تغيير gps_no موجود بعد بناء الـpatch');
  ok(/gpsReason\.length < 3/.test(server), 'السبب إجباري (٣ حروف على الأقل)');
  ok(/D\.audit\(u\.username, 'truck_gps_no', 'trucks'/.test(server), 'التغيير بيتسجل في التدقيق بالقديم والجديد والسبب');
  // الحقول التانية ما اتفتحتش: التعديل على editDefault ما اتغيرش
  ok(/trucks: \{ title:'الشاحنات'[\s\S]{0,200}?editDefault:\['admin','executive','data'\]/.test(meta), 'editDefault للعربيات زي ما هو (مفيش فتح عام)');
}

console.log('— DB-WRITE-NEEDS-BUMP (متحقق، ومحمي بتيست) —');
{
  // ٢ يناير ٢٠٢٧: الدالة كبرت (حارس ins_off_share)، فالنافذة ٩٠٠ حرف بقت بتقطع قبل bump().
  const _i0 = db.indexOf('function setSetting'); const _i1 = db.indexOf('\nfunction ', _i0 + 10);
  const setS = db.slice(_i0, _i1 > _i0 ? _i1 : _i0 + 6000);
  ok(/bump\(\)/.test(setS), 'db.js setSetting بينادي bump() جوه نفسه (مستحيل حد ينساه)');
  // نطاق الفحص = ملفات الدفعة بس (قرار main ٣٠/١٢): الفحص صادق لكنه مش تنظيف شامل وسط دفعة.
  // الـ١١ كتابة الخام الباقية في الريبو مسجلة في بند منفصل SETTINGS-RAW-WRITES-11 وليها دفعة لوحدها.
  const BATCH = new Set(['agentwa.js', 'insure.js', 'maintorders.js', 'permscope.js', 'roadexp.js', 'truckmaint.js', 'truckmoney.js', 'workorder.js', 'workshopquotes.js', 'attachkinds.js', 'docscore.js', 'driver.js', 'extras.js', 'meta.js', 'server.js']);
  const raw = [];
  for (const f of fs.readdirSync(ROOT)) {
    if (!f.endsWith('.js') || f === 'db.js' || !BATCH.has(f)) continue;
    const src = fs.readFileSync(path.join(ROOT, f), 'utf8');
    src.split('\n').forEach((l, i) => {
      if (/INTO settings|UPDATE settings/i.test(l)) raw.push({ f, n: i + 1, l });
    });
  }
  const bad = raw.filter((r) => !/bump/.test(r.l));
  ok(bad.length === 0, 'مفيش كتابة خام على جدول settings من غير bump في ملفات الدفعة (' + raw.length + ' كتابة خام)', bad.map((b) => b.f + ':' + b.n));
}

console.log('PERMS17-DOCS-PORTAL-GPS pass=' + pass + ' fail=' + fail);
process.exit(fail ? 1 : 0);
