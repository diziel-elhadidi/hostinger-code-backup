#!/usr/bin/env node
'use strict';
// أداة تطبيق باتش «كود واسم مستخدم لكل سواق» — قرار محمد 2026-12-07 (تليجرام 72386704).
//
// بتشتغل جوّه مجلد تطبيق Node (اللي فيه server.js و portal.js و driver.js و public/app.js).
//
//   node apply-driver-identity.js                فحص فقط (dry-run) — مفيش أي كتابة
//   node apply-driver-identity.js --apply        تطبيق + نسخة احتياطية + node --check + تحديث كاش الواجهة + backfill
//   node apply-driver-identity.js --revert       رجوع لآخر نسخة احتياطية
//
// خيارات:
//   --dir PATH        مجلد التطبيق (افتراضي: المجلد الحالي)
//   --skip-backfill   متشغّلش توليد السواقين الموجودين بعد التطبيق
//   --no-cache-bump   متغيّرش رقم نسخة app.js في index.html
//
// الباتش بيلمس ٤ ملفات موجودة + ملف جديد (drvidentity.js لازم يكون موجود في نفس المجلد قبل التطبيق):
//   server.js      سطر تحميل مبكر واحد: الموديول يتجهّز قبل أي إنشاء سواق
//   portal.js      شرط واحد لفتح التواصل + اسم المستخدم بيتبعت للعميل في شاشة الرحلة
//   driver.js      تطبيق السواق بيشوف كوده واسم المستخدم بتاعه
//   public/app.js  شاشة الرحلة عند العميل: «السائق (اسم المستخدم)» + كود السواق، وهوية السواق في تطبيقه
//
// كل تعديل بيتم بمرساة نصية واحدة بالظبط. لو أي مرساة اتنفذت ٠ مرة أو أكتر من مرة، الأداة بتوقف
// من غير ما تكتب أي حاجة.

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execFileSync } = require('child_process');

const args = process.argv.slice(2);
const has = (f) => args.includes(f);
const valOf = (f, d) => { const i = args.indexOf(f); return i >= 0 && args[i + 1] ? args[i + 1] : d; };

const DIR = path.resolve(valOf('--dir', process.cwd()));
const APPLY = has('--apply');
const REVERT = has('--revert');

const stamp = () => new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14);
const BAK = (f) => f + '.bak-drvid-' + stamp();

