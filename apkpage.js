'use strict';
// صفحة تطبيقات ديزل — التوزيع على Google Play بس.
// ٢٠٢٦-١٢-٣١ (قرار محمد عبر Main): «مش عاوز ملفات الـapk، كل التوجيه على جوجل بلاي».
// فالصفحة مابتخدمش أي ملف تطبيق ولا بتعرض لينك تحميل مباشر: كل زرار بيروح على صفحة التطبيق في المتجر،
// ورفع الملفات على السيرفر اتقفل (adminRoute/uploadFile بيرجعوا 410).
const path = require('node:path');
const PUB = path.join(__dirname, 'public');
const ICON = '/icons/dz-mark.png';   // علامة ديزل (الريشة) — مفيش ملف تطبيق نستخرج منه أيقونة

const APPS = [
  ['client', 'تطبيق العميل', 'اطلب نقل، تابع الشحنة، واستلم إثبات التسليم من موبايلك.'],
  ['partner', 'تطبيق التشغيل (السواق والشريك)', 'تطبيق واحد للسواق والشريك: استلم النقلات، سجّل التحميل والتسليم، وارفع الإثبات، وتابع عربياتك ومستحقاتك.'],
  ['staff', 'تطبيق الموظفين', 'شاشات التشغيل والمراجعة والموافقات لفريق ديزل.'],
];   // 2026-12-15 (قرار محمد): مفيش تطبيق سواق منفصل — السواق جوه تطبيق الشريك/التشغيل

// 2026-12-28 (تحقق حي بأمر) و٢٠٢٦-١٢-٣١: التلات تطبيقات منشورة للعامة على Google Play.
// لو اتشال تطبيق من المتجر، السطر بتاعه هنا هو اللي بيتغيّر معاه — مش الزرار.
const PLAY = {
  client: { on: true, url: 'https://play.google.com/store/apps/details?id=app.diziel.client' },
  staff: { on: true, url: 'https://play.google.com/store/apps/details?id=app.diziel.staff' },
  partner: { on: true, url: 'https://play.google.com/store/apps/details?id=app.diziel.partner' },
};

const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// السجل اللي بيقراه /api/apps/registry: حالة المتجر بس، مفيش ملفات ولا إصدارات على السيرفر.
function registry() {
  const apps = APPS.map(([key, name, blurb]) => ({ key, name, blurb, icon: ICON, play: PLAY[key] || { on: false, url: '' } }));
  return { apps, count: apps.filter((a) => a.play && a.play.on).length, store: 'google_play' };
}

const TXT = {
  ar: {
    title: 'تطبيقات ديزل على Google Play',
    desc: 'تطبيقات ديزل التلاتة — العميل، الشريك، والموظفين — على Google Play. التثبيت من المتجر فقط.',
    h1: 'تطبيقات ديزل على Google Play',
    lead: 'نزّل كل تطبيق من المتجر: ده المصدر الوحيد للتثبيت.',
    playOn: 'افتح Google Play',
    soon: 'قريبًا على Google Play',
    soonSub: 'التطبيق ده لسه مش منشور على المتجر — هيظهر هنا أول ما ينشر.',
    site: 'الموقع',
    toggle: 'English',
    driverNote: 'وصلتك من رابط بوابة السواق؟ بوابتك على الويب من /driver/ — نقلاتك، العهدة، إثبات التسليم، وإشعاراتك. وتطبيق التشغيل (السواق والشريك) اللي تحت لسه شغال زي ما هو: استلام النقلات وتسجيل التحميل والتسليم وإثبات التسليم كله جواه كمان.',
    footer: 'التطبيقات بتتثبت من Google Play فقط.',
    apps: {
      client: ['تطبيق العميل', 'اطلب نقل، تابع الشحنة، واستلم إثبات التسليم من موبايلك.'],
      partner: ['تطبيق التشغيل (السواق والشريك)', 'تطبيق واحد للسواق والشريك: استلم النقلات، سجّل التحميل والتسليم، وارفع الإثبات، وتابع عربياتك ومستحقاتك.'],
      staff: ['تطبيق الموظفين', 'شاشات التشغيل والمراجعة والموافقات لفريق ديزل.'],
    },
  },
  en: {
    title: 'Diziel apps on Google Play',
    desc: 'The three Diziel apps — client, partner, and staff — are on Google Play. Install from the store only.',
    h1: 'Diziel apps on Google Play',
    lead: 'Get each app from the store: it is the only way to install.',
    playOn: 'Open Google Play',
    soon: 'Coming soon to Google Play',
    soonSub: 'This app is not published on the store yet — it will show here as soon as it is.',
    site: 'Website',
    toggle: 'العربية',
    driverNote: 'Came here from the driver portal link? Your web portal is at /driver/ — your trips, custody, delivery proof and notifications. The “Operations app (driver & partner)” below works the same as before: taking trips, logging loading and delivery, and delivery proof.',
    footer: 'Apps install from Google Play only.',
    apps: {
      client: ['Client app', 'Book a move, track the shipment, and get the delivery proof on your phone.'],
      partner: ['Operations app (driver & partner)', 'One app for drivers and partners: take trips, log loading and delivery, upload the proof, and follow your trucks and dues.'],
      staff: ['Staff app', 'Operations, review and approval screens for the Diziel team.'],
    },
  },
};

