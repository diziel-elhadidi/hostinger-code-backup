'use strict';
// _extgates-boot.js — تجهيز قاعدة تدريب لتيستات المفاتيح الخارجية (أمر main، ٢١ ديسمبر ٢٠٢٦).
// نفس طريقة test/410-sales-flag.test.js: مجلد بيانات مستقل + envguard متستّب، فالتست بيشتغل في أي مكان.
const fs = require('node:fs'), path = require('node:path');

function boot(tag) {
  const ROOT = path.join(__dirname, '..');
  const DIR = path.join(ROOT, '.testdata_' + String(tag || 'ext').replace(/[^a-z0-9]/gi, ''));
  fs.rmSync(DIR, { recursive: true, force: true });
  fs.mkdirSync(DIR, { recursive: true });
  process.env.DATA_DIR = DIR;
  process.env.NODE_ENV = 'test';
  process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
  const egPath = require.resolve('../envguard');
  require.cache[egPath] = {
    id: egPath, filename: egPath, loaded: true,
    exports: { ROOTS: {}, DRILL_ROOT: '/x', assertBoot: () => {}, assertNotProdWrite: () => {}, drillActive: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }) },
  };
  const D = require('../db');
  try {
    const man = JSON.parse(fs.readFileSync(path.join(ROOT, 'schema-cols.json'), 'utf8'));
    const have = new Set(D.db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map((r) => r.name));
    for (const [t, defs] of Object.entries(man.tables || {})) {
      if (!have.has(t)) continue;
      const cols = new Set(D.db.prepare('PRAGMA table_info("' + t + '")').all().map((r) => r.name));
      for (const c of defs) { if (cols.has(c.name)) continue; try { D.db.exec('ALTER TABLE "' + t + '" ADD COLUMN "' + c.name + '" ' + (c.type || 'TEXT')); } catch (e) {} }
    }
    D.db.exec(fs.readFileSync(path.join(ROOT, 'schema.sql'), 'utf8'));
  } catch (e) { console.log('✗ بناء المخطط فشل — ' + e.message); process.exit(1); }
  return { D, db: D.db, EXT: require('../extgates'), ROOT, DIR };
}

// فحوص مشتركة لكل بند: المفتاح مقفول افتراضيًا · الرسالة بالعربي والإنجليزي · الفتح مسجّل ·
// المفتاح في قايمة الإعدادات وله معالج (أدمن بس) · الشاشة بتعرضه · راوت /api/ext بيرجّع حالته.
async function common(ok, EXT, ROOT, code) {
  const fs = require('node:fs'), path = require('node:path');
  const g = EXT.find(code);
  ok(!!g, 'الميزة مسجّلة في extgates.js بالكود ' + code, String(code));
  ok(EXT.enabled(code) === false, 'المفتاح مقفول افتراضيًا (مفيش صف في settings)');
  const st = EXT.state(code);
  ok(!!st && st.available === false, 'الحالة بتقول مش متاحة');
  ok(/مش متاحة/.test(st.message_ar) && /not available yet/i.test(st.message_en), 'رسالة «مش متاحة دلوقتي» بالعربي والإنجليزي');
  ok(/محتاجة|محتاج/.test(st.message_ar) && /needs/i.test(st.message_en), 'الرسالة بتقول ناقص إيه');
  const r = EXT.set(code, true, 'boss');
  ok(r.before === false && r.after === true, 'الفتح رجّع قبل/بعد', JSON.stringify(r));
  ok(EXT.enabled(code) === true, 'المفتاح بقى مفتوح');
  const aud = require('../db').db.prepare("SELECT action, \"user\" AS actor FROM audit WHERE action='ext_gate_on' AND code=? ORDER BY id DESC LIMIT 1").get(g.key);
  ok(!!aud && aud.actor === 'boss', 'الفتح متسجل في التدقيق باسم الأدمن');
  EXT.set(code, false, 'boss');
  ok(EXT.enabled(code) === false, 'الإغلاق رجّع القفل');

  const SRV = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
  const known = (SRV.match(/const KNOWN = \[([\s\S]*?)\];/) || ['', ''])[1];
  ok(known.indexOf("'" + g.key + "'") >= 0, 'المفتاح في قايمة KNOWN (' + g.key + ')');
  const loops = [];
  const reLoop = /for \(const (?:k|_k) of \[([^\]]*)\]\)/g; let mm;
  while ((mm = reLoop.exec(SRV))) loops.push(mm[1]);
  const inLoop = loops.some((l) => l.indexOf("'" + g.key + "'") >= 0);
  ok(inLoop || SRV.indexOf("'" + g.key + "' in b") >= 0, 'المفتاح له معالج حفظ');
  if (code === 'ETA_INVOICE') ok(/مفاتيح الفاتورة الإلكترونية \(ETA\) للمالك فقط/.test(SRV), 'مفتاح الفاتورة الإلكترونية للمالك فقط');
  else ok(inLoop && /مفاتيح الميزات الخارجية لمدير النظام فقط/.test(SRV), 'الفتح للأدمن فقط');
  const APP = fs.readFileSync(path.join(ROOT, 'public/app.js'), 'utf8');
  ok(/function extGatesCard/.test(APP) && /ext_gates/.test(APP), 'شاشة الإعدادات بتعرض المفاتيح');
  const I18N = fs.readFileSync(path.join(ROOT, 'public/i18n-en.js'), 'utf8');
  ok(/"حفظ مفاتيح الميزات":"Save feature switches"/.test(I18N), 'نصوص الشاشة ليها نسخة إنجليزية');

  let got = null;
  await EXT.route({ res: {}, p: ['ext', g.code], method: 'GET', u: { role: 'admin' }, send: (res, s, b) => { got = { s, b }; return true; } });
  ok(!!got && got.s === 200 && got.b.code === g.code && got.b.available === false, 'GET /api/ext/' + g.code + ' بيرجّع حالة الميزة');
}

module.exports = { boot, common };