// ---------------------------------------------------------------- التعديلات
const EDITS = [
  {
    id: 'server:early-load',
    file: 'server.js',
    find: "require('./codes');   // تحميل مبكر: يجهّز جدول phone_verify وعمود users.phone_verified عند كل تشغيل (مش أول ما حد يفتح)",
    replace:
      "require('./drvidentity');   // تحميل مبكر: كود السواق واسم المستخدم — عمودين + trigger للسواق الجديد + backfill للموجودين (قرار محمد 2026-12-07)\n" +
      "require('./codes');   // تحميل مبكر: يجهّز جدول phone_verify وعمود users.phone_verified عند كل تشغيل (مش أول ما حد يفتح)",
    why: 'الموديول يتجهّز مع بدء التشغيل، قبل أي سواق جديد',
  },
  {
    id: 'portal:start-gate',
    file: 'portal.js',
    find: "const contactOpen = (o) => !!o && ACTIVE.includes(o.status);   // الاتصال والواتساب بعد بداية الرحلة وبس",
    replace:
      "const contactOpen = (o) => !!o && OA.stateOf(o) === 'accepted';   // التواصل يفتح مع بداية الرحلة — نفس شرط opsaccept (موافقة المالك + قبول السواق)",
    why: 'شرط واحد لبداية الرحلة: لا تواصل ولا رقم قبل قبول السائق',
  },
  {
    id: 'portal:driver-username',
    file: 'portal.js',
    find: "  s.driver_name = (d && d.display_handle) || maskName(o.driver_name); s.driver_code = (d && d.driver_code) || o.driver || '';   // كود + اسم مستعار في البوابة كلها (مرحلة أولى)",
    replace:
      "  s.driver_name = (d && d.display_handle) || maskName(o.driver_name); s.driver_code = (d && d.driver_code) || o.driver || ''; s.driver_username = (d && d.display_handle) || '';   // كود + اسم مستخدم للعميل قبل بدء الرحلة، والرقم بيتكشف بعد البدء بس",
    why: 'شاشة رحلة العميل بتاخد اسم المستخدم صريح بدل ما تفكّه من الاسم',
  },
  {
    id: 'portal:driver-started-flag',
    file: 'portal.js',
    find: "s.driver_contact_open = (_st === 'accepted'); s.accept_state = _st; }",
    replace: "s.driver_contact_open = (_st === 'accepted'); s.driver_started = (_st === 'accepted'); s.accept_state = _st; }",
    why: 'الواجهة تعرف بدأت الرحلة ولا لأ من غير ما تعيد حساب الحالة',
  },
  {
    id: 'app:client-trip-identity',
    file: 'public/app.js',
    find: "row('السائق', s.driver_name), s.driver_code ? row('كود السائق', s.driver_code) : null,",
    replace: "row('السائق (اسم المستخدم)', s.driver_username || s.driver_name), s.driver_code ? row('كود السائق', s.driver_code) : null,",
    why: 'العميل يشوف اسم المستخدم والكود صريح، وصف الرقم بيظهر بعد بدء الرحلة بس',
  },
  {
    id: 'app:client-pending-copy',
    file: 'public/app.js',
    find: "'الرحلة ما زالت بانتظار موافقة المالك — تظهر بيانات السائق بعد قبول السائق.'",
    replace: "'الرحلة ما زالت بانتظار موافقة المالك — ترى كود السائق واسم المستخدم فقط، ويظهر الرقم بعد قبول السائق.'",
    why: 'نص السطر يطابق القاعدة: الكود والاسم ظاهرين، الرقم لأ',
  },
  {
    id: 'app:driver-header-identity',
    file: 'public/app.js',
    find: "h('div', { class: 'dz-sub' }, d.driver.name, h('small', {}, 'سائق'))",
    replace: "h('div', { class: 'dz-sub' }, d.driver.name, h('small', {}, 'سائق' + (d.driver.driver_code ? ' · ' + d.driver.driver_code : '') + (d.driver.username ? ' · ' + d.driver.username : '')))",
    why: 'السائق يرى كوده واسم المستخدم الذي يراه العميل',
  },
  {
    id: 'driver:home-identity',
    file: 'driver.js',
    find: "driver: { code: d.code, name: d.name }, link:",
    replace: "driver: { code: d.code, name: d.name, driver_code: d.driver_code || d.code, username: d.display_handle || '' }, link:",
    why: 'واجهة تطبيق السواق بتقرا الكود واسم المستخدم من /driver/home',
  },
];

const MODULE = 'drvidentity.js';
const TOUCHED = [...new Set(EDITS.map((e) => e.file)), 'public/index.html'];

// ---------------------------------------------------------------- أدوات
function read(f) { return fs.readFileSync(path.join(DIR, f), 'utf8'); }
function count(hay, needle) { return hay.split(needle).length - 1; }
function check(file) { execFileSync('node', ['--check', file], { cwd: DIR, stdio: 'pipe' }); }
function log(...a) { console.log(...a); }

function revert() {
  let n = 0;
  for (const f of TOUCHED) {
    const full = path.join(DIR, f);
    if (!fs.existsSync(full)) continue;
    const dir = path.dirname(full);
    const base = path.basename(f) + '.bak-drvid-';
    const cands = fs.readdirSync(dir).filter((x) => x.startsWith(base)).sort();
    if (!cands.length) { log('— لا توجد نسخة احتياطية: ' + f); continue; }
    const last = cands[cands.length - 1];
    fs.copyFileSync(path.join(dir, last), full);
    log('↩ رجع ' + f + ' من ' + last);
    n++;
  }
  log(n ? '\nتم الرجوع. لم تُطبَّق الدفعة الآن — يلزم restart من وكيل النشر.' : '\nلا يوجد ما يمكن الرجوع عنه.');
}