function page(lang, req) {
  const P = require('./pubs');
  const L = P.LANGS.includes(lang) ? lang : 'ar';
  const T = TXT[L];
  const R = registry();
  const card = (a) => {
    const nm = (T.apps[a.key] || [a.name, a.blurb])[0];
    const bl = (T.apps[a.key] || [a.name, a.blurb])[1];
    const on = a.play && a.play.on && a.play.url;
    const btn = on
      ? '<a class="btn" href="' + esc(a.play.url) + '" target="_blank" rel="noopener">' + esc(T.playOn) + '</a>'
      : '<p class="empty"><b>' + esc(T.soon) + '</b> <span class="muted">' + esc(T.soonSub) + '</span></p>';
    return '<section class="card"><div class="hd"><img src="' + esc(a.icon) + '" alt="" width="56" height="56" loading="lazy"><div><h2>' + esc(nm) + '</h2><p class="blurb">' + esc(bl) + '</p></div></div><div class="dlrow">' + btn + '</div></section>';
  };
  return P.shell({
    lang: L, req: req || { url: '/download' }, title: T.title + ' | Diziel - ديزل', desc: T.desc,
    css: P.BASE_CSS + '.dlrow{margin-top:14px}.drivernote{margin:0 0 16px;padding:0 12px 0 0;border-inline-start:3px solid var(--line);color:#4b5b61;font-size:13.5px;line-height:1.75}',
    siteLabel: T.site, toggleLabel: T.toggle,
    body: '<h1>' + T.h1 + '</h1><p class="lead">' + T.lead + '</p>'
      // DEF-017 (١ يناير ٢٠٢٧): /driver/ بيحوّل هنا — كان التحويل صامت من غير أي كلام عربي يقول
      //   إن السواق بيشتغل من التطبيق. الرسالة دي بتظهر لكل اللي بيفتح صفحة التحميل.
      + '<p class="drivernote">' + esc(T.driverNote) + '</p>'
      + R.apps.map(card).join(''),
    footer: T.footer,
  });
}

// ٢٠٢٦-١٢-٣١: مسارات رفع/تسجيل ملفات التطبيقات مقفولة — التوزيع على المتجر بس.
function closed() {
  const e = new Error('رفع ملفات التطبيقات اتوقف — التوزيع على Google Play بس.');
  e.status = 410;
  e.en = 'App file uploads are closed — apps ship through Google Play only.';
  return e;
}
function adminRoute() { throw closed(); }
async function uploadFile() { throw closed(); }

module.exports = { page, registry, adminRoute, uploadFile, APPS, PLAY, ICON, PUB };
