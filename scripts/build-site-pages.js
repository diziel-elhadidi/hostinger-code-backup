'use strict';
// ============================================================================
// scripts/build-site-pages.js — مولد صفحات الموقع التعريفية (بند ٥٦٥)
//
// بيبني ٧ صفحات بنفس هيدر وفوتر وألوان الهبوط:
//   /cargo · /heavy-transport-egypt · /international · /trucks · /prices · /routes · /faq
// الصفحات ملفات ثابتة في public/<slug>.html، والسيرفر بيوصلها من server.js (نفس خرطة
// /privacy). التشغيل: node scripts/build-site-pages.js
// الحارس: test/565-site-pages.test.js بيتأكد إن الملفات المولّدة مطابقة للمولّد.
//
// المحتوى محكوم بملف التموضع (بند ١٥٣ — S21):
//   - ديزل وسيط شحن، مش شركة نقل، ومش بتملك شاحنات → ممنوع «أسطول» أو «شاحناتنا».
//   - المحور: الأضمن والأأمن وتسعير مناسب. السرعة مش وعد → ممنوع أي مدة زمنية أو «أسرع».
//   - ممنوع رقم من غير مصدر، وممنوع «منظومة · تكامل · بنية تحتية · حلول · موثّق · مرجع».
//   - أي حاجة مش منفذة في النظام ما تتكتبش كوعد.
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');

const OUT = process.env.SP_OUT || path.join(__dirname, '..', 'public');   // SP_OUT: مجلد بديل (بيستخدمه حارس 565 للمقارنة)

const NAV = [
  ['/', 'الرئيسية'], ['/calculator', 'حاسبة السعر'], ['/cargo', 'أنواع الحمولات'],
  ['/track', 'التتبع'], ['/apps', 'التطبيقات'], ['/download', 'تحميل التطبيقات']
];

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

const head = (def) => `<!doctype html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(def.title)}</title>
<meta name="description" content="${esc(def.desc)}">
<link rel="canonical" href="https://diziel.com/${def.slug}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="ديزل">
<meta property="og:locale" content="ar_EG">
<meta property="og:title" content="${esc(def.title)}">
<meta property="og:description" content="${esc(def.desc)}">
<meta property="og:url" content="https://diziel.com/${def.slug}">
<meta name="theme-color" content="#0E1330">
<link rel="icon" href="/favicon.ico" sizes="any">
<link rel="stylesheet" href="/style.css">
<link rel="stylesheet" href="/identity-tokens.css">
<link rel="stylesheet" href="/site-pages.css">
</head>`;

const header = (slug) => `<body class="brand lx">
<div class="dz site sb lx-site">
  <div class="lx-head"><header class="dz-top">
    <button type="button" class="btn ghost sm dz-mbtn" aria-label="القائمة" aria-expanded="false" onclick="var n=this.parentNode.querySelector('.dz-nav');var on=n.classList.toggle('open');this.setAttribute('aria-expanded',on?'true':'false')">☰</button>
    <a class="dz-logo" href="/" aria-label="ديزل"><span class="dz-name">ديزل</span></a>
    <nav class="dz-nav" aria-label="التنقل الرئيسي">
${NAV.map(([h, t]) => `      <a href="${h}"${h === '/' + slug ? ' class="on" aria-current="page"' : ''}>${t}</a>`).join('\n')}
    </nav>
    <span class="sp"></span>${EN_TWINS.has(slug) ? `
    <a class="btn ghost sm" href="/en/${slug}" hreflang="en" lang="en">English</a>` : ''}
    <a class="btn line dz-login-btn" href="/index.html#login">تسجيل الدخول</a>
    <a class="btn gold dz-signup-btn" href="/index.html#signup">اطلب رحلة</a>
  </header></div>`;

