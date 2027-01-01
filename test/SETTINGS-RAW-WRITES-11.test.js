'use strict';
// SETTINGS-RAW-WRITES-11 — «١١ كتابة إعدادات مباشرة من غير D.bump()» (١ يناير ٢٠٢٧ · instinct/uj-stage1-auth)
// المشكلة: getSettings() بيكاش الإعدادات على نسخة (VER_KEY) وD.bump() هو اللي بيرفعها.
// أي كتابة خام في جدول settings من غير bump بتفضل **مخفية** عن كل الشاشات لحد ما حاجة تانية ترفع النسخة.
// التيست بيثبت السلوك (اكتب إعداد ⇒ اقراه فورًا) وبيعدّي على كل كتابة خام في كود المنتج.
const fs = require('node:fs'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
const H = require('./_evharness').boot('settings11');

(async () => {
  const D = require('../db');

  // ١) سلوكي: setCap في invites.js
  const before = D.getSettings().invite_daily_cap;   // نملأ الكاش عمدًا قبل الكتابة
  const IV = require('../invites');
  if (typeof IV.setCap === 'function') {
    IV.setCap(7);
    const after = D.getSettings().invite_daily_cap;
    H.ok('SETTINGS-RAW-WRITES-11 · الكتابة الخام في invites.js بانت فورًا', Number(after) === 7, 'قبل=' + JSON.stringify(before) + ' بعد=' + JSON.stringify(after));
  } else {
    H.ok('SETTINGS-RAW-WRITES-11 · invites.setCap موجود', false, 'مش موجود');
  }

  // ٣) عدّاد ثابت: كل كتابة خام في كود المنتج لازم معاها bump
  const SKIP_DIRS = new Set(['node_modules', 'test', 'tools', 'ops', 'public', 'templates', 'app-private', '.git', '.testdata']);
  const SKIP_FILES = new Set(['db.js', 's14plates.js', 'schemaguard.js']);   // db.js صاحب setSetting/bump · s14plates بيكتب نسخة قاعدة تانية وقت الاسترجاع · schemaguard تشخيص إقلاع مش إعداد مستخدم
  const offenders = [];
  const walk = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      if (e.isDirectory()) { if (!SKIP_DIRS.has(e.name) && !e.name.startsWith('.')) walk(path.join(dir, e.name)); continue; }
      if (!/\.js$/.test(e.name) || SKIP_FILES.has(e.name)) continue;
      const p = path.join(dir, e.name);
      const lines = fs.readFileSync(p, 'utf8').split('\n');
      lines.forEach((l, i) => {
        if (!/(INSERT\s+(OR\s+REPLACE\s+)?INTO|UPDATE)\s+settings\b/i.test(l)) return;
        const win = lines.slice(i, i + 3).join('\n');
        if (/\.bump\s*\(|setSetting\s*\(/.test(win)) return;
        offenders.push(path.relative(ROOT, p) + ':' + (i + 1));
      });
    }
  };
  walk(ROOT);
  H.ok('SETTINGS-RAW-WRITES-11 · مفيش كتابة إعدادات خام من غير bump', offenders.length === 0, 'المخالفين: ' + offenders.join(' · '));

  H.done();
})().catch((e) => { console.log('FAIL ' + ((e && e.stack) || e)); process.exit(1); });
