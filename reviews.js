'use strict';
// مراجعات المدققين: تقارير محفوظة على السيرفر (بره مجلد الويب) وتُقرأ بجلسة ستاف بس.
const fs = require('fs');
const path = require('path');
const D = require('./db');

const DIR = path.join(D.DATA_DIR, 'reviews');
const INDEX = [{
  slug: 'client-app-text-review',
  title: 'مراجعة نصوص تطبيق العميل — التقرير النهائي',
  file: 'client-app-text-review-FINAL.md',
  date: '2026-12-06',
  auditor: 'مدقق النصوص (الشاشات والتطبيقات)',
  state: 'مقترح — لم يتغيّر أي نص على اللايف',
  summary: {
    batches: 7,
    texts: 140,
    files: 9,
    bullets: [
      { k: 'الأعداد', v: '٧ دفعات · ١٤٠ نص مراجعة · ٩ ملفات مصدر' },
      { k: 'المراحل ١٢/٧/٤', v: 'الرقم الصح ٤ (portal.js). «١٢» في guide.js:14 و«٧» في server.js:1497 لازم يتشالوا أو يتكتبوا ٤' },
      { k: 'قالب الإشعار', v: 'بيخلط «الرحلة» و«النقلة» في نفس الرسالة — لازم مصطلح واحد' }
    ]
  }
}];

async function route({ req, res, p, method, u, send, forbid }) {
  if (p[0] !== 'reviews') return false;
  const staff = !!(u && ['portal', 'driver', 'applicant', 'agent'].indexOf(String(u.role)) < 0);
  if (!staff) throw forbid('المراجعات للموظفين فقط');
  if (method !== 'GET') throw forbid('غير مسموح');
  if (!p[1]) return send(res, 200, { items: INDEX }), true;
  const it = INDEX.filter(function (x) { return x.slug === p[1]; })[0];
  if (!it) throw forbid('التقرير غير موجود');
  let text = '';
  try { text = fs.readFileSync(path.join(DIR, it.file), 'utf8'); } catch (e) { throw forbid('ملف التقرير غير موجود على السيرفر'); }
  return send(res, 200, Object.assign({}, it, { text: text })), true;
}

module.exports = { route, INDEX, DIR };