const footer = () => `  <footer class="dz-foot lx-foot"><div class="lx-foot-in">
    <div class="lx-fc lx-fabout"><a class="dz-logo" href="/"><span class="dz-name">ديزل</span></a>
      <p>نقل بري للبضائع بين كل محافظات مصر، بسعر واضح وتتبع مباشر للشاحنة لحد التسليم.</p></div>
    <nav class="lx-fc" aria-label="خدماتنا"><h4>خدماتنا</h4>
      <a href="/calculator">حاسبة السعر</a><a href="/track">تتبع شحنة</a><a href="/cargo">أنواع الحمولات</a><a href="/heavy-transport-egypt">النقل الثقيل</a><a href="/international">النقل الدولي</a><a href="/trucks">أنواع الشاحنات</a></nav>
    <nav class="lx-fc" aria-label="روابط مهمة"><h4>روابط مهمة</h4>
      <a href="/partners.html">انضم كمورد</a><a href="/apps">التطبيقات</a><a href="/download">تحميل التطبيقات</a><a href="/prices">أسعار النقل</a><a href="/routes">خطوط النقل</a><a href="/faq">أسئلة شائعة</a><a href="/how-we-work">كيف نعمل معك</a><a href="/terms">الشروط والأحكام</a><a href="/privacy">سياسة الخصوصية</a></nav>
    <div class="lx-fc"><h4>واجهات ديزل</h4><p>أربع واجهات من نفس الحساب: للعميل والسائق/الشريك والوكيل والمالك.</p><a href="/apps">افتح صفحة التطبيقات</a></div>
    <div class="lx-disc">ديزل، شركة الشبكة العنكبوتية للنقل البري، وسيط نقل، وتتعاقد باسمها لحساب العميل. ديزل ليست ناقلًا ولا تملك الوحدة الناقلة، والنقل بتنفّذه الجهة المشغّلة المذكورة في بوليصة الشحن، وهي المسؤولة عن البضاعة من الاستلام حتى التسليم. الشروط الكاملة على diziel.com/terms.</div>
    <div class="lx-copy"><span>© ${new Date().getFullYear()} ديزل. كل الحقوق محفوظة.</span></div>
  </div></footer>
</div>
</body>
</html>
`;

const cta = (extra) => `  <div class="sp-cta">
    <a class="btn purple" href="/index.html#signup">اطلب رحلة</a>
    <a class="btn line" href="/calculator">احسب السعر</a>${extra ? '\n    ' + extra : ''}
  </div>`;