function main() {
  if (REVERT) return revert();

  if (!fs.existsSync(path.join(DIR, MODULE))) {
    log('✗ الملف ' + MODULE + ' غير موجود في ' + DIR + ' — انسخه الأول من الباتش (خطوة ١ في الـREADME).');
    process.exit(2);
  }
  for (const f of ['server.js', 'portal.js', 'driver.js', 'public/app.js']) {
    if (!fs.existsSync(path.join(DIR, f))) { log('✗ غير موجود ' + f + ' في ' + DIR); process.exit(2); }
  }
  check(MODULE);
  log('✓ ' + MODULE + ' موجود و node --check عدّى');

  // ١) فحص المراسي
  const byFile = new Map();
  let bad = 0;
  for (const e of EDITS) {
    const txt = read(e.file);
    const c = count(txt, e.find);
    if (c !== 1) bad++;
    log((c === 1 ? '✓ ' : '✗ ') + e.id + '  [' + e.file + ']  مرات المطابقة: ' + c + (c === 1 ? '' : '  ← لازم ١ بالظبط'));
    if (c === 1) { if (!byFile.has(e.file)) byFile.set(e.file, []); byFile.get(e.file).push(e); }
  }
  if (bad) { log('\n✗ يوجد ' + bad + ' مرساة غير مطابقة. لم يُكتب أي شيء. (الملف على السيرفر مختلف عن الذي بُنيت عليه الدفعة)'); process.exit(3); }
  if (!APPLY) {
    log('\nفحص فقط — مفيش أي كتابة. للتطبيق: node apply-driver-identity.js --apply');
    return;
  }

  // ٢) التطبيق مع نسخة احتياطية
  const applied = [];
  for (const [file, edits] of byFile) {
    const full = path.join(DIR, file);
    const bak = BAK(full);
    fs.copyFileSync(full, bak);
    let txt = fs.readFileSync(full, 'utf8');
    for (const e of edits) {
      if (count(txt, e.find) !== 1) { log('✗ ' + e.id + ' اتغيّر بين الفحص والكتابة — رجّعت ' + file); fs.copyFileSync(bak, full); process.exit(4); }
      txt = txt.replace(e.find, e.replace);
    }
    fs.writeFileSync(full, txt);
    try { check(file); } catch (err) {
      fs.copyFileSync(bak, full);
      log('✗ node --check فشل على ' + file + ' — رجّعت النسخة القديمة.\n' + String(err.stderr || err.message).slice(0, 800));
      process.exit(5);
    }
    applied.push(file + '  (نسخة: ' + path.basename(bak) + ')');
    log('✓ اتطبّق ' + file + ' — node --check عدّى');
  }

  // ٣) رقم نسخة الواجهة (المتصفحات متفضلش على app.js القديم)
  if (!has('--no-cache-bump')) {
    const idx = path.join(DIR, 'public/index.html');
    if (fs.existsSync(idx)) {
      const app = fs.readFileSync(path.join(DIR, 'public/app.js'));
      const token = crypto.createHash('sha1').update(app).digest('hex').slice(0, 20);
      let html = fs.readFileSync(idx, 'utf8');
      const refs = (html.match(/app\.js\?v=[0-9a-f]+/g) || []).length;
      if (refs) {
        fs.copyFileSync(idx, BAK(idx));
        html = html.replace(/app\.js\?v=[0-9a-f]+/g, 'app.js?v=' + token);
        fs.writeFileSync(idx, html);
        log('✓ رقم نسخة app.js في index.html بقى ' + token + ' (' + refs + ' مرجع)');
      } else log('— مفيش app.js?v= في index.html — مش محتاج bump');
    }
  }

  // ٤) توليد الكود واسم المستخدم للسواقين الموجودين + تجهيز الـtrigger
  if (!has('--skip-backfill')) {
    try {
      const out = execFileSync('node', ['-e', "const I=require('./drvidentity');I.ensure();const o=I.backfill();console.log(JSON.stringify({created:I.created(),filled:o.length,sample:o.slice(0,8)},null,1));"], { cwd: DIR, encoding: 'utf8' });
      log('✓ تجهيز + backfill: ' + out.trim());
    } catch (err) {
      log('✗ فشل التجهيز/الـbackfill (الدفعة مطبَّقة، لكن السائقين الموجودين قد يكونون بلا اسم مستخدم):\n' + String(err.stderr || err.message).slice(0, 600));
      log('  جرّبه تاني بعد الـrestart: node drvidentity.js');
    }
  }

  log('\nتم. الملفات المتغيّرة:\n  ' + applied.join('\n  '));
  log('\nالخطوة التالية (وكيل النشر): restart للتطبيق.');
  log('الموديول ينفّذ backfill تلقائيًا عند التحميل أيضًا، فأي سائق ناقص اسم المستخدم سيُولَّد له مع أول restart.');
}

main();