const tb = (heads, rows) => `  <table class="sp-tb">
    <thead><tr>${heads.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead>
    <tbody>
${rows.map((r) => `      <tr>${r.map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`).join('\n')}
    </tbody>
  </table>`;

const sec = (title, body) => `  <section class="sp-sec">
    <h2>${esc(title)}</h2>
${body}
  </section>`;

const ul = (items) => `    <ul>
${items.map((x) => `      <li>${esc(x)}</li>`).join('\n')}
    </ul>`;

const qf = () => `  <form class="sp-qf" id="qf" novalidate>
    <div class="sp-qf-r"><label for="qf-name">الاسم <b>*</b></label><input id="qf-name" name="name" autocomplete="name" required></div>
    <div class="sp-qf-r"><label for="qf-phone">الموبايل <b>*</b></label><input id="qf-phone" name="phone" type="tel" inputmode="tel" dir="ltr" autocomplete="tel" placeholder="01xxxxxxxxx" required></div>
    <div class="sp-qf-r"><label for="qf-co">الشركة</label><input id="qf-co" name="company" autocomplete="organization"></div>
    <div class="sp-qf-r"><label for="qf-trucks">عدد الشاحنات اللي بتحتاجها في الشهر <b>*</b></label><input id="qf-trucks" name="trucks" type="number" min="1" max="500" inputmode="numeric" required></div>
    <div class="sp-qf-r"><label for="qf-cargo">نوع البضاعة <b>*</b></label><input id="qf-cargo" name="cargo" required></div>
    <div class="sp-qf-r"><label for="qf-route">الخط (من ← إلى) <b>*</b></label><input id="qf-route" name="route" placeholder="القاهرة ← الإسكندرية" required></div>
    <p class="sp-qf-err" id="qf-err" role="alert" hidden></p>
    <button class="btn purple" type="submit">أرسل التأهيل على واتساب</button>
    <p class="sp-qf-note" id="qf-note">بيفتح واتساب برسالة جاهزة فيها بياناتك. مفيش بيانات بتتحفظ على الموقع.</p>
  </form>
  <script>(function(){var f=document.getElementById('qf');if(!f)return;
f.addEventListener('submit',function(e){e.preventDefault();
var g=function(id){var el=document.getElementById(id);return el?(el.value||'').trim():'';};
var name=g('qf-name'),phone=g('qf-phone'),co=g('qf-co'),tr=g('qf-trucks'),cg=g('qf-cargo'),rt=g('qf-route');
var d=phone.replace(/[^0-9]/g,'');if(d.indexOf('20')===0)d=d.slice(2);if(d.charAt(0)==='0')d=d.slice(1);
var err=document.getElementById('qf-err'),msg='';
if(name.length<3)msg='اكتب الاسم (٣ حروف على الأقل).';
else if(!/^1[0125][0-9]{8}$/.test(d))msg='اكتب موبايل مصري صح.';
else if(!(Number(tr)>=1&&Number(tr)<=500))msg='عدد الشاحنات من ١ لـ٥٠٠.';
else if(!cg)msg='اكتب نوع البضاعة.';
else if(!rt)msg='اكتب الخط.';
if(msg){err.textContent=msg;err.hidden=false;return;}
err.hidden=true;
var t=['تأهيل عميل من الموقع','الاسم: '+name,'الموبايل: '+d,co?'الشركة: '+co:'','عدد الشاحنات في الشهر: '+tr,'البضاعة: '+cg,'الخط: '+rt].filter(Boolean).join('
');
// UI-195 (قرار محمد ٢٥ ديسمبر): الزرار مكتوب عليه «واتساب» وكان بيفتح إيميل (mailto). بقى يفتح واتساب فعلًا،
//   ولو مفيش رقم واتساب مضبوط في الإعدادات بيقولها صريحة ويحوّل على الإيميل بدل ما يضحك على الزائر.
fetch('/api/public').then(function(r){return r.json();}).then(function(j){
  var n=String((j&&(j.emergency_whatsapp||j.company_phone))||'').replace(/\\D/g,'');
  if(n.indexOf('0')===0)n='2'+n;
  if(n.length>=10){ window.location.href='https://wa.me/'+n+'?text='+encodeURIComponent(t); return; }
  var b=document.querySelector('#qf button[type=submit]'); if(b) b.textContent='أرسل التأهيل على الإيميل';
  var nt=document.getElementById('qf-note'); if(nt) nt.textContent='مفيش رقم واتساب مضبوط دلوقتي — بنبعت على الإيميل. مفيش بيانات بتتحفظ على الموقع.';
  window.location.href='mailto:info@diziel.com?subject='+encodeURIComponent('RFQ')+'&body='+encodeURIComponent(t);
}).catch(function(){ window.location.href='mailto:info@diziel.com?subject='+encodeURIComponent('RFQ')+'&body='+encodeURIComponent(t); });});})();</script>`;

// ======================= المحتوى =======================
// 2026-12-31: الصفحات السبعة (cargo/faq/prices/routes/trucks/international/heavy-transport-egypt)
// بقت بتتخدم من seo.js — مصدر واحد. اللي بيفضل هنا: how-we-work + 404 + النسخ الإنجليزية.
const CARGO = [
  ['بضائع عامة', 'الوزن الفعلي والتغليف'],
  ['حديد ومعادن', 'الوزن على المحاور وطريقة التحميل'],
  ['أسمنت ومواد بناء', 'تغطية الحمولة والحد الأقصى للعربية'],
  ['أجولة ورمل وزلط', 'الوزن الفعلي ومكان التفريغ'],
  ['أغذية ومشروبات', 'حالة صندوق العربية ونظافته'],
  ['أدوية ومستلزمات طبية', 'درجة الحرارة والمستندات المرفقة'],
  ['أسمدة ومحاصيل', 'التصريح المطلوب لنقلها'],
  ['أجهزة ومعدات', 'تثبيت الحمولة وطريقة التحميل'],
  ['موبيليا وأخشاب', 'الأبعاد والتغليف'],
  ['ورق وكرتون', 'التغطية والحماية من الرطوبة'],
  ['بلاستيك وخامات', 'الحجم والوزن'],
  ['حاويات', 'رقم الحاوية ونوعها ووزنها'],
  ['بطاطس', 'التهوية ودرجة الحرارة']
];

const TRUCKS = [
  ['تريلا ستارة', 'بضائع جافة محتاجة تحميل من الجنب'],
  ['تريلا جوانب (صندوق)', 'بضائع معبأة محتاجة حماية'],
  ['تريلا فرش (سطحة)', 'معدات وأحمال طويلة'],
  ['تريلا قلاب', 'رمل وزلط ومواد بناء'],
  ['تريلا مبردة', 'بضائع مبردة أو مجمدة'],
  ['تريلا حاويات', 'نقل الحاويات من وإلى المنافذ'],
  ['تريلا لوبد (معدات ثقيلة)', 'معدات ثقيلة ومركبات'],
  ['تريلا صهريج', 'السوائل'],
  ['تريلا سيارات (ناقلة)', 'نقل المركبات'],
  ['نقل ربع', 'أحمال صغيرة'],
  ['جامبو', 'أحمال متوسطة'],
  ['فرداني', 'أحمال خفيفة'],
  ['رأس', 'قاطرة تسحب مقطورة'],
  ['ديل', 'نقل مسافات قصيرة'],
  ['ونش / رافعة', 'تحميل وتنزيل المعدات'],
  ['أخرى', 'بتتحدد مع فريق التشغيل']
];

const PAGES = {
  'how-we-work': {
    title: 'كيف نعمل معك — ديزل',
    desc: 'أربع خطوات من الطلب للتسليم، ونموذج تأهيل بياخد دقيقتين: الاسم والموبايل وعدد الشاحنات والبضاعة والخط.',
    eb: 'الشركة',
    h1: 'كيف نعمل معك: أربع خطوات من الطلب للتسليم',
    lead: 'إنت بتطلب، وإحنا بنراجع الشحنة وبنكتب السعر وشروطه قبل ما العربية تتحرك. الخطوات دي بتتكرر في كل نقلة، ونموذج التأهيل تحت بياخد دقيقتين.',
    body: [
      sec('الأربع خطوات', `    <div class="sp-grid">
      <div class="sp-card"><b>١) الطلب</b><span>بتقول البضاعة والوزن والخط والميعاد، وبنراجع نوع العربية المناسب للحمولة.</span></div>
      <div class="sp-card"><b>٢) العرض المكتوب</b><span>السعر وشروطه ومدته بتوصلك مكتوب قبل أي تحرك — مفيش رقم شفوي.</span></div>
      <div class="sp-card"><b>٣) التشغيل</b><span>بنراجع العربية والسواق والمستندات قبل الإسناد، وكل ورقة بتتحفظ على ملف الرحلة.</span></div>
      <div class="sp-card"><b>٤) التسليم والتسوية</b><span>بعد إثبات التسليم بتوصلك فاتورة وتسوية مكتوبة على نفس الرحلة.</span></div>
    </div>`),
      sec('اللي بنلتزم بيه', ul([
        'السعر بيتقال قبل ما العربية تتحرك، ومفيش إضافة من غير موافقة مكتوبة.',
        'كل مستند بيدخل ملف الرحلة: البوليصة، وصور التحميل، وتوقيع المستلم.',
        'بيانات العربية والسواق بتتراجع قبل الإسناد، مش بعد التحميل.',
        'التسوية بتتكتب بعد إثبات التسليم على نفس الرحلة.',
        'ديزل وسيط نقل: النقل بتنفّذه الجهة المشغّلة المذكورة في بوليصة الشحن.'
      ])),
      sec('نموذج التأهيل', `    <p>لو بتشحن بشكل متكرر، املا البيانات دي وهنكلّمك على نفس الرقم.</p>
` + qf()),
      sec('أسئلة سريعة', `    <div class="sp-q"><b>محتاج أسجل عشان أطلب؟</b><span>أيوه — الطلب من <a href="/index.html#signup">حساب</a>. التسجيل دقيقتين، والحساب هو اللي بيخليك تتابع رحلاتك ومستنداتك وفواتيرك.</span></div>
    <div class="sp-q"><b>بتشتغلوا فين؟</b><span>بين محافظات مصر، ونقل دولي لمحطات محددة. التفاصيل في <a href="/international">النقل الدولي</a>.</span></div>
    <div class="sp-q"><b>السعر بيظهر إمتى؟</b><span>التقدير الفوري على <a href="/calculator">الحاسبة</a> استرشادي؛ السعر النهائي في عرض مكتوب بعد مراجعة الشحنة.</span></div>`)
    ]
  }
};

// ======================= التوليد =======================
function render(slug, def) {
  const d = Object.assign({ slug }, def);
  return `${head(d)}
${header(slug)}
  <main class="sp-main">
  <div class="sp-hero">
    <span class="lx-eb">${esc(def.eb)}</span>
    <h1>${esc(def.h1)}</h1>
    <p>${esc(def.lead)}</p>
  </div>
${def.body.join('\n')}
  </main>
${footer()}`;
}

// ======================= النسخ الإنجليزية (2026-12-31 — بند الترجمة P18) =======================
// الصفحة العربية هي الأصل (SEO عربي)، والنسخة الإنجليزية بتتخدم على /en/<slug> وبتوصلها
// من لينك ظاهر في الهيدر («English» / «العربية»). الاتنين من نفس المولّد عشان ما يفرقوش.
const EN_TWINS = new Set(['cargo', 'faq']);

const enHead = (def) => `<!doctype html>
<html lang="en" dir="ltr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(def.title)}</title>
<meta name="description" content="${esc(def.desc)}">
<link rel="canonical" href="https://diziel.com/en/${def.slug}">
<link rel="alternate" hreflang="ar" href="https://diziel.com/${def.slug}">
<link rel="alternate" hreflang="en" href="https://diziel.com/en/${def.slug}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="ديزل">
<meta property="og:locale" content="en_US">
<meta property="og:title" content="${esc(def.title)}">
<meta property="og:description" content="${esc(def.desc)}">
<meta property="og:url" content="https://diziel.com/en/${def.slug}">
<meta name="theme-color" content="#0E1330">
<link rel="icon" href="/favicon.ico" sizes="any">
<link rel="stylesheet" href="/style.css">
<link rel="stylesheet" href="/identity-tokens.css">
<link rel="stylesheet" href="/site-pages.css">
</head>`;

const EN_NAV = [
  ['/', 'Home'], ['/calculator', 'Price calculator'], ['/en/cargo', 'Cargo types'],
  ['/track', 'Tracking'], ['/apps', 'Apps'], ['/download', 'Download apps']
];

const enHeader = (slug) => `<body class="brand lx">
<div class="dz site sb lx-site">
  <div class="lx-head"><header class="dz-top">
    <button type="button" class="btn ghost sm dz-mbtn" aria-label="Menu" aria-expanded="false" onclick="var n=this.parentNode.querySelector('.dz-nav');var on=n.classList.toggle('open');this.setAttribute('aria-expanded',on?'true':'false')">☰</button>
    <a class="dz-logo" href="/" aria-label="Diziel"><span class="dz-name">Diziel</span></a>
    <nav class="dz-nav" aria-label="Main navigation">
${EN_NAV.map(([h, t]) => `      <a href="${h}"${h === '/en/' + slug ? ' class="on" aria-current="page"' : ''}>${t}</a>`).join('\n')}
    </nav>
    <span class="sp"></span>
    <a class="btn ghost sm" href="/${slug}" hreflang="ar" lang="ar">العربية</a>
    <a class="btn line dz-login-btn" href="/index.html#login">Log in</a>
    <a class="btn gold dz-signup-btn" href="/index.html#signup">Request a trip</a>
  </header></div>`;

const enFooter = () => `  <footer class="dz-foot lx-foot"><div class="lx-foot-in">
    <div class="lx-fc lx-fabout"><a class="dz-logo" href="/"><span class="dz-name">Diziel</span></a>
      <p>Road freight across every Egyptian governorate, with clear prices and live truck tracking until delivery.</p></div>
    <nav class="lx-fc" aria-label="Our services"><h4>Our services</h4>
      <a href="/calculator">Price calculator</a><a href="/track">Track a shipment</a><a href="/en/cargo">Cargo types</a><a href="/heavy-transport-egypt">Heavy transport</a><a href="/international">International transport</a><a href="/trucks">Truck types</a></nav>
    <nav class="lx-fc" aria-label="Important links"><h4>Important links</h4>
      <a href="/partners.html">Join as a supplier</a><a href="/apps">Apps</a><a href="/download">Download apps</a><a href="/prices">Transport prices</a><a href="/routes">Routes</a><a href="/en/faq">FAQ</a><a href="/how-we-work">How we work with you</a><a href="/terms">Terms and conditions</a><a href="/en/privacy">Privacy policy</a></nav>
    <div class="lx-fc"><h4>Diziel interfaces</h4><p>Four interfaces from the same account: for the client, the driver/partner, the agent and the owner.</p><a href="/apps">Open the apps page</a></div>
    <div class="lx-disc">Diziel (Spider Network Transport) is a freight broker and contracts in its own name for the customer's account. Diziel is not a carrier and does not own the carrying vehicle. Carriage is performed by the operator named on the waybill, who is responsible for the goods from collection to delivery. Full terms at diziel.com/terms.</div>
    <div class="lx-copy"><span>© ${new Date().getFullYear()} Diziel. All rights reserved.</span></div>
  </div></footer>
</div>
</body>
</html>
`;

const enCta = (extra) => `  <div class="sp-cta">
    <a class="btn purple" href="/index.html#signup">Request a trip</a>
    <a class="btn line" href="/calculator">Calculate the price</a>${extra ? '\n    ' + extra : ''}
  </div>`;

const EN = {
  'cargo': {
    title: 'Cargo types — Diziel',
    desc: 'What we move, and what we ask before we quote: the cargo type, weight, packing, permits, insurance and loading method.',
    eb: 'Our services',
    h1: 'The loads we move, and what we ask before we quote',
    lead: 'We move dry, chilled and frozen goods between the governorates of Egypt. The cargo type is what decides the truck, the packing, the documents and the permit needed, so we start there before any price.',
    body: [
      sec('Three cargo conditions', `    <div class="sp-grid">
      <div class="sp-card"><b>Dry</b><span>Packed or loose goods, needing a curtain-side, drop-side or flatbed truck depending on how it is loaded.</span></div>
      <div class="sp-card"><b>Chilled</b><span>Needs a set temperature, so it is set in the request and written into the quote.</span></div>
      <div class="sp-card"><b>Frozen</b><span>Needs a refrigerated truck held at freezing temperature, and the documents are checked before loading.</span></div>
    </div>`),
      sec('Cargo types in the system', tb(['Cargo type', 'What we ask before quoting'], [
        ['General cargo', 'Actual weight and packing'],
        ['Steel and metals', 'Weight per axle and loading method'],
        ['Cement and building materials', "Load covering and the truck's maximum"],
        ['Sacks, sand and gravel', 'Actual weight and unloading point'],
        ['Food and beverages', 'Condition and cleanliness of the truck body'],
        ['Pharmaceuticals and medical supplies', 'Temperature and attached documents'],
        ['Fertiliser and crops', 'The permit required to move them'],
        ['Appliances and equipment', 'Load securing and loading method'],
        ['Furniture and timber', 'Dimensions and packing'],
        ['Paper and cardboard', 'Covering and protection from moisture'],
        ['Plastics and raw materials', 'Volume and weight'],
        ['Containers', 'Container number, type and weight'],
        ['Potatoes', 'Ventilation and temperature']
      ])),
      sec('What we need from you to quote', ul([
        'The cargo type and its condition (dry / chilled / frozen)',
        'Weight or volume: tonnes, cubic metres, or pieces',
        'Loading point and unloading point',
        'The loading date that suits you',
        'Packing, or how it will be loaded',
        'Whether a permit is required',
        'Cargo insurance: insured or not insured'
      ]) + `    <div class="sp-note">If the load is bigger than one truck's limit, we split it over more than one truck and the quote states the number.</div>`),
      sec('Next step', `    <p>The price is published before the truck moves, and the quote reaches you in writing with the price, its conditions and how long it stays valid.</p>` + enCta())
    ]
  },

  'faq': {
    title: 'FAQ — Diziel',
    desc: 'Frequently asked questions about Diziel: who drives the truck, when the price is fixed, documents, insurance, waiting time, tracking and complaints.',
    eb: 'Help',
    h1: 'Frequently asked questions',
    lead: 'The questions we get most before a first shipment, answered briefly. If yours is not here, message us on the company WhatsApp.',
    body: [
      sec('Before the shipment', `    <div class="sp-q"><b>Is Diziel a trucking company?</b><span>No. Diziel is a freight broker: we move the shipment on a licensed truck from a supplier or a truck owner, we publish the price before the truck moves, and we document delivery.</span></div>
    <div class="sp-q"><b>Who drives the truck?</b><span>A driver working for a supplier or a truck owner. The driver's details and the truck's documents are checked before the trip is assigned.</span></div>
    <div class="sp-q"><b>When is the price fixed?</b><span>Before the truck moves, in a written quote that states the price, its conditions and how long it stays valid.</span></div>
    <div class="sp-q"><b>Can the price change after we agree?</b><span>The lines written in the quote are what apply. Anything extra, such as idle time, waiting or permits, is agreed and written down before the work is done.</span></div>`),
      sec('During the trip', `    <div class="sp-q"><b>How do I track the shipment?</b><span>With the trip number on the <a href="/track">tracking page</a>, no login needed.</span></div>
    <div class="sp-q"><b>How are idle time and waiting charged?</b><span>There is a free period; after that a day rate or a block rate applies, and who pays it is written in the quote before the work starts.</span></div>
    <div class="sp-q"><b>What if the load is over the allowed limit?</b><span>The limit is worked out before loading. If there is an excess, it is recorded with explicit approval before the truck moves.</span></div>`),
      sec('Documents and billing', `    <div class="sp-q"><b>Where are the documents kept?</b><span>On the trip file: the electronic bill of lading, the loading photos and the receiver's signature.</span></div>
    <div class="sp-q"><b>Is cargo insurance mandatory?</b><span>You choose in the request whether the cargo is insured or not, and the choice shows on the quote.</span></div>
    <div class="sp-q"><b>When is the bill clear?</b><span>After delivery is proven, with an invoice and a written settlement on the same trip.</span></div>`),
      sec('Privacy and complaints', `    <div class="sp-q"><b>How is my data handled?</b><span>The details are in the <a href="/en/privacy">privacy policy</a>, and the terms are in the <a href="/terms">terms and conditions</a>.</span></div>
    <div class="sp-q"><b>What if something goes wrong?</b><span>Message us on the company WhatsApp number or from your account, and the operations team follows the case with you.</span></div>`),
      sec('Still have a question?', `    <p>Send us the shipment details and we will come back with a written quote: the price and its conditions.</p>` + enCta(`<a class="btn ghost" href="/en/cargo">Cargo types</a>`))
    ]
  }
};

function renderEn(slug, def) {
  const d = Object.assign({ slug }, def);
  return `${enHead(d)}
${enHeader(slug)}
  <main class="sp-main">
  <div class="sp-hero">
    <span class="lx-eb">${esc(def.eb)}</span>
    <h1>${esc(def.h1)}</h1>
    <p>${esc(def.lead)}</p>
  </div>
${def.body.join('\n')}
  </main>
${enFooter()}`;
}

// ======================= صفحة ٤٠٤ =======================
// 2026-12-18 (أمر main): أي مسار مش موجود لازم يرد 404 حقيقية بصفحة عربية مفهومة.
// قبل كده كان بيرد نص إنجليزي «Not found» — والنسخة المنشورة القديمة كانت بترد صفحة الهبوط بحالة 200 (soft-404).
function render404() {
  const d = { slug: '404', title: 'الصفحة مش موجودة — ديزل', desc: 'الرابط اللي فتحته مش موجود على موقع ديزل.' };
  return `${head(d).replace('<link rel="canonical"', '<meta name="robots" content="noindex, follow">\n<link rel="canonical"')}
${header('404')}
  <main class="sp-main">
  <div class="sp-hero">
    <span class="lx-eb">٤٠٤</span>
    <h1>الصفحة مش موجودة</h1>
    <p>الرابط اللي فتحته مش موجود عندنا — يمكن اتغيّر أو فيه حرف غلط. مش مشكلة، من هنا تقدر تكمل:</p>
  </div>
  <div class="sp-body">
    <div class="sp-cta" style="display:flex;gap:10px;flex-wrap:wrap">
      <a class="btn gold" href="/">الرئيسية</a>
      <a class="btn line" href="/index.html#signup">اطلب رحلة</a>
      <a class="btn line" href="/track">تتبع شحنة</a>
      <a class="btn line" href="/faq">أسئلة شائعة</a>
    </div>
    <p style="margin-top:18px">لو وصلت للصفحة دي من لينك على موقعنا، ابعتلنا الرابط على <a href="mailto:diziel.eg@gmail.com">الإيميل</a> وهنصلحه.</p>
  </div>
  </main>
${footer()}`;
}

let n = 0;
for (const [slug, def] of Object.entries(PAGES)) {
  const html = render(slug, def);
  fs.writeFileSync(path.join(OUT, slug + '.html'), html, 'utf8');
  n++;
  console.log('wrote public/' + slug + '.html (' + html.length + ' bytes)');
}
fs.mkdirSync(path.join(OUT, 'en'), { recursive: true });
for (const [slug, def] of Object.entries(EN)) {
  const html = renderEn(slug, def);
  fs.writeFileSync(path.join(OUT, 'en', slug + '.html'), html, 'utf8');
  console.log('wrote public/en/' + slug + '.html (' + html.length + ' bytes)');
}
fs.writeFileSync(path.join(OUT, '404.html'), render404(), 'utf8');
console.log('wrote public/404.html');
console.log('DONE ' + n + ' pages');
