'use strict';
// ---------- صفحات الموقع العامة لمحركات البحث (SEO) ولمحركات الإجابة بالذكاء الاصطناعي (GEO) ----------
// كل صفحة هنا HTML جاهز من السيرفر (من غير JavaScript)، فأي محرك بحث أو زاحف ذكاء اصطناعي يقرا المحتوى كامل.
// الأسعار والمسافات محسوبة من نفس محرك التسعير الذي يستخدمه الموقع والنظام (pricing.js)، فلا رقم مكتوب باليد.
const fs = require('fs'); const path = require('path');
const D = require('./db'); const PR = require('./pricing'); const OB = require('./onboard'); const AG = require('./agent');

// ---- الأماكن: اسم عربي ← رابط لاتيني قصير ----
const SLUG = { 'القاهرة': 'cairo', 'الجيزة': 'giza', 'الإسكندرية': 'alexandria', 'بورسعيد': 'port-said', 'السويس': 'suez', 'الإسماعيلية': 'ismailia', 'دمياط': 'damietta', 'المنصورة': 'mansoura',
  'طنطا': 'tanta', 'الزقازيق': 'zagazig', 'بنها': 'banha', 'شبين الكوم': 'shebin-el-kom', 'دمنهور': 'damanhour', 'كفر الشيخ': 'kafr-el-sheikh', 'الفيوم': 'fayoum', 'بني سويف': 'beni-suef', 'المنيا': 'minya',
  'أسيوط': 'assiut', 'سوهاج': 'sohag', 'قنا': 'qena', 'الأقصر': 'luxor', 'أسوان': 'aswan', 'الغردقة': 'hurghada', 'سفاجا': 'safaga', 'مرسى مطروح': 'marsa-matrouh', 'الخارجة': 'kharga',
  'العريش': 'arish', 'العين السخنة': 'ain-sokhna', 'العاشر من رمضان': '10th-of-ramadan', 'السادس من أكتوبر': '6th-of-october', 'مدينة السادات': 'sadat-city', 'برج العرب': 'borg-el-arab', 'العاصمة الإدارية': 'new-capital',
  'العبور': 'obour', 'بدر': 'badr', 'العلمين': 'el-alamein', 'كوم أمبو': 'kom-ombo', 'إدفو': 'edfu', 'نجع حمادي': 'nag-hammadi', 'توشكى': 'toshka', 'شرق العوينات': 'east-owainat', 'أبو سمبل': 'abu-simbel' };
const BY_SLUG = Object.fromEntries(Object.entries(SLUG).map(([a, s]) => [s, a]));
// المراكز: الموانئ والمناطق الصناعية الكبيرة. صفحات الخطوط بتطلع منها لكل الأماكن التانية (اتجاه واحد لكل صفحة)
const HUBS = ['القاهرة', 'الإسكندرية', 'العين السخنة', 'بورسعيد', 'دمياط', 'العاشر من رمضان'];
// معلومة ثابتة عن المكان (كيان واضح لمحركات الإجابة): فقط للأماكن التي المعلومة عنها معروفة وثابتة
const ABOUT = { 'القاهرة': 'العاصمة وأكبر سوق استهلاك وتوزيع في مصر.', 'الإسكندرية': 'أكبر موانئ مصر على البحر المتوسط، ومعاها ميناء الدخيلة والمنطقة الصناعية في برج العرب.',
  'العين السخنة': 'ميناء على خليج السويس ومنطقة صناعية كبيرة ضمن المنطقة الاقتصادية لقناة السويس.', 'بورسعيد': 'ميناء على المدخل الشمالي لقناة السويس، ومعاه ميناء شرق بورسعيد.', 'دمياط': 'ميناء على البحر المتوسط ومركز لصناعة الأثاث.',
  'السويس': 'مدينة على المدخل الجنوبي لقناة السويس وفيها موانئ ومصانع.', 'العاشر من رمضان': 'من أكبر المدن الصناعية في مصر، على طريق القاهرة الإسماعيلية الصحراوي.', 'السادس من أكتوبر': 'مدينة صناعية كبيرة غرب القاهرة.',
  'مدينة السادات': 'مدينة صناعية على طريق القاهرة الإسكندرية الصحراوي.', 'برج العرب': 'مدينة صناعية غرب الإسكندرية.', 'الإسماعيلية': 'مدينة على قناة السويس.', 'أسوان': 'أقصى جنوب الصعيد.', 'أسيوط': 'أكبر مدن وسط الصعيد.',
  'سفاجا': 'ميناء على البحر الأحمر.', 'العريش': 'عاصمة شمال سيناء.', 'العاصمة الإدارية': 'العاصمة الإدارية الجديدة شرق القاهرة.' };

// ---- أنواع الشاحنات: دليل مكتوب (وصف عام للنوع واستخداماته المعتادة) ----
const TRUCKS = [
  { n: 'تريلا ستارة', s: 'curtain-trailer', d: 'صندوق جوانبه من قماش (ستارة) بيتفتح من الجنب، فالتحميل والتفريغ بالكلارك بيبقى من الجنب بسهولة، والحمولة متغطية من الشمس والمطر.', use: 'البضائع على البالتات والأجولة: أسمنت معبأ، أعلاف، أسمدة، سلع غذائية جافة، مواد تعبئة.' },
  { n: 'تريلا جوانب (صندوق)', s: 'box-trailer', d: 'صندوق بجوانب ثابتة من الصاج أو الحديد.', use: 'الأجولة والكراتين ومواد البناء والبضائع اللي محتاجة جوانب صلبة تمسكها.' },
  { n: 'تريلا فرش (سطحة)', s: 'flatbed-trailer', d: 'أرضية مفتوحة من غير جوانب، والحمولة بتتربط بالأحزمة والجنازير.', use: 'حديد التسليح والمواسير والأخشاب والألواح والمعدات والبضائع الكبيرة اللي بتتحمّل بالونش من فوق أو من الجنب.' },
  { n: 'تريلا قلاب', s: 'tipper-trailer', d: 'صندوق بيترفع هيدروليك ويتقلب، فالتفريغ بيتم في دقايق من غير عمالة.', use: 'الحمولات السائبة: رمل، زلط، سن، تراب، دولوميت، فحم، كلنكر.' },
  { n: 'تريلا مبردة', s: 'reefer-trailer', d: 'صندوق معزول بوحدة تبريد بتحافظ على درجة حرارة ثابتة طول الرحلة.', use: 'الأغذية المبردة والمجمدة، الخضار والفاكهة، منتجات الألبان، والمنتجات اللي محتاجة حرارة مضبوطة.' },
  { n: 'تريلا حاويات', s: 'container-trailer', d: 'شاسيه مجهز بأقفال لتثبيت الحاوية.', use: 'نقل الحاويات 20 و40 قدم من وإلى الموانئ والمخازن والمناطق الصناعية.' },
  { n: 'تريلا لوبد (معدات ثقيلة)', s: 'lowbed-trailer', d: 'أرضية منخفضة قريبة من الأرض حتى يبقى ارتفاع الحمولة الكلي في المسموح.', use: 'المعدات الثقيلة والماكينات العالية: لوادر، حفارات، محولات، ماكينات مصانع.' },
  { n: 'تريلا صهريج', s: 'tanker-trailer', d: 'خزان مقفول للسوائل أو المواد الناعمة السائبة، حسب نوع الصهريج وترخيصه.', use: 'المياه والزيوت والسوائل الصناعية، أو الأسمنت السائب في صهاريج البودرة.' },
  { n: 'تريلا سيارات (ناقلة)', s: 'car-carrier', d: 'دورين لتحميل أكتر من عربية في نفس الرحلة.', use: 'نقل السيارات من الموانئ والمصانع للمعارض والتوكيلات.' },
  { n: 'جامبو', s: 'jumbo', d: 'عربية نقل متوسطة بصندوق كبير.', use: 'التوزيع بين المدن والمخازن للحمولات المتوسطة.' },
  { n: 'دينا', s: 'dyna', d: 'عربية نقل خفيفة إلى متوسطة.', use: 'التوزيع داخل المدن والمسافات القصيرة.' },
  { n: 'نقل ربع', s: 'quarter-truck', d: 'عربية نقل صغيرة.', use: 'الحمولات الصغيرة والتوصيل السريع داخل المدينة.' },
  { n: 'ونش / رافعة', s: 'crane', d: 'رافعة بتتحرك لموقع الشغل.', use: 'رفع وتحميل وتنزيل المعدات والحمولات التقيلة في المواقع والمصانع.' }];
const LOAD_CLASSES = [['خفيفة', 'أقل من 3 طن'], ['متوسطة', 'من 3 لأقل من 10 طن'], ['ثقيلة', 'من 10 لأقل من 40 طن'], ['ثقيلة جداً', 'من 40 لأقل من 60 طن'], ['حمولات خاصة', '60 طن فأكثر']];

// ---- أدوات ----
const esc = (x) => String(x ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const n0 = (v) => Math.round(+v || 0).toLocaleString('en-US');
let _host = '';   // ٢٠٢٦-١٢-٣١ (تحضير التأجير): دومين الطلب — عشان اسم الشركة ييجي من ملف الشركة لما الإعدادات مافيهاش اسم
const brand = (h) => {
  // شركة مستأجرة: اسمها من ملفها (هو تعريفها، والإعدادات جوّاه قاعدة كل شركة لوحدها).
  try { const T = require('./tenant'); const t = T.current({ host: h != null ? h : _host }); if (t && t.id !== T.DEFAULT_ID && t.brand && t.brand.name_ar) return t.brand.name_ar; } catch (e) {}
  // ديزل: نفس الترتيب القديم بالحرف — إعدادات الاسم، وإلا شركة، وإلا «ديزل».
  const S = D.getSettings();
  return String(S.brand_name || '').trim() || String(S.company_name || '').trim().split(/\s+/)[0] || 'ديزل';
};
const brandT = () => (brand() === 'ديزل' ? 'Diziel - ديزل' : brand());
// ٢٠٢٦-١٢-٣١ (تحضير التأجير): نصوص الأسئلة الشائعة فيها اسم «ديزل» مكتوب بالحرف — بنستبدله باسم
// الشركة وقت التقديم. ديزل: نفس النص بالحرف (مفيش أي تغيير في البايتات).
// ٢٠٢٦-١٢-٣١ (تحضير التأجير): أي نص فيه اسم ديزل أو اسمها القانوني بيتحوّل لاسم الشركة وقت التقديم.
// ديزل: النص بيرجع زي ما هو بالحرف (مفيش أي تغيير).
const tenantCopy = (s, h) => {
  // الاستبدال بيحصل **بس** لما الدومين بتاع شركة مستأجرة (مش ديزل). ديزل: النص بيرجع بالحرف
  // مهما كان اسم الشركة في الإعدادات — من غير الشرط ده، اسم الإعدادات كان بيستبدل «ديزل» في صفحة ديزل نفسها.
  let t = null;
  try { const T = require('./tenant'); t = T.current({ host: h != null ? h : _host }); if (!t || t.id === T.DEFAULT_ID) return s; } catch (e) { return s; }
  const b = (t.brand && t.brand.name_ar) ? String(t.brand.name_ar).trim() : '';
  if (!b) return s;
  let out = String(s).split('الشبكة العنكبوتية للنقل البري').join(b).split('ديزل').join(b);

  // ٢) الصور: لوجو الشركة لو معلن، وإلا **مفيش صورة ديزل خالص** — أول حرف من الاسم في دايرة.
  const logo = typeof t.brand.logo === 'string' ? t.brand.logo.trim() : '';
  const icon = typeof t.brand.icon === 'string' ? t.brand.icon.trim() : logo;
  const letter = b.charAt(0);
  const svg = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="#1F2A44"/><text x="32" y="44" font-size="34" font-family="system-ui,Tahoma,sans-serif" fill="#ffffff" text-anchor="middle">' + letter + '</text></svg>');
  if (logo) {
    out = out.split('/img/logo-v2.png').join(logo).split('/img/logo-light-v2.png').join(logo);
  } else {
    // صورة اللوجو في الهيدر/الفوتر ⇒ دايرة بحرف الاسم
    out = out.replace(/<img[^>]*\/img\/logo-(?:light-)?v2\.png[^>]*>/g, '<span class="dz-tenant-mark" aria-label="' + b.replace(/"/g, '') + '" style="display:inline-flex;align-items:center;justify-content:center;width:42px;height:42px;border-radius:50%;background:#1F2A44;color:#fff;font:700 20px/1 system-ui,Tahoma,sans-serif">' + letter + '</span>');
  }
  const mark = '<span class="dz-tenant-mark" aria-label="' + b.replace(/"/g, '') + '" style="display:inline-flex;align-items:center;justify-content:center;width:42px;height:42px;border-radius:50%;background:#1F2A44;color:#fff;font:700 20px/1 system-ui,Tahoma,sans-serif">' + letter + '</span>';
  const fill = icon || svg;
  // علامة الهيدر (dz-mark): لوجو الشركة لو معلن، وإلا دايرة بحرف الاسم — مش علامة ديزل.
  if (!logo) out = out.replace(/<img[^>]*\/img\/dz-mark\.png[^>]*>/g, mark);
  out = out.split('/img/dz-mark.png').join(logo || svg);
  // og:image بيتبدّل كامل الأول (مش مسار جوّه دومين)، وإلا الدومين بيلزق في الـdata URI
  out = out.replace(/content="https?:\/\/diziel\.com\/icons\/site-512\.png"/g, 'content="' + fill + '"');
  // صورة الهيدر/الفوتر: لو مفيش لوجو شركة ⇒ دايرة بحرف الاسم (مفيش صورة ديزل)
  if (!icon) out = out.replace(/<img[^>]*\/icons\/site-192\.png[^>]*>/g, mark);
  out = out.split('/icons/site-192.png').join(fill).split('/icons/site-512.png').join(fill).split('/favicon.ico').join(fill);
  // ٣) الدومين: أي رابط مطلق لديزل بياخد دومين الشركة (canonical · og:url · JSON-LD) — بعد تبديل الصور
  //    عشان مايبقاش «دومين + data URI» ملزوقين.
  const dom = Array.isArray(t.brand.domains) && t.brand.domains.length ? String(t.brand.domains[0]).replace(/^https?:\/\//, '') : '';
  if (dom) out = out.split('https://diziel.com').join('https://' + dom).split('diziel.com').join(dom);
  // ٤) الهيدر بيترسم في المتصفح من باكدج التطبيق (مش من الرد)، فبنقفل علامة ديزل من ناحية الـCSS
  //    ونحط علامة الشركة: لوجو لو معلن، وإلا دايرة بحرف الاسم. ده بيمسك أي إعادة رسم في المتصفح.
  const markCss = logo
    ? '.dz-logo img.dz-mark,.dz-mark,.dz-logo .dz-tenant-mark{display:none!important}.dz-logo::before{content:"";display:inline-block;width:42px;height:42px;background:url(' + logo + ') center/contain no-repeat;margin-inline-end:8px}.dz-logo .dz-name{color:#EAF2F8!important}'
    : '.dz-logo img.dz-mark,.dz-mark,.dz-logo .dz-tenant-mark{display:none!important}.dz-logo::before{content:"' + letter + '";display:inline-flex;align-items:center;justify-content:center;width:42px;height:42px;border-radius:50%;background:#1F2A44;color:#fff;font:700 20px/1 system-ui,Tahoma,sans-serif;margin-inline-end:8px}.dz-logo .dz-name{color:#EAF2F8!important}';
  out = out.replace('</head>', '<style id="dz-tenant-brand">' + markCss + '</style></head>');
  return out;
};
const homeFaq = (h) => { const b = brand(h); const sw = (x) => (b === 'ديزل' ? x : String(x).split('ديزل').join(b)); return HOME_COPY.faq.map(([q, a2]) => [sw(q), sw(a2)]); };   // الاسم في العناوين: "ديزل" لوحدها كلمة زحمة في البحث
const legal = () => String(D.getSettings().company_name || '').trim();
const cfg = () => { try { return PR.get(); } catch { return {}; } };   // 2026-12-17: فشل التسعير ما يوقّعش الصفحة
const pricesOn = (c) => false; // قرار محمد: لا أسعار ولا شرائح عامة
const bad = (m) => Object.assign(new Error(m), { status: 400 });
function q(c, from, to, tons) { try { return PR.quote(c, { from, to, tons }, bad); } catch { return null; } }
const pd = (c, a, z) => { try { return PR.distance(c, a, z); } catch { return null; } };   // 2026-12-17: أي حساب مسافة بيفشل ما يوقّعش الصفحة
const routeUrl = (a, b) => `/routes/${SLUG[a]}-to-${SLUG[b]}`;
const ASSET_V = () => { try { const c = require('node:crypto'); const fs2 = fs; return c.createHash('sha1').update(fs2.readFileSync(path.join(__dirname, 'public', 'seo.css'))).update(fs2.readFileSync(path.join(__dirname, 'public', 'index.html'))).digest('hex').slice(0, 10); } catch { return ''; } };
function places() { return PR.PLACES.map(p => p[0]).filter(n => SLUG[n]); }
function waLink() { const S0 = D.getSettings(); const w = String(S0.emergency_whatsapp || S0.company_phone || '').replace(/\D/g, ''); if (!w) return ''; const intl = w.startsWith('0') ? '2' + w : w; return 'https://wa.me/' + intl; }

// ---- الإطار المشترك لكل صفحة ----
// أيقونات صغيرة للهيدر والفوتر والشريط السفلي (رسومات ثابتة)
const svgI = (d, s = 18) => `<svg viewBox="0 0 24 24" width="${s}" height="${s}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d.map(x => `<path d="${x}"/>`).join('')}</svg>`;
const IC = { pin: svgI(['M12 21s7-6.2 7-11a7 7 0 1 0-14 0c0 4.8 7 11 7 11z', 'M12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z'], 16), clock: svgI(['M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z', 'M12 7v5l3 2'], 16),
  calc: svgI(['M6 3h12a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z', 'M8 7h8', 'M8 12h.01', 'M12 12h.01', 'M16 12h.01', 'M8 16h.01', 'M12 16h.01', 'M16 16h.01'], 22), app: svgI(['M8 2h8a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2z', 'M11 18h2'], 22),
  play: '<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path d="M4 2.8v18.4c0 .5.5.8 1 .6l15.6-9.2c.4-.3.4-.9 0-1.2L5 2.2c-.5-.3-1 0-1 .6z" fill="currentColor"/></svg>',
  wa: '<svg viewBox="0 0 32 32" width="22" height="22" aria-hidden="true"><path fill="currentColor" d="M16 3C8.8 3 3 8.7 3 15.8c0 2.5.7 4.9 2 7L3 29l6.4-2c2 1.1 4.3 1.7 6.6 1.7 7.2 0 13-5.7 13-12.8S23.2 3 16 3zm0 23.4c-2.1 0-4.1-.6-5.9-1.7l-.4-.2-3.8 1.2 1.2-3.7-.3-.4c-1.2-1.8-1.9-3.9-1.9-6 0-5.9 4.9-10.6 11-10.6s11 4.8 11 10.6-4.9 10.8-10.9 10.8zm6-7.9c-.3-.2-2-1-2.3-1.1-.3-.1-.5-.2-.8.2-.2.3-.9 1.1-1.1 1.3-.2.2-.4.3-.7.1-.3-.2-1.4-.5-2.7-1.7-1-.9-1.7-2-1.9-2.3-.2-.3 0-.5.1-.7l.5-.6c.2-.2.2-.3.3-.6.1-.2 0-.4 0-.6l-1-2.5c-.3-.7-.6-.6-.8-.6h-.7c-.2 0-.6.1-.9.4-.3.3-1.2 1.2-1.2 2.9s1.2 3.4 1.4 3.6c.2.2 2.4 3.7 5.9 5.1 2.9 1.1 3.5.9 4.1.9.6-.1 2-.8 2.3-1.6.3-.8.3-1.5.2-1.6-.1-.2-.3-.3-.7-.5z"/></svg>' };
IC.phone = svgI(['M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z'], 22);
function page(base, { title, desc, canon, body, ld = [], crumbs = [], scripts = [] }) {
  const b = brand(); const url = base + canon; const v = ASSET_V();
  const bc = crumbs.length ? { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [{ '@type': 'ListItem', position: 1, name: 'الرئيسية', item: base + '/' }].concat(crumbs.map((c, i) => ({ '@type': 'ListItem', position: i + 2, name: c[0], item: base + c[1] }))) } : null;
  const lds = [orgLd(base)].concat(ld, bc ? [bc] : []);
  const crumbHtml = crumbs.length ? `<nav class="sx-crumbs" aria-label="مسار الصفحة"><a href="/">الرئيسية</a>${crumbs.map((c, i) => i === crumbs.length - 1 ? `<span aria-current="page">${esc(c[0])}</span>` : `<a href="${esc(c[1])}">${esc(c[0])}</a>`).join('')}</nav>` : '';
  // عنوان الصفحة على شريط كحلي (زي ثيمات اللوجستيات): أول h1 في المحتوى + مسار الصفحة
  const h1 = (body.match(/<h1[^>]*>[\s\S]*?<\/h1>/) || [])[0]; const band = h1 ? `<section class="sx-band"><div class="sx-band-in">${crumbHtml}${h1}</div></section>` : ''; const rest = h1 ? body.replace(h1, '') : crumbHtml + body;
  return `<!doctype html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${esc(url)}">
<meta property="og:type" content="website"><meta property="og:locale" content="ar_EG"><meta property="og:site_name" content="${esc(brandT())}">
<meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}"><meta property="og:url" content="${esc(url)}"><meta property="og:image" content="${esc(base)}/icons/site-512.png">
<meta name="theme-color" content="#0B2240">
<link rel="icon" href="/favicon.ico?v=2026-11-04d" sizes="any">
<link rel="preload" href="/fonts/IBMPlexSansArabic-Regular.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/seo.css?v=${v}">
${lds.map(x => `<script type="application/ld+json">${JSON.stringify(x).replace(/</g, '\\u003c')}</script>`).join('\n')}
${['/wa-track.js', ...scripts].map(x => `<script src="${esc(x)}?v=${v}" defer></script>`).join('\n')}
</head>
<body class="sx">
<header class="sx-top"><a class="sx-logo" href="/" aria-label="${esc(b)} — الرئيسية">${b === 'ديزل' ? '<img class="lg-l" src="/img/logo-v2.png" alt="Diziel - ديزل" width="767" height="220"><img class="lg-d" src="/img/logo-light-v2.png" alt="Diziel - ديزل" width="767" height="220">' : `<b>${esc(b)}</b><i></i>`}</a>
<nav class="sx-nav" aria-label="روابط الموقع"><a href="/heavy-transport-egypt">النقل الثقيل</a><a href="/cargo">الحمولات</a><a href="/prices">أسعار النقل</a><a href="/routes">خطوط النقل</a><a href="/trucks">أنواع الشاحنات</a><a href="/faq">أسئلة شائعة</a><a href="/contact">تواصل معنا</a></nav>
<a class="sx-btn line" href="/staff/">دخول لوحة التشغيل</a>${/* UI-180 (قرار محمد ٢٥ ديسمبر): الزرار الوحيد كان بيروح /staff/ — العميل والمورد اللي جاي من جوجل مالوش دخول ولا طلب */ ''}<a class="sx-btn line" href="/?login=1">تسجيل الدخول</a><a class="sx-btn" href="/quote.html">اطلب رحلة</a><a class="sx-btn" href="/calculator">احسب السعر</a>${menuHtml()}</header>
${band}<main class="sx-main">${rest}</main>
<footer class="sx-foot" id="about"><div class="sx-foot-in"><div class="sx-fc">${b === 'ديزل' ? '<img src="/img/logo-light-v2.png" alt="Diziel - ديزل" width="767" height="220" class="sx-flogo">' : `<b>${esc(b)}</b>`}<p>نقل بري للبضائع بين محافظات مصر، مع تتبع مباشر لشحنتك.</p><div class="sx-nap">${legal() ? `<span>${esc(legal())}</span>` : ''}${napHtml()}</div></div>
<nav class="sx-fc" aria-label="خدماتنا"><h4>خدماتنا</h4><a href="/heavy-transport-egypt">النقل الثقيل في مصر</a><a href="/international">النقل الدولي (السعودية، ليبيا، السودان)</a><a href="/road-freight-egypt">النقل البري للبضائع</a><a href="/heavy-loads">الحمولات الثقيلة</a><a href="/cargo">أنواع الحمولات</a><a href="/trucks">أنواع الشاحنات</a></nav>
<nav class="sx-fc" aria-label="روابط مهمة"><h4>روابط مهمة</h4><a href="/prices">أسعار النقل</a><a href="/routes">خطوط النقل</a><a href="/cities">المحافظات والمدن</a><a href="/faq">أسئلة شائعة</a><a href="/become-agent">اصبح وكيل ديزل</a></nav>
<div class="sx-fc"><h4>تطبيقات الموبايل</h4><p>حمّل تطبيقات ديزل على موبايلك أو افتحها من المتصفح: للعملاء وأصحاب الشاحنات.</p>${b === 'ديزل' ? `<a class="sx-play" href="/#about">${IC.app}<span><small>أندرويد • آيفون • ويب</small><b>حمّل التطبيقات على جهازك</b></span></a>` : ''}${waLink() ? `<a href="${esc(waLink())}" rel="nofollow">واتساب الشركة</a>` : ''}</div></div>
<div class="sx-copy">© ${new Date().getFullYear()} ${esc(b)}. كل الحقوق محفوظة.</div></footer>
<nav class="sx-dock" aria-label="اختصارات"><a href="/calculator">${IC.calc}<span>احسب السعر</span></a><a href="/track">${IC.pin}<span>تتبع شحنة</span></a>${waLink() ? `<a href="${esc(waLink())}" rel="nofollow">${IC.wa}<span>واتساب</span></a>` : ''}${b === 'ديزل' ? `<a href="/#about">${IC.app}<span>التطبيق</span></a>` : ''}</nav>
</body>
</html>`;
}
// العنوان والتليفون (من الإعدادات): نفس الصيغة في كل مكان حتى يربطهم جوجل بالشركة
const intlPhone = (v) => { const d = String(v || '').replace(/\D/g, ''); return d ? (d.startsWith('0') ? '+2' + d : d.startsWith('20') ? '+' + d : '+' + d) : ''; };
function addr() { const a = String(D.getSettings().company_address || '').trim(); if (!a) return null; const parts = a.split(/[،,]\s*/).map(x => x.trim()).filter(Boolean);
  return { '@type': 'PostalAddress', streetAddress: parts[0], addressLocality: parts[1] || undefined, addressRegion: parts[2] || parts[1] || undefined, addressCountry: 'EG' }; }
function napHtml() { const S = D.getSettings(); const a = String(S.company_address || '').trim(), t = String(S.company_phone || '').trim();
  return (a ? `<span>${esc(a)}</span>` : '') + (t ? `<span>تليفون: <span dir="ltr">${esc(t)}</span></span>` : '') + (hours() ? `<span>مواعيد العمل: ${esc(hours())}</span>` : ''); }
// مواعيد العمل (من الإعدادات). لو فيها "24" بتتكتب في بيانات جوجل المنظمة كمفتوح طول الأسبوع.
const hours = () => String(D.getSettings().company_hours || '').trim();
const ALWAYS = { '@type': 'OpeningHoursSpecification', dayOfWeek: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'], opens: '00:00', closes: '23:59' };
const open247 = () => /24/.test(hours());
function orgLd(base) {
  const S = D.getSettings(); const o = { '@context': 'https://schema.org', '@type': 'Organization', '@id': base + '/#org', name: brandT(), alternateName: [legal(), 'Spider Network'].filter(Boolean), url: base + '/', logo: base + '/icons/site-512.png',
    description: 'وسيط شحن بري للبضائع في مصر: ' + (pricesOn() ? 'سعر استرشادي من الحاسبة، و' : '') + 'تتبع مباشر للشاحنة لحد التسليم.',   /* UI-198: مفيش وعد بسعر والأسعار مقفولة */ areaServed: { '@type': 'Country', name: 'مصر' }, knowsLanguage: ['ar', 'en'] };
  const tel = intlPhone(S.company_phone || S.emergency_whatsapp); if (tel) { o.telephone = tel; o.contactPoint = { '@type': 'ContactPoint', telephone: tel, contactType: 'customer service', areaServed: 'EG', availableLanguage: ['ar'] }; if (open247()) o.contactPoint.hoursAvailable = ALWAYS; }
  const ad = addr(); if (ad) { o['@type'] = ['Organization', 'LocalBusiness']; o.address = ad; }
  if (open247()) o.openingHoursSpecification = ALWAYS;
  return o;
}
const cta = (t) => { const on = pricesOn();
  const head = esc(t || (on ? 'عايز سعر دقيق لشحنتك؟' : 'عايز عرض سعر لشحنتك؟'));
  const sub = on ? 'الحاسبة بتطلع السعر الاسترشادي في ثواني من غير تسجيل، وبعد التأكيد بتتابع الشاحنة على الخريطة.' : 'ابعت تفاصيل الشحنة وهنرد عليك بعرض سعر، وبعد التأكيد بتتابع الشاحنة على الخريطة.';
  const btn = on ? '<a class="sx-btn" href="/calculator">احسب السعر</a>' : '<a class="sx-btn" href="/quote.html">اطلب عرض سعر</a>';
  return `<div class="sx-cta"><div><b>${head}</b><span>${sub}</span></div><div class="sx-cta-b">${btn}${waLink() ? `<a class="sx-btn line" href="${esc(waLink())}" rel="nofollow">كلّمنا واتساب</a>` : ''}</div></div>`; };
const faqHtml = (items) => `<section class="sx-faq" id="faq"><h2>أسئلة شائعة</h2>${items.map(([qq, a]) => `<details><summary>${esc(qq)}</summary><p>${esc(a)}</p></details>`).join('')}</section>`;
const faqLd = (items) => ({ '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: items.map(([qq, a]) => ({ '@type': 'Question', name: qq, acceptedAnswer: { '@type': 'Answer', text: a } })) });
function tiersText(c) { let prev = 0; return c.tiers.map(t => { const s = t.upto === null ? `بعد ${n0(prev)} كم` : `من ${n0(prev)} لـ ${n0(t.upto)} كم`; if (t.upto !== null) prev = t.upto; return `${s}: ${t.rate} جنيه للطن لكل كيلو`; }).join('، '); }
function tiersTable(c) { let prev = 0; return `<div class="sx-tw"><table><caption>شرائح المسافة (سعر الطن لكل كيلو)</caption><thead><tr><th scope="col">المسافة</th><th scope="col">جنيه للطن لكل كيلو</th></tr></thead><tbody>${c.tiers.map(t => { const s = t.upto === null ? `أكتر من ${n0(prev)} كم` : `${n0(prev)} – ${n0(t.upto)} كم`; if (t.upto !== null) prev = t.upto; return `<tr><td>${s}</td><td>${t.rate}</td></tr>`; }).join('')}</tbody></table></div>`; }
const priceStr = (x) => x ? (x.low !== undefined ? `${n0(x.low)} – ${n0(x.high)} جنيه` : `${n0(x.price)} جنيه`) : '—';

// ---- أسئلة عامة: إجابات مباشرة من إعدادات النظام الحقيقية ----
function commonFaq(c) {
  const S = D.getSettings(); const pm = (S.lists && S.lists.payment_methods) || []; const docs = OB.DEFAULT_DOCS; const out = [];
  if (pricesOn(c)) {
    out.push(['كيف يُحسب سعر النقل الثقيل؟', `السعر بيتحسب بالشرائح زي الكهربا: كل جزء من المسافة بيتحاسب بسعر شريحته (${tiersText(c)}). الناتج هو سعر الطن، وبيتضرب في الوزن الأساسي ${c.base_tons} طن. كل ما المسافة تطول، متوسط سعر الكيلو يقل.`]);
    out.push(['هل السعر اللي في الموقع نهائي؟', 'لأ، ده سعر استرشادي وغير ملزم، وهو قبل ضريبة القيمة المضافة. السعر النهائي بيتأكد بعد مراجعة فريق ' + brand() + ' لتفاصيل الشحنة: نوع البضاعة، مواعيد التحميل، وظروف الطريق.']);
    out.push(['أقل وزن وأقل مسافة بيتحاسبوا كام؟', `الوزن الأقل من ${c.base_tons} طن بيتحاسب كرحلة كاملة (${c.base_tons} طن)، وأقل مسافة بتتحاسب ${n0(c.min_km)} كم.`]);
  }
  out.push(['إزاي أتابع شحنتي؟', 'بعد ما الرحلة تبدأ، السائق بيشارك موقعه من تطبيق السائقين أو رابط التتبع، والموقع بيتحدّث كل 20 ثانية على الخريطة عندك وعند عميلك. وكمان بتشوف مراحل الرحلة: بدأت، اتحمّلت، في الطريق، اتسلّمت. وتقدر تتابع رقم التتبع (DZ…) من صفحة التتبع من غير تسجيل دخول، ولو عندك حساب بتشوف كل رحلاتك ومستنداتك.']);
  if (hours()) out.push(['إيه مواعيد العمل؟', open247() ? `${brand()} شغالة 24 ساعة طوال أيام الأسبوع. تقدر تطلب نقلة أو عرض سعر، وتتابع شحنتك على الخريطة في أي وقت، والتواصل متاح على التليفون والواتساب طول اليوم.` : `مواعيد العمل: ${hours()}. طلب النقل وتتبع الشحنة متاحين من الموقع والتطبيق في أي وقت.`]);
  out.push(['بتنقلوا لأي محافظات؟', 'نقل بري بين كل محافظات مصر، من موانئ الإسكندرية ودمياط وبورسعيد والعين السخنة والمناطق الصناعية لحد الصعيد والبحر الأحمر وسيناء والوادي الجديد.']);
  out.push(['إيه المستندات المطلوبة لفتح حساب؟', `للعميل (شركة): ${docs.client.join('، ')}. لصاحب الشاحنات (مورد): ${docs.supplier.join('، ')}. للسائق: ${docs.driver.join('، ')}. المستندات بتتراجع قبل تفعيل الحساب.`]);
  out.push(['عندي شاحنات، أشتغل معاكم إزاي؟', 'افتح حساب مورد من الموقع، ارفع مستنداتك، وبعد المراجعة ضيف شاحناتك وسواقينك (كل واحد بيتراجع)، وبعدها بتاخد رحلات وتتابع مستحقاتك من تطبيق الموردين.']);
  out.push(['إزاي بيتم إثبات التسليم؟', 'السائق بيرفع صورة إثبات التسليم (إيصال الاستلام الموقّع) من تطبيقه، وبتتسجل على الرحلة. أي عجز أو تلف لازم يتكتب على بوليصة النقل وقت الاستلام قبل التوقيع.']);
  if (pm.length) out.push(['إيه طرق الدفع المتاحة؟', pm.join('، ') + '.']);
  return out;
}

// ---- الصفحة الرئيسية: محتوى جاهز جوه index.html (التطبيق بيستبدله أول ما يشتغل) ----
const HOME_COPY = {
 "h1": "ديزل... منصتك لإدارة النقل البري الثقيل من أول نقطة للتحميل لحد التسليم",
 "sub": "بتربطك بموردين نقل معتمدين وأصحاب عربيات ووكلاء في مكان واحد، ومعاك خطوة بخطوة في متابعة الرحلة والمستندات والحسابات من البداية للنهاية.",
 "problem": "إدارة شحنات النقل البري بتتوزع عادة على مكالمات متفرقة ورسايل واتساب وورق وملفات إكسل منفصلة، وده بيخلي متابعة كل رحلة ومستنداتها وحساباتها مجهود يومي محتاج وقت وتركيز، خصوصًا لما يبقى فيه أكتر من مورد وأكتر من عربية في نفس الوقت.",
 "solution": "ديزل منصة واحدة بتجمع صاحب البضاعة مع موردين النقل المعتمدين وأصحاب العربيات والوكلاء، وبتدي مساحة لإدارة الرحلة من الطلب لحد التسليم، مع متابعة للمستندات والحسابات الخاصة بكل عملية في مكان واحد.",
 "who": "المنصة موجهة لأصحاب البضاعة اللي محتاجين ينقلوا شحناتهم براحة، وكمان لموردين النقل وأصحاب العربيات والوكلاء اللي بيدوروا على عمل وتنسيق أوضح لرحلاتهم.",
 "features": [
  [
   "شبكة موردين معتمدين",
   "وصول لمجموعة من موردين النقل وأصحاب العربيات والوكلاء المعتمدين على المنصة، بدل ما تدور وتتأكد من كل جهة لوحدها."
  ],
  [
   "إدارة الرحلات في مكان واحد",
   "متابعة كل رحلة من لحظة الطلب لحد التسليم من خلال المنصة، من غير ما تتوه بين وسايل تواصل مختلفة."
  ],
  [
   "تنظيم المستندات",
   "مستندات كل رحلة (زي الأوراق المرتبطة بالشحنة والتسليم) متجمعة ومرتبطة بالعملية نفسها، سهل ترجع لها وقت ما تحتاج."
  ],
  [
   "متابعة الحسابات",
   "حسابات كل عملية نقل مربوطة بالرحلة، وده بيسهّل عليك متابعة الالتزامات المالية الخاصة بكل طرف."
  ],
  [
   "ربط أطراف العملية",
   "صاحب البضاعة والمورد وصاحب العربية والوكيل، كل واحد بيشتغل من خلال نفس المنصة على نفس العملية."
  ],
  [
   "مرونة التعامل مع أكتر من طرف",
   "المنصة مبنية لاستيعاب تعاملك مع أكثر من مورد وأكثر من شاحنة في الوقت نفسه دون تعارض في المتابعة."
  ]
 ],
 "steps": [
  "سجّل طلب النقل: تدخل بيانات الشحنة والرحلة المطلوبة على المنصة.",
  "اختار المورد أو العربية المناسبة: تشوف الموردين وأصحاب العربيات والوكلاء المتاحين على المنصة وتختار المناسب للرحلة.",
  "تابع الرحلة أول بأول: تتابع حالة الرحلة من خلال المنصة لحد ما توصل وتتسلّم.",
  "راجع المستندات والحسابات: بعد التسليم، تراجع مستندات الرحلة وحساباتها من نفس المكان."
 ],
 "faq": [
  [
   "ديزل منصة إيه بالظبط؟",
   "منصة بتربط صاحب البضاعة بموردين نقل معتمدين وأصحاب عربيات ووكلاء، ومعاها إدارة للرحلات والمستندات والحسابات."
  ],
  [
   "مين يقدر يستخدم المنصة؟",
   "أصحاب البضاعة الذين يحتاجون إلى نقل شحناتهم، وكذلك موردو النقل وأصحاب الشاحنات والوكلاء."
  ],
  [
   "كيف تتابع الرحلة بعد التسجيل؟",
   "من خلال المنصة نفسها، هتقدر تتابع حالة الرحلة من التسجيل لحد التسليم."
  ],
  [
   "المستندات بتتسجل فين؟",
   "كل رحلة ليها مستنداتها الخاصة متجمعة ومرتبطة بيها جوه المنصة."
  ],
  [
   "فيه متابعة للحسابات الخاصة بكل رحلة؟",
   "أيوه، حسابات كل عملية نقل مربوطة بالرحلة الخاصة بيها على المنصة."
  ],
  [
   "لو عندي أكتر من شحنة في نفس الوقت؟",
   "المنصة مصممة لاستيعاب متابعة أكثر من رحلة ومورد وشاحنة في الوقت نفسه."
  ]
 ],
 "buttons": [
  "سجّل طلب نقل الآن",
  "اطلب عرض نقل",
  "انضم كمورد نقل",
  "انضم كصاحب عربية",
  "تواصل معانا",
  "اعرف أكتر عن ديزل",
  "ابدأ رحلتك الأولى",
  "تابع رحلتك"
 ]
};

function homeCopyHtml() {
  const C = HOME_COPY;
  const feats = C.features.map(([t, x]) => `<li><b>${esc(t)}:</b> ${esc(x)}</li>`).join('');
  const steps = C.steps.map(x => { const i = x.indexOf(':'); return i > 0 ? `<li><b>${esc(x.slice(0, i))}:</b>${esc(x.slice(i + 1))}</li>` : `<li>${esc(x)}</li>`; }).join('');
  return `<h2>المشكلة / الحل / لمين</h2><p><b>المشكلة:</b> ${esc(C.problem)}</p><p><b>الحل:</b> ${esc(C.solution)}</p><p><b>لمين:</b> ${esc(C.who)}</p><h2>المميزات</h2><ul>${feats}</ul><h2>إزاي بتشتغل</h2><ol>${steps}</ol>`;
}
function homeSsr(base) {
  const c = cfg(); const b = brand(); const on = pricesOn(c); const faq = homeFaq();
  const popular = []; for (const a of HUBS.slice(0, 3)) for (const z of ['أسيوط', 'المنيا', 'أسوان', 'القاهرة', 'الإسكندرية']) if (a !== z) popular.push([a, z]);
  const rows = popular.slice(0, 10).map(([a, z]) => { const x = on ? q(c, a, z, c.base_tons) : null; const d = pd(c, a, z); return `<li><a href="${routeUrl(a, z)}">نقل بضائع من ${esc(a)} إلى ${esc(z)}</a>${d ? ` — حوالي ${n0(d.km)} كم` : ''}${x ? ` — ${priceStr(x)} للتريلا` : (on ? ' — الحساب مش متاح دلوقتي' : '')}</li>`; }).join('');
  const html = `<div class="sx-ssr" id="ssr-root">
<h1>${esc(HOME_COPY.h1)}</h1>
<p>${esc(HOME_COPY.sub)}</p>
${homeCopyHtml()}
${`<div class="sx-cta"><div><b>عايز تعرف سعر شحنتك؟</b><span>اطلب عرض سعر وهنرد عليك بسعر مكتوب قبل ما تتحرك.</span></div><div class="sx-cta-b"><a class="sx-btn" href="${esc(base)}/ar/quote">سجّل طلب نقل الآن</a>${waLink() ? `<a class="sx-btn line" href="${esc(waLink())}" rel="nofollow">تواصل معانا</a>` : ''}</div></div>`}
<h2>خطوط نقل مطلوبة</h2><ul>${rows}</ul><p><a href="/heavy-transport-egypt">النقل الثقيل في مصر</a> • <a href="/road-freight-egypt">النقل البري للبضائع</a> • <a href="/cargo">أنواع الحمولات</a> • <a href="/routes">كل خطوط النقل</a> • <a href="/cities">المحافظات والمدن</a> • <a href="/trucks">أنواع الشاحنات</a></p>
</div>`;
  const faqBlock = `<section class="sx-faq" id="ssr-faq"><h2>أسئلة شائعة</h2>${faq.map(([qq, a]) => `<details><summary>${esc(qq)}</summary><p>${esc(a)}</p></details>`).join('')}<p class="sx-more"><a href="/faq">كل الأسئلة</a> • <a href="/prices">أسعار النقل</a> • <a href="/routes">خطوط النقل</a> • <a href="/trucks">أنواع الشاحنات</a></p></section>`;
  const site = { '@context': 'https://schema.org', '@type': 'WebSite', '@id': base + '/#site', name: brandT(), url: base + '/', inLanguage: 'ar', publisher: { '@id': base + '/#org' } };
  const service = { '@context': 'https://schema.org', '@type': 'Service', serviceType: 'نقل بري للبضائع', provider: { '@id': base + '/#org' }, areaServed: { '@type': 'Country', name: 'مصر' }, url: base + '/' };
  return { html: html + faqBlock, ld: [orgLd(base), site, service, faqLd(faq)] };
}
function homeHtml(base, raw) {
  const s = homeSsr(base); const desc = `${brand()}: وسيط شحن بري للبضائع بين كل محافظات مصر ${pricesOn() ? ' بسعر استرشادي من الحاسبة' : ''}، وتتبع مباشر للشاحنة على الخريطة لحد التسليم. تريلات ستارة وجوانب وفرش وقلاب ومبردة وحاويات.`;   // بند 455: «وسيط شحن بري» ظاهرة في وصف صفحة الهبوط (meta description + og:description)
  const head = `<link rel="canonical" href="${esc(base)}/">\n<meta property="og:type" content="website"><meta property="og:locale" content="ar_EG"><meta property="og:site_name" content="${esc(brandT())}"><meta property="og:title" content="${esc(brandT())} | نقل بري ونقل ثقيل للبضائع في مصر"><meta property="og:description" content="${esc(desc)}"><meta property="og:url" content="${esc(base)}/"><meta property="og:image" content="${esc(base)}/icons/site-512.png">\n` + s.ld.map(x => `<script type="application/ld+json">${JSON.stringify(x).replace(/</g, '\\u003c')}</script>`).join('\n');
  const _homeOut = raw.replace(/<link rel="canonical"[^>]*>\s*/g, '').replace(/<title>[^<]*<\/title>/, `<title>${esc(brandT())} | نقل بري ونقل ثقيل للبضائع في مصر بسعر واضح وتتبع مباشر</title>`)   // UJ-SEO-10: index.html بقى فيه canonical ثابت — بنشيله قبل ما نحط بتاع baseOf عشان مايبقاش اتنين
    .replace(/<meta name="description"[^>]*>/, `<meta name="description" content="${esc(desc)}">`)
    // PROD-HOME-CANONICAL (2026-12-22): الـhead (فيه الـcanonical) كان بيتحط عند العلامة <!--manifest-->
    // اللي server.js بياكلها قبل ما الدالة تشتغل، فالصفحة كانت بتطلع بدون canonical خالص.
    // دلوقتي بيتحط قبل </head> مباشرة — مش معتمد على علامة حد تاني.
    .replace('</head>', head + '\n</head>')
    .replace('<div id="app"></div>', `<div id="app"><div class="dz-ssr-staff" style="text-align:center;padding:6px 10px"><a href="/staff/" style="color:#0B2240;font:600 12px/1 system-ui,-apple-system,Segoe UI,Tahoma,sans-serif;text-decoration:underline;opacity:.75">دخول لوحة التشغيل (للفريق)</a></div>${s.html}</div>`);
  return _homeOut.indexOf(head) >= 0 ? _homeOut : head + _homeOut;   // شبكة أمان: لو مفيش </head> الـhead بيتحط في الأول
}

// ---- صفحة الأسعار ----
function pricesPage(base) {
  const c = cfg(); const on = pricesOn(c); const b = brand(); const faq = commonFaq(c).slice(0, on ? 3 : 0);
  const pairs = [['الإسكندرية', 'القاهرة'], ['العين السخنة', 'القاهرة'], ['دمياط', 'القاهرة'], ['بورسعيد', 'العاشر من رمضان'], ['الإسكندرية', 'أسيوط'], ['العين السخنة', 'أسيوط'], ['القاهرة', 'المنيا'], ['القاهرة', 'سوهاج'], ['القاهرة', 'أسوان'], ['الإسكندرية', 'مرسى مطروح'], ['العين السخنة', 'الغردقة'], ['القاهرة', 'العريش']];
  let body;
  if (!on) body = `<h1>أسعار نقل البضائع في مصر</h1><p>الأسعار بتتحدد لكل شحنة حسب المسافة والوزن ونوع الشاحنة. اطلب عرض سعر وهنرد عليك.</p>${cta()}`;
  else {
    const ex = q(c, 'الإسكندرية', 'أسيوط', c.base_tons);
    body = `<h1>أسعار النقل الثقيل في مصر — بتتحسب قدامك</h1>
<p class="sx-lead">${esc(b)} بتنشر طريقة حساب سعر النقل كاملة: سعر للطن لكل كيلو بيقل كل ما المسافة تطول، مضروب في الوزن الأساسي ${c.base_tons} طن. كل الأسعار هنا استرشادية ومحسوبة بنفس الحاسبة اللي في الموقع.</p>
<h2>طريقة الحساب</h2>
<ol><li>المسافة بتتقسم على الشرائح، وكل جزء بيتحاسب بسعر شريحته (زي شرائح الكهربا).</li><li>مجموع الشرائح = سعر الطن للرحلة.</li><li>سعر الطن × ${c.base_tons} طن = سعر النقلة. الوزن الأقل من ${c.base_tons} طن بيتحاسب كرحلة كاملة، والزيادة فوقه ليها نسبة زيادة لكل طن.</li><li>أقل مسافة محاسبة ${n0(c.min_km)} كم${c.round_to ? `، والسعر بيتقرّب لأقرب ${c.round_to} جنيه` : ''}.</li>${c.fuel && c.fuel.on ? '<li>السعر بيتعدّل حسب سعر السولار الحالي.</li>' : ''}${(c.factors || []).some(f => (f.options || []).some(o => o.mult !== 1 || o.add)) ? '<li>نوع الشاحنة والحمولة ممكن يزوّدوا السعر أو يقلّلوه، والحاسبة بتوضّح ده.</li>' : ''}${c.spread > 0 ? `<li>النطاق اللي بيظهر = السعر ${+(c.spread * 100).toFixed(1)}% زيادة ونقص.</li>` : ''}<li>كل الأسعار قبل ضريبة القيمة المضافة.</li></ol>
${tiersTable(c)}
${ex ? `<h2>مثال: الإسكندرية ← أسيوط</h2><p>المسافة حوالي ${n0(ex.km)} كم${ex.km_exact ? '' : ' (تقريبية)'}. سعر الطن ${n0(ex.slabs.reduce((s, x) => s + x.amount, 0))} جنيه، وسعر النقلة ${c.base_tons} طن: <b>${priceStr(ex)}</b>.</p>
<div class="sx-tw"><table><caption>تفصيل الشرائح للمثال</caption><thead><tr><th scope="col">الجزء من المسافة</th><th scope="col">كم</th><th scope="col">سعر الشريحة</th><th scope="col">جنيه للطن</th></tr></thead><tbody>${ex.slabs.map(s => `<tr><td>${n0(s.from)} – ${n0(s.to)} كم</td><td>${n0(s.km)}</td><td>${s.rate}</td><td>${s.amount.toLocaleString('en-US')}</td></tr>`).join('')}</tbody></table></div><p>الجدول ده بيوضّح سعر الطن من الشرائح بس. السعر المعروض فوق هو بعد باقي بنود طريقة الحساب. السعر النهائي بتشوفه في عرض السعر قبل ما توافق عليه.</p>` : ''}
<h2>أسعار خطوط مطلوبة (حمولة ${c.base_tons} طن)</h2>
<div class="sx-tw"><table><thead><tr><th scope="col">الخط</th><th scope="col">المسافة التقريبية</th><th scope="col">السعر الاسترشادي</th></tr></thead><tbody>${pairs.map(([a, z]) => { const x = q(c, a, z, c.base_tons); return x ? `<tr><td><a href="${routeUrl(a, z)}">${esc(a)} ← ${esc(z)}</a></td><td>${n0(x.km)} كم</td><td>${priceStr(x)}</td></tr>` : ''; }).join('')}</tbody></table></div>
<p class="sx-note">${esc(c.note || 'السعر استرشادي وغير ملزم.')} المسافات التقريبية محسوبة من إحداثيات المدن، والسعر النهائي بيتأكد بعد مراجعة تفاصيل الشحنة.</p>
${cta()}${faqHtml(faq)}`;
  }
  return page(base, { title: `أسعار النقل الثقيل في مصر ${new Date().getFullYear()} — ${brandT()}`, desc: on ? `طريقة حساب سعر النقل الثقيل بالشرائح وأسعار استرشادية لخطوط النقل بين محافظات مصر: ${tiersText(c).slice(0, 90)}…` : 'أسعار نقل البضائع بين محافظات مصر حسب المسافة والوزن ونوع الشاحنة.', canon: '/prices', body, ld: faq.length ? [faqLd(faq)] : [], crumbs: [['أسعار النقل', '/prices']] });
}

// ---- صفحة خط: من ← إلى ----
function routePage(base, a, z) {
  const c = cfg(); const on = pricesOn(c); const b = brand(); const d = pd(c, a, z); if (!d || !(d.km > 0)) return null;
  const tons = [c.base_tons, c.base_tons + 10, c.base_tons + 20]; const qs = on ? tons.map(t => [t, q(c, a, z, t)]).filter(x => x[1]) : []; const main = qs[0] && qs[0][1];
  const approx = d.exact ? '' : ' (تقريبية)';
  const faq = [[`كام سعر نقلة من ${a} إلى ${z}؟`, main ? `السعر الاسترشادي لتريلا ${c.base_tons} طن من ${a} إلى ${z} حوالي ${priceStr(main)}، على مسافة حوالي ${n0(d.km)} كم${approx}. السعر النهائي بيتأكد بعد مراجعة تفاصيل الشحنة.` : `السعر بيتحدد حسب الوزن ونوع الشاحنة. المسافة حوالي ${n0(d.km)} كم${approx}. اطلب عرض سعر من الموقع.`],
    [`المسافة من ${a} إلى ${z} كام كيلو؟`, `حوالي ${n0(d.km)} كم بالطريق${d.exact ? '، وده رقم المسافة المسجلة عندنا للخط ده' : '، محسوبة تقريبياً من إحداثيات المدينتين'}.`],
    ['كيف أتابع الشحنة على الطريق؟', 'السائق بيشارك موقعه من تطبيق السائقين، والشاحنة بتظهر على الخريطة عندك لحد التسليم ورفع إثبات التسليم.']];
  const near = places().filter(x => x !== a && x !== z && HUBS.includes(a)).map(x => [x, pd(c, z, x)]).filter(x => x[1]).sort((u, v) => u[1].km - v[1].km).slice(0, 6).map(x => x[0]);
  const ex = main ? main.slabs : [];
  const body = `<h1>نقل بضائع من ${esc(a)} إلى ${esc(z)}</h1>
<p class="sx-lead">نقل بري من ${esc(a)} إلى ${esc(z)} على مسافة حوالي <b>${n0(d.km)} كم</b>${approx}.${main ? ` السعر الاسترشادي لتريلا ${c.base_tons} طن: <b>${priceStr(main)}</b>.` : ''} الشاحنة بتظهر على الخريطة من موبايل السائق لحد التسليم.</p>
${ABOUT[a] || ABOUT[z] ? `<ul class="sx-facts">${ABOUT[a] ? `<li><b>${esc(a)}:</b> ${esc(ABOUT[a])}</li>` : ''}${ABOUT[z] ? `<li><b>${esc(z)}:</b> ${esc(ABOUT[z])}</li>` : ''}</ul>` : ''}
${qs.length ? `<h2>السعر الاسترشادي حسب الوزن</h2><div class="sx-tw"><table><thead><tr><th scope="col">الوزن</th><th scope="col">السعر الاسترشادي</th><th scope="col">للطن</th></tr></thead><tbody>${qs.map(([t, x]) => `<tr><td>${t} طن</td><td>${priceStr(x)}</td><td>${n0(x.per_ton)} جنيه</td></tr>`).join('')}</tbody></table></div><p class="sx-note">الوزن الأقل من ${c.base_tons} طن بيتحاسب كرحلة كاملة. ${esc(c.note || '')}</p>` : ''}
${ex.length ? `<h2>السعر ده جاي منين؟</h2><div class="sx-tw"><table><caption>شرائح المسافة على الخط ده</caption><thead><tr><th scope="col">الجزء من المسافة</th><th scope="col">كم</th><th scope="col">جنيه للطن لكل كيلو</th><th scope="col">جنيه للطن</th></tr></thead><tbody>${ex.map(s => `<tr><td>${n0(s.from)} – ${n0(s.to)} كم</td><td>${n0(s.km)}</td><td>${s.rate}</td><td>${s.amount.toLocaleString('en-US')}</td></tr>`).join('')}</tbody></table></div><p>مجموع الشرائح = سعر الطن، وبيتضرب في ${c.base_tons} طن. <a href="/prices">طريقة حساب الأسعار</a></p>` : ''}
<h2>الشاحنات المناسبة</h2><p>${TRUCKS.slice(0, 6).map(t => `<a href="/trucks/${t.s}">${esc(t.n)}</a>`).join(' • ')} — اختار النوع حسب البضاعة. <a href="/trucks">دليل أنواع الشاحنات</a></p>
${cta(`اطلب نقلة من ${a} إلى ${z}`)}
${faqHtml(faq)}
<section class="sx-rel"><h2>خطوط قريبة</h2><ul>${HUBS.includes(z) ? `<li><a href="${routeUrl(z, a)}">من ${esc(z)} إلى ${esc(a)}</a></li>` : ''}${near.map(x => `<li><a href="${routeUrl(a, x)}">من ${esc(a)} إلى ${esc(x)}</a></li>`).join('')}<li><a href="/cities/${SLUG[a]}">كل الخطوط من ${esc(a)}</a></li><li><a href="/cities/${SLUG[z]}">النقل من وإلى ${esc(z)}</a></li></ul></section>`;
  const svc = { '@context': 'https://schema.org', '@type': 'Service', name: `نقل بضائع من ${a} إلى ${z}`, serviceType: 'نقل بري للبضائع', provider: { '@id': base + '/#org' }, areaServed: [{ '@type': 'City', name: a }, { '@type': 'City', name: z }], url: base + routeUrl(a, z) };
  if (main) svc.offers = { '@type': 'Offer', priceCurrency: 'EGP', price: main.price, description: `سعر استرشادي لنقلة ${c.base_tons} طن` };
  return page(base, { title: `نقل بضائع من ${a} إلى ${z}${main ? ` — سعر النقلة ${priceStr(main)}` : ''} | ${brandT()}`, desc: `نقل بضائع من ${a} إلى ${z}: المسافة حوالي ${n0(d.km)} كم${main ? `، والسعر الاسترشادي لنقلة ${c.base_tons} طن ${priceStr(main)}` : ''}. تتبع مباشر للشاحنة لحد التسليم.`, canon: routeUrl(a, z), body, ld: [svc, faqLd(faq)], crumbs: [['خطوط النقل', '/routes'], [`من ${a}`, `/cities/${SLUG[a]}`], [`${a} ← ${z}`, routeUrl(a, z)]] });
}
function routePairs() { const ps = places(); const out = []; for (const a of HUBS) for (const z of ps) if (a !== z) out.push([a, z]); return out; }
function routesIndex(base) {
  const c = cfg(); const on = pricesOn(c);
  const body = `<h1>خطوط نقل البضائع بين محافظات مصر</h1><p class="sx-lead">خطوط النقل الثقيل من الموانئ والمناطق الصناعية الكبيرة لكل المحافظات، مع المسافة${on ? ' والسعر الاسترشادي' : ''} لكل خط.</p>
${HUBS.map(a => `<section class="sx-hub"><h2 id="${SLUG[a]}">من ${esc(a)}</h2><ul class="sx-grid">${places().filter(z => z !== a).map(z => { const d = pd(c, a, z); const x = on ? q(c, a, z, c.base_tons) : null; return `<li><a href="${routeUrl(a, z)}">${esc(a)} ← ${esc(z)}</a><small>${d ? n0(d.km) + ' كم' : ''}${x ? ' • ' + priceStr(x) : ''}</small></li>`; }).join('')}</ul></section>`).join('')}${cta()}`;
  return page(base, { title: `خطوط النقل الثقيل بين محافظات مصر — المسافات والأسعار | ${brandT()}`, desc: 'خطوط النقل الثقيل من القاهرة والإسكندرية والعين السخنة وبورسعيد ودمياط والعاشر من رمضان لكل محافظات مصر، بالمسافة والسعر الاسترشادي.', canon: '/routes', body, crumbs: [['خطوط النقل', '/routes']] });
}
function cityPage(base, a) {
  const c = cfg(); const on = pricesOn(c); const rows = HUBS.filter(h => h !== a).map(h => { const d = pd(c, h, a); const x = on ? q(c, h, a, c.base_tons) : null; return d ? `<tr><td><a href="${routeUrl(h, a)}">${esc(h)} ← ${esc(a)}</a></td><td>${n0(d.km)} كم</td>${on ? `<td>${priceStr(x)}</td>` : ''}</tr>` : ''; }).join('');
  const out = HUBS.includes(a) ? `<h2>من ${esc(a)} لكل المحافظات</h2><ul class="sx-grid">${places().filter(z => z !== a).map(z => `<li><a href="${routeUrl(a, z)}">${esc(a)} ← ${esc(z)}</a></li>`).join('')}</ul>` : '';
  const body = `<h1>نقل بضائع من وإلى ${esc(a)}</h1><p class="sx-lead">${ABOUT[a] ? esc(ABOUT[a]) + ' ' : ''}${esc(brand())} بتنقل البضائع من وإلى ${esc(a)} مع تتبع مباشر للشاحنة لحد التسليم.</p>
<h2>المسافة${on ? ' والسعر' : ''} من المراكز الرئيسية إلى ${esc(a)}</h2><div class="sx-tw"><table><thead><tr><th scope="col">الخط</th><th scope="col">المسافة التقريبية</th>${on ? `<th scope="col">تريلا ${c.base_tons} طن</th>` : ''}</tr></thead><tbody>${rows}</tbody></table></div>${out}${cta()}`;
  return page(base, { title: `نقل بضائع من وإلى ${a} — المسافات والأسعار | ${brandT()}`, desc: `نقل بضائع من وإلى ${a}: المسافة والسعر الاسترشادي من القاهرة والإسكندرية والعين السخنة وبورسعيد ودمياط والعاشر من رمضان، وتتبع مباشر للشاحنة.`, canon: `/cities/${SLUG[a]}`, body, crumbs: [['المحافظات والمدن', '/cities'], [a, `/cities/${SLUG[a]}`]] });
}
function citiesIndex(base) {
  const body = `<h1>نقل البضائع في كل محافظات ومدن مصر</h1><p class="sx-lead">اختار المدينة لمعرفة المسافة والسعر الاسترشادي للنقل من وإليها.</p><ul class="sx-grid">${places().map(a => `<li><a href="/cities/${SLUG[a]}">${esc(a)}</a>${ABOUT[a] ? `<small>${esc(ABOUT[a])}</small>` : ''}</li>`).join('')}</ul>${cta()}`;
  return page(base, { title: `نقل بضائع لكل محافظات مصر — ${brandT()}`, desc: 'نقل بري للبضائع لكل محافظات ومدن مصر: الموانئ والمناطق الصناعية والصعيد والبحر الأحمر وسيناء.', canon: '/cities', body, crumbs: [['المحافظات والمدن', '/cities']] });
}
// GEO-7: بيانات منظمة للموديلات — Product + Vehicle لكل صفحة نوع شاحنة (بلا سعر مختلق)
function vehicleLd(t, base) {
  const url = base + '/trucks/' + t.s;
  return {
    '@context': 'https://schema.org', '@type': ['Product', 'Vehicle'],
    name: t.n, description: `${t.d} ${t.use}`.trim(), url,
    brand: { '@type': 'Brand', name: brandT() },
    category: 'شاحنات نقل بضائع',
    additionalProperty: [
      { '@type': 'PropertyValue', name: 'الاستخدام', value: t.use },
      { '@type': 'PropertyValue', name: 'فئة', value: 'نقل بري للبضائع' }
    ],
    isRelatedTo: { '@type': 'Service', name: 'نقل بري للبضائع', provider: { '@type': 'Organization', name: brandT() }, areaServed: { '@type': 'Country', name: 'مصر' }, url: base + '/' }
  };
}
function trucksIndex(base) {
  const body = `<h1>أنواع الشاحنات والتريلات لنقل البضائع</h1><p class="sx-lead">اختيار نوع الشاحنة الصح بيوفر في السعر وبيحمي البضاعة. ده دليل مختصر لكل نوع والبضائع المناسبة ليه.</p>
<h2>فئات الحمولة</h2><div class="sx-tw"><table><thead><tr><th scope="col">الفئة</th><th scope="col">الحمولة</th></tr></thead><tbody>${LOAD_CLASSES.map(([x, y]) => `<tr><td>${x}</td><td>${y}</td></tr>`).join('')}</tbody></table></div>
<h2>الأنواع</h2><ul class="sx-cards">${TRUCKS.map(t => `<li><h3><a href="/trucks/${t.s}">${esc(t.n)}</a></h3><p>${esc(t.d)}</p><p><b>مناسبة لـ:</b> ${esc(t.use)}</p></li>`).join('')}</ul>${cta('مش متأكد تختار أنهي نوع؟')}`;
  return page(base, { title: `أنواع التريلات والشاحنات لنقل البضائع في مصر — دليل ${brandT()}`, desc: 'دليل أنواع الشاحنات: تريلا ستارة، جوانب، فرش (سطحة)، قلاب، مبردة، حاويات، لوبد، صهريج، ناقلة سيارات، والبضائع المناسبة لكل نوع.', canon: '/trucks', body, crumbs: [['أنواع الشاحنات', '/trucks']] });
}
function truckPage(base, t) {
  const faq = [[`إمتى أستخدم ${t.n}؟`, `${t.d} مناسبة لـ: ${t.use}`], [`أطلب ${t.n} إزاي؟`, `من الموقع: احسب السعر واختار نوع الشاحنة، أو افتح حساب عميل واطلب النقلة، وهنأكدلك الشاحنة والسائق قبل التحميل.`]];
  const body = `<h1>${esc(t.n)}: الاستخدامات والبضائع المناسبة</h1><p class="sx-lead">${esc(t.d)}</p><h2>مناسبة لنقل</h2><p>${esc(t.use)}</p>
<h2>أنواع تانية</h2><ul class="sx-grid">${TRUCKS.filter(x => x !== t).map(x => `<li><a href="/trucks/${x.s}">${esc(x.n)}</a></li>`).join('')}</ul>${cta(`اطلب ${t.n}`)}${faqHtml(faq)}`;
  return page(base, { title: `${t.n} لنقل البضائع — الاستخدامات والسعر | ${brandT()}`, desc: `${t.n}: ${t.d} مناسبة لـ ${t.use}`.slice(0, 160), canon: `/trucks/${t.s}`, body, ld: [vehicleLd(t, base), faqLd(faq)], crumbs: [['أنواع الشاحنات', '/trucks'], [t.n, `/trucks/${t.s}`]] });   // GEO-7
}
// UI-193 (قرار محمد ٢٥ ديسمبر): مفيش صفحة «تواصل معنا» في الموقع خالص — المورد اللي اتعطل في التسجيل مالوش طريق.
//   الصفحة دي بتجمع قنوات التواصل الحقيقية (واتساب · إيميل) وبتوجّه كل حالة للمكان الصح.
function contactPage(base) {
  const b = brand(); const wa = waLink('استفسار من موقع ' + b + ': ');
  const mail = 'info@diziel.com';
  const items = [
    ['تعطّل في التسجيل؟', 'ابعتلنا اسمك ورقمك ونوع حسابك (عميل · مالك عربية · سواق · وكيل)، وهنكمّل التسجيل معاك.', wa],
    ['عايز سعر نقل؟', 'اطلب عرض سعر من الفورم وهنرد عليك بسعر مكتوب.', base + '/quote.html'],
    ['متابعة شحنة؟', 'رقم التتبع (DZ…) بيتابع من صفحة التتبع من غير تسجيل دخول.', base + '/track'],
    ['شكوى أو مطالبة؟', 'اكتب التفاصيل ورقم النقلة، وهنفتح ملف ونرد عليك.', 'mailto:' + mail],
  ];
  const cards = items.map(([t0, d0, href]) => `<div class="sx-card" style="margin:10px 0"><h3 style="margin:0 0 6px">${esc(t0)}</h3><p style="margin:0 0 10px">${esc(d0)}</p><a class="sx-btn" href="${esc(href || ('mailto:' + mail))}" rel="nofollow">تواصل</a></div>`).join('');
  const body = `<h1>تواصل مع ${esc(b)}</h1><p>احنا هنا. اختار حالتك من اللي تحت، وكل قناة بتوصل لفريق مختص.</p>${cards}`
    + `<div class="sx-card"><h3 style="margin:0 0 6px">الإيميل</h3><p style="margin:0"><a href="mailto:${mail}">${mail}</a></p></div>`;
  return page(base, { title: `تواصل معنا | ${brandT()}`, desc: 'قنوات التواصل مع ديزل: واتساب، إيميل، طلب عرض سعر، ومتابعة شحنة — ولمين تلجأ لو تعطّلت في التسجيل.', body });
}
function faqPage(base) {
  const faq = commonFaq(cfg()); const body = `<h1>أسئلة شائعة عن نقل البضائع مع ${esc(brand())}</h1>${faqHtml(faq).replace('<h2>أسئلة شائعة</h2>', '')}${cta()}`;
  return page(base, { title: `أسئلة شائعة عن نقل البضائع والأسعار والتتبع | ${brandT()}`, desc: 'إجابات عن طريقة حساب سعر النقل الثقيل، التتبع المباشر، المستندات المطلوبة لفتح حساب، والعمل كمورد بشاحناتك.', canon: '/faq', body, ld: [faqLd(faq)], crumbs: [['أسئلة شائعة', '/faq']] });
}
// ---- اصبح وكيل ديزل: مبنية على دراسة نموذج الوكيل (الأدوار، مصادر الدخل، إطار العمل، خطوات الانضمام) + فورم التسجيل ----
function agentPage(base) {
  const d = AG.defaults(); const b = brand(); const fee = n0(d.reg_fee), pct = String(d.trip_pct);
  const exDrivers = 10, exValue = 500000; const exReg = exDrivers * d.reg_fee, exTrips = exValue * d.trip_pct / 100;
  const roles = [['استقطاب سائقين وملاك سيارات', `تعرّف السائقين وأصحاب السيارات في منطقتك على ${b} وتسجّلهم على المنصة.`], ['التسجيل والتفعيل', 'تساعدهم يكمّلوا مستنداتهم ويتفعّلوا ويطلعوا أول نقلة.'], ['متابعة التشغيل يوم بيوم', 'تبقى نقطة الاتصال المباشرة معاهم: تحل المشاكل، ترفع معدل التنفيذ، وتقلل التسرّب.'], ['إدارة أسطول (اختياري)', 'تدير سيارات بعض الملاك على التطبيق مقابل عمولة خدمة تتفق عليها معاهم.']];
  const gains = [['اكسب من أول تسجيل', `${fee} جنيه لكل سائق أو مالك سيارات تسجّله، أول ما يتفعّل وينفّذ أول نقلة.`], ['دخل متكرر مع كل نقلة', `${pct}% من قيمة كل نقلة بتنفذها السيارات والسائقين اللي سجّلتهم، طول ما هم شغالين.`], ['ابدأ بتكلفة قليلة', 'مكتب صغير أو حتى من موبايلك. مش محتاج أسطول ولا رأس مال كبير.'], ['تابع كل جنيه', 'حساب وكيل فيه سائقينك ونقلاتهم وعمولتك والمدفوع لك أول بأول.']];
  const steps = ['سجّل بياناتك من الفورم تحت.', 'ارفع المستندات: بطاقة الرقم القومي، السجل التجاري، والبطاقة الضريبية.', 'نراجع الطلب ونتواصل معاك لعقد واضح يحدد العلاقة والمسؤولية وآلية الدفع وميعاد استحقاق العمولة.', 'نفعّل حساب الوكيل، وتاخد كود ورابط خاص بيك تسجّل بيه السائقين والملاك.', 'تابع شغلك وعمولتك من حسابك، والعمولة بتتصرف لك بانتظام.'];
  const faq = [['إمتى تستحق عمولة التسجيل؟', `لما السائق أو مالك السيارات اللي سجّلته يتفعّل على ${b} وينفّذ أول نقلة ويسلّمها. التسجيل لوحده من غير شغل مش بيتحسب، عشان الهدف سائقين شغالين فعلاً.`],
    ['عمولة النقلات بتتحسب إزاي؟', `${pct}% من قيمة كل نقلة اتسلّمت واعتمدتها الإدارة، لأي سائق أو سيارة سجّلتها. بتظهر لك في حسابك نقلة بنقلة.`],
    ['إزاي السائقين يتسجّلوا باسمي؟', 'بعد التفعيل بتاخد رابط خاص فيه كود الوكيل بتاعك. أي سائق أو مالك يسجّل من الرابط ده (أو يكتب الكود وهو بيسجّل) بيتحسب لك تلقائياً.'],
    ['لازم يكون عندي سجل تجاري وبطاقة ضريبية؟', 'أيوه، الوكيل بيشتغل معانا بشكل رسمي بعقد. لو لسه ما عندكش، سجّل طلبك وهنوضّح لك المطلوب. والضرايب على دخلك مسؤوليتك حسب وضعك القانوني.'],
    ['أقدر أدير سيارات ناس تانية؟', `أيوه. تقدر تدير سيارات بعض الملاك على التطبيق وتاخد منهم عمولة إدارة تتفق عليها معاهم، ودي غير عمولة ${b}.`],
    ['فيه وكلاء في كل المحافظات؟', 'بنبدأ بعدد محدود من الوكلاء في كل منطقة، والطلبات بتتراجع بعناية. سجّل بدري عشان تحجز منطقتك.']];
  const opt = (x) => `<option value="${esc(x)}">${esc(x)}</option>`;
  const body = `<h1>أصبح وكيل ${esc(b)}</h1>
<p class="sx-lead">اشتغل وكيل رسمي لـ${esc(b)} في منطقتك: استقطب سائقين وأصحاب سيارات للتسجيل على المنصة، تابع تشغيلهم، واكسب عمولة على كل تسجيل وعلى كل نقلة بينفذوها. الوكيل عندنا مش مجرد مسوّق، هو شريك نمو وتشغيل محلي.</p>
<p><a class="sx-btn" href="#join">سجّل كوكيل دلوقتي</a></p>
<h2>هتكسب إزاي؟</h2>
<div class="sx-tw"><table><caption>مصادر دخل وكيل ${esc(b)}</caption><thead><tr><th scope="col">مصدر الدخل</th><th scope="col">القيمة</th><th scope="col">بيتحسب إمتى</th></tr></thead><tbody>
<tr><td>عمولة تسجيل</td><td>${fee} جنيه</td><td>لكل سائق أو مالك يتفعّل وينفّذ أول نقلة</td></tr>
<tr><td>عمولة نقلات</td><td>${pct}% من قيمة النقلة</td><td>على كل نقلة اتسلّمت للسيارات والسائقين اللي سجّلتهم</td></tr>
<tr><td>إدارة سيارات الغير</td><td>نسبة تتفق عليها مع المالك</td><td>لو بتدير سيارات ملاك على التطبيق</td></tr></tbody></table></div>
<div class="ag-calc" id="calc" data-fee="${d.reg_fee}" data-pct="${d.trip_pct}">
<h3>احسب دخلك المتوقع</h3>
<div class="ag-calc-f"><label>عدد السائقين والملاك اللي هتسجّلهم ويشتغلوا<input type="number" inputmode="numeric" min="0" id="cx-n" value="${exDrivers}"></label>
<label>قيمة نقلاتهم في الشهر (جنيه)<input type="number" inputmode="numeric" min="0" step="10000" id="cx-v" value="${exValue}"></label></div>
<div class="ag-calc-r"><div><small>عمولة التسجيل (مرة واحدة)</small><b id="cx-reg">${n0(exReg)} جنيه</b></div><div><small>عمولة النقلات كل شهر</small><b id="cx-trips">${n0(exTrips)} جنيه</b></div></div>
<p class="sx-note">مثال للتوضيح بالنسب الحالية، مش وعد بدخل ثابت. دخلك الفعلي على حسب عدد السائقين الشغالين وقيمة نقلاتهم.</p></div>
<h2>دور الوكيل</h2><ul class="sx-cards">${roles.map(([t, x]) => `<li><h3>${esc(t)}</h3><p>${esc(x)}</p></li>`).join('')}</ul>
<h2>ليه تبقى وكيل ${esc(b)}؟</h2><ul class="sx-cards">${gains.map(([t, x]) => `<li><h3>${esc(t)}</h3><p>${esc(x)}</p></li>`).join('')}</ul>
<h2>شغل رسمي وواضح</h2><ul class="sx-facts"><li>عقد بينك وبين ${esc(b)} بيحدد طبيعة العلاقة، حدود المسؤولية، آلية الدفع، وإمتى العمولة تستحق.</li><li>حسابات واضحة: كل نقلة وعمولتها والمدفوع لك قدامك في حسابك.</li><li>تدريب ونماذج متابعة ومؤشرات أداء، عشان كل وكيل يشتغل بنفس الجودة.</li><li>بنبدأ بتجربة في منطقة أو اتنين، وبعدها التوسع على أساس الأرقام الفعلية.</li></ul>
<h2>خطوات الانضمام</h2><ol class="ag-steps">${steps.map(x => `<li>${esc(x)}</li>`).join('')}</ol>
<section class="ag-join" id="join"><h2>سجّل طلب الوكالة</h2><p class="sx-note">بعد التسجيل هنبعتلك كود تأكيد على الإيميل، وبعد ما تأكده هتدخل حسابك على طول وترفع المستندات. الإدارة هتراجعها وتفعّل حسابك كوكيل.</p>
<form id="ag-form" novalidate>
<label>الاسم الرباعي *<input name="name" autocomplete="name" required minlength="3" maxlength="120"></label>
<label>رقم الموبايل * <small>(هو اسم المستخدم)</small><input name="phone" type="tel" inputmode="tel" dir="ltr" placeholder="01XXXXXXXXX" autocomplete="tel" required></label>
<label>الإيميل * <small>(هيوصلك عليه كود تأكيد الحساب)</small><input name="email" type="email" dir="ltr" inputmode="email" autocomplete="email" required maxlength="120" placeholder="name@gmail.com"></label>
<label>المحافظة والمنطقة التي ستعمل فيها *<input name="address" required maxlength="200" placeholder="مثال: المنيا — مركز ملوي"></label>
<label>مجال الوكالة<select name="contact">${AG.TRACKS.map(opt).join('')}</select></label>
<label>عدد السائقين والملّاك الذين يمكنك تسجيلهم تقريباً<input name="trucks_count" type="number" inputmode="numeric" min="1"></label>
<label class="full">خبرتك في النقل (اختياري)<textarea name="note" rows="3" maxlength="500" placeholder="شغلك الحالي، علاقاتك بالسائقين والملاك، عندك مكتب؟"></textarea></label>
<label>كلمة المرور * <small>(16 حرفًا على الأقل)</small><input name="password" type="password" autocomplete="new-password" required minlength="8"></label>
<label>أعد كتابة كلمة المرور *<input name="password2" type="password" autocomplete="new-password" required></label>
<div class="hp" aria-hidden="true"><input name="website" tabindex="-1" autocomplete="off"></div>
<p class="ag-err full" id="ag-err" role="alert"></p>
<div class="full" id="ag-otp" hidden>
  <p class="sx-note" id="ag-otp-note">بعتنالك كود تأكيد على الإيميل. اكتبه هنا لتفعيل الحساب.</p>
  <label>كود التأكيد (6 أرقام)<input id="ag-otp-code" type="text" inputmode="numeric" dir="ltr" maxlength="6" autocomplete="one-time-code" placeholder="123456"></label>
  <div class="ag-go"><button class="sx-btn" type="button" id="ag-otp-go">أكّد الحساب</button><button class="sx-btn ghost" type="button" id="ag-otp-again">ابعته تاني</button></div>
  <p class="ag-err" id="ag-otp-msg" role="alert"></p>
</div>
<div class="full ag-go"><button class="sx-btn" type="submit">سجّل كوكيل</button></div>
</form></section>
${faqHtml(faq)}`;
  return page(base, { title: `أصبح وكيل ${b} — اكسب من تسجيل السائقين ومن كل نقلة | ${brandT()}`, desc: `اشتغل وكيل رسمي لـ${b} في منطقتك: ${fee} جنيه لكل سائق أو مالك يتسجّل ويشتغل، و${pct}% من قيمة نقلاتهم. سجّل طلبك أونلاين.`, canon: '/become-agent', body, ld: [faqLd(faq)], crumbs: [['اصبح وكيل ' + b, '/become-agent']], scripts: ['/agent-join.js'] });
}
function notFound(base) { return page(base, { title: `الصفحة مش موجودة — ${brandT()}`, desc: 'الصفحة المطلوبة مش موجودة.', canon: '/404', body: `<h1>الصفحة دي مش موجودة</h1><p><a href="/">ارجع للرئيسية</a> أو شوف <a href="/routes">خطوط النقل</a> و<a href="/prices">الأسعار</a>.</p>` }); }


// ---- صفحات حسب نوع الحمولة + صفحتين رئيسيتين (النقل الثقيل والنقل البري) + الحمولات الثقيلة ----
const T = Object.fromEntries(TRUCKS.map(t => [t.s, t]));
const tl = (k) => T[k] ? `<a href="/trucks/${k}">${esc(T[k].n)}</a>` : '';
const CARGO = [
  { s: 'steel', n: 'نقل الحديد وحديد التسليح', short: 'الحديد', trucks: ['flatbed-trailer', 'box-trailer'], from: ['العاشر من رمضان', 'الإسكندرية', 'العين السخنة'],
    d: 'حديد التسليح والكمرات والألواح والمواسير حمولات تقيلة وطويلة، فبتتنقل على تريلا فرش (سطحة) أو جوانب، وبتتربط كويس بالجنازير والأحزمة.',
    tips: ['أسياخ حديد التسليح عادةً طولها 12 متر، فلازم طول أرضية التريلا يكفيها من غير ما تطلع برّه.', 'الحمولة بتتوزع على طول الأرضية، وبتتربط بأحزمة وجنازير في أكتر من نقطة.', 'الوزن بيتأكد بكارتة الميزان وقت التحميل، وده الوزن اللي بيتحاسب عليه.', 'الحديد المكشوف ممكن يتغطى بمشمع لو الرحلة طويلة أو الجو ممطر.'],
    faq: [['أنهي تريلا مناسبة لنقل الحديد؟', 'تريلا فرش (سطحة) هي الأشهر لأن التحميل والتنزيل بيبقى بالونش من فوق أو من الجنب، وتريلا الجوانب مناسبة كمان للحديد المقصوص والكميات الأصغر.'], ['السعر بيتحسب إزاي لنقل الحديد؟', 'بنفس شرائح المسافة على وزن الحمولة: سعر الطن من الشرائح × الوزن (الأساسي 30 طن، والزيادة فوقه ليها نسبة لكل طن).']] },
  { s: 'cement', n: 'نقل الأسمنت', short: 'الأسمنت', trucks: ['curtain-trailer', 'box-trailer', 'tanker-trailer'], from: ['العين السخنة', 'القاهرة', 'العاشر من رمضان'],
    d: 'الأسمنت بيتنقل بطريقتين: معبأ في أجولة على تريلا ستارة أو جوانب، أو سائب في صهريج بودرة (بولكر) بيتفرّغ بضغط الهوا في صوامع المواقع والمصانع.',
    tips: ['الأجولة لازم تفضل ناشفة: الستارة أو المشمع بيحموها من المطر والرطوبة.', 'الأسمنت السائب محتاج صهريج بودرة مخصوص، ومكان التسليم لازم يكون فيه صومعة أو خزان يستقبله.', 'عدد الأجولة والوزن بيتكتبوا على بوليصة النقل وقت التحميل، وأي عجز أو قطع بيتسجل وقت الاستلام.'],
    faq: [['أنقل الأسمنت معبأ ولا سائب؟', 'المعبأ أسهل في الاستلام والتوزيع ومناسب لأي موقع، والسائب أوفر للكميات الكبيرة بشرط إن مكان التسليم فيه صومعة تستقبله.'], ['إيه اللي بيحصل لو فيه أجولة مقطوعة وقت الاستلام؟', 'بتتكتب على بوليصة النقل قبل التوقيع، وبيتعمل بلاغ عجز بيتراجع ويتحسم حسب إجراء العجز.']] },
  { s: 'heavy-equipment', n: 'نقل المعدات الثقيلة', short: 'المعدات الثقيلة', trucks: ['lowbed-trailer', 'crane', 'flatbed-trailer'], from: ['القاهرة', 'الإسكندرية', 'العين السخنة'],
    d: 'اللوادر والحفارات والمحولات وماكينات المصانع بتتنقل على تريلا لوبد أرضيتها واطية، عشان الارتفاع الكلي للحمولة يفضل في المسموح، ومعاها ونش لو المعدة مش بتطلع بنفسها.',
    tips: ['قبل الطلب ابعت وزن المعدة ومقاساتها (طول وعرض وارتفاع) عشان نختار اللوبد المناسب.', 'الحمولات العريضة أو العالية جداً بتحتاج تخطيط للطريق ومواعيد، وده بيتراجع معاك قبل التحميل.', 'المعدة بتتثبت بالجنازير في نقاط التثبيت بتاعتها، وأي أجزاء متحركة بتتقفل.'],
    faq: [['إمتى أحتاج لوبد بدل تريلا فرش؟', 'لما ارتفاع المعدة كبير لدرجة إنها لو اتحطت على أرضية عادية الارتفاع الكلي هيعدّي المسموح، أو لما المعدة نفسها تقيلة جداً.'], ['محتاج ونش للتحميل؟', 'لو المعدة مش بتطلع على اللوبد بنفسها (زي الماكينات والمحولات)، أيوه. اكتب ده في الطلب وهنرتبه.']] },
  { s: 'agricultural', n: 'نقل الحاصلات والمنتجات الزراعية', short: 'المنتجات الزراعية', trucks: ['tipper-trailer', 'box-trailer', 'reefer-trailer'], from: ['شرق العوينات', 'توشكى', 'القاهرة'],
    d: 'القمح والذرة والحبوب بتتنقل سائبة على تريلا قلاب أو جوانب، والخضار والفاكهة اللي محتاجة تبريد بتتنقل على تريلا مبردة. وفيه مواسم شغل تقيل زي موسم حصاد القمح.',
    tips: ['الحبوب السائبة بتتغطى بمشمع عشان ما تقعش في الطريق وما تتأثرش بالجو.', 'المنتجات اللي بتبوظ محتاجة تريلا مبردة بدرجة حرارة مضبوطة طول الرحلة.', 'في المواسم الطلب على الشاحنات بيزيد، فالحجز بدري بيضمن الشاحنة في معادها.'],
    faq: [['بتنقلوا قمح من شرق العوينات وتوشكى؟', 'نعم، النقل من مناطق الاستصلاح في الجنوب إلى محافظات الصعيد والدلتا من الخطوط التي نعمل عليها.'], ['أنهي شاحنة للخضار والفاكهة؟', 'تريلا مبردة للمنتجات اللي محتاجة حرارة مضبوطة، وتريلا ستارة أو جوانب للمنتجات اللي بتستحمل.']] },
  { s: 'fertilizers', n: 'نقل الأسمدة', short: 'الأسمدة', trucks: ['curtain-trailer', 'box-trailer', 'tipper-trailer'], from: ['دمياط', 'الإسكندرية', 'العين السخنة'],
    d: 'الأسمدة المعبأة في شكاير بتتنقل على تريلا ستارة أو جوانب، والسائبة على قلاب أو جوانب متغطية. الأهم إنها تفضل بعيد عن الرطوبة والمطر.',
    tips: ['الشكاير بتتغطى كويس، لأن الرطوبة بتأثر على السماد.', 'الأسمدة السائبة محتاجة صندوق نضيف ومشمع محكم.', 'الوزن والعدد بيتكتبوا على البوليصة وقت التحميل.'],
    faq: [['الأسمدة بتتنقل في أنهي شاحنة؟', 'الشكاير على ستارة أو جوانب، والسائب على قلاب أو جوانب متغطية.']] },
  { s: 'raw-materials', n: 'نقل المواد الخام ومواد البناء', short: 'المواد الخام', trucks: ['tipper-trailer', 'box-trailer'], from: ['العين السخنة', 'السويس', 'القاهرة'],
    d: 'الرمل والزلط والسن والدولوميت والجبس والكلنكر والفحم حمولات سائبة، وأنسب شاحنة ليها التريلا القلاب لأنها بتفرّغ في دقايق من غير عمالة.',
    tips: ['الحمولة السائبة بتتغطى بمشمع عشان ما تطيرش في الطريق.', 'الوزن بيتأكد بالميزان عند التحميل.', 'مكان التفريغ لازم يكون مناسب لرفع صندوق القلاب.'],
    faq: [['ليه القلاب للمواد الخام؟', 'لأنه بيفرّغ الحمولة السائبة كلها بنفسه في دقايق، فبيوفر وقت وعمالة في الموقع.']] },
  { s: 'containers', n: 'نقل الحاويات من وإلى الموانئ', short: 'الحاويات', trucks: ['container-trailer'], from: ['الإسكندرية', 'دمياط', 'بورسعيد', 'العين السخنة'],
    d: 'نقل حاويات 20 و40 قدم من موانئ الإسكندرية ودمياط وبورسعيد والعين السخنة للمخازن والمصانع وبالعكس، على تريلا حاويات (شاسيه) بأقفال تثبيت.',
    tips: ['جهّز بيانات الحاوية ومواعيد خروجها من الميناء قبل الطلب.', 'وزن الحاوية الإجمالي بيحدد نوع الشاسيه المناسب.', 'إثبات التسليم بيترفع من تطبيق السائق أول ما الحاوية توصل.'],
    faq: [['بتنقلوا حاويات 40 قدم؟', 'أيوه، على تريلا حاويات مجهزة للمقاسين 20 و40 قدم.']] }];
const CARGO_BY = Object.fromEntries(CARGO.map(c => [c.s, c]));
function cargoPage(base, g) {
  const c = cfg(); const on = pricesOn(c); const dests = ['القاهرة', 'الإسكندرية', 'أسيوط', 'المنيا', 'سوهاج', 'أسوان', 'المنصورة', 'العاشر من رمضان'];
  const rows = []; for (const a of g.from.filter(x => HUBS.includes(x))) for (const z of dests) if (a !== z && rows.length < 8) { const d = pd(c, a, z); const x = on ? q(c, a, z, c.base_tons) : null; if (d) rows.push(`<tr><td><a href="${routeUrl(a, z)}">${esc(a)} ← ${esc(z)}</a></td><td>${n0(d.km)} كم</td>${on ? `<td>${priceStr(x)}</td>` : ''}</tr>`); }
  const body = `<h1>${esc(g.n)} في مصر</h1><p class="sx-lead">${esc(g.d)} ${esc(brandT())} بتوفر الشاحنة المناسبة من شبكة موردين متراجعين، مع تتبع مباشر لحد التسليم وإثباته.</p>
<h2>الشاحنات المناسبة لنقل ${esc(g.short)}</h2><ul class="sx-cards">${g.trucks.filter(k => T[k]).map(k => `<li><h3>${tl(k)}</h3><p>${esc(T[k].d)}</p></li>`).join('')}</ul>
<h2>نصايح قبل التحميل</h2><ul>${g.tips.map(x => `<li>${esc(x)}</li>`).join('')}</ul>
${rows.length ? `<h2>خطوط مطلوبة</h2><div class="sx-tw"><table><thead><tr><th scope="col">الخط</th><th scope="col">المسافة التقريبية</th>${on ? `<th scope="col">تريلا ${c.base_tons} طن</th>` : ''}</tr></thead><tbody>${rows.join('')}</tbody></table></div>${on ? `<p class="sx-note">أسعار استرشادية. لو الحمولة أكتر من ${c.base_tons} طن شوف <a href="/heavy-loads">أسعار الحمولات الثقيلة</a>.</p>` : ''}` : ''}
${cta(`اطلب شاحنة ل${g.short}`)}${faqHtml(g.faq)}
<section class="sx-rel"><h2>حمولات تانية</h2><ul>${CARGO.filter(x => x !== g).map(x => `<li><a href="/cargo/${x.s}">${esc(x.n)}</a></li>`).join('')}</ul></section>`;
  const svc = { '@context': 'https://schema.org', '@type': 'Service', name: g.n, serviceType: g.n, provider: { '@id': base + '/#org' }, areaServed: { '@type': 'Country', name: 'مصر' }, url: base + '/cargo/' + g.s };
  return page(base, { title: `${g.n} بالنقل الثقيل في مصر | ${brandT()}`, desc: `${g.d}`.slice(0, 158), canon: '/cargo/' + g.s, body, ld: [svc, faqLd(g.faq)], crumbs: [['أنواع الحمولات', '/cargo'], [g.n, '/cargo/' + g.s]] });
}
function cargoIndex(base) {
  const body = `<h1>نقل البضائع حسب نوع الحمولة</h1><p class="sx-lead">كل حمولة ليها شاحنة مناسبة وطريقة تحميل. اختار نوع حمولتك وشوف الشاحنات المناسبة والخطوط المطلوبة.</p><ul class="sx-cards">${CARGO.map(g => `<li><h3><a href="/cargo/${g.s}">${esc(g.n)}</a></h3><p>${esc(g.d)}</p></li>`).join('')}</ul>${cta()}`;
  return page(base, { title: `نقل البضائع حسب نوع الحمولة: حديد، أسمنت، معدات، حاصلات | ${brandT()}`, desc: 'نقل الحديد والأسمنت والمعدات الثقيلة والمنتجات الزراعية والأسمدة والمواد الخام والحاويات بالنقل الثقيل في مصر.', canon: '/cargo', body, crumbs: [['أنواع الحمولات', '/cargo']] });
}
function heavyPage(base) {
  const c = cfg(); const on = pricesOn(c);
  const faq = [['يعني إيه نقل ثقيل؟', `نقل الحمولات الكبيرة على التريلات والشاحنات الكبيرة، عادةً من 10 طن وأكتر لحد الحمولات الخاصة فوق 60 طن، زي الحديد والأسمنت والمعدات والمواد الخام.`],
    ['إزاي أختار الشاحنة المناسبة؟', 'حسب نوع الحمولة ووزنها: الحديد على فرش، الأسمنت المعبأ على ستارة أو جوانب، المواد السائبة على قلاب، والمعدات العالية على لوبد.']].concat(commonFaq(c).slice(0, on ? 2 : 0));
  const body = `<h1>النقل الثقيل في مصر</h1><p class="sx-lead">${esc(brandT())} وسيط شحن بري للنقل الثقيل: بيوصّل أصحاب البضائع بشاحنات وتريلات بعد مراجعة مستنداتها، على خطوط محافظات مصر، ${pricesOn() ? 'بسعر استرشادي معلن و' : ''}تتبع مباشر لحد التسليم.</p>
<h2>فئات الحمولة</h2><div class="sx-tw"><table><thead><tr><th scope="col">الفئة</th><th scope="col">الحمولة</th></tr></thead><tbody>${LOAD_CLASSES.map(([x, y]) => `<tr><td>${x}</td><td>${y}</td></tr>`).join('')}</tbody></table></div>
<h2>بننقل إيه</h2><ul class="sx-grid">${CARGO.map(g => `<li><a href="/cargo/${g.s}">${esc(g.n)}</a></li>`).join('')}</ul>
<h2>شاحنات النقل الثقيل</h2><p>${TRUCKS.slice(0, 9).map(t => `<a href="/trucks/${t.s}">${esc(t.n)}</a>`).join(' • ')}</p>
<h2>إزاي بنشتغل</h2><ol><li>اطلب: من فين لفين، ونوع الحمولة ووزنها.</li><li>نأكّد: بنراجع الطلب ونبعتلك السعر والشاحنة المقترحة.</li><li>نحمّل: شاحنة وسائق متراجعين، وإنت بتوافق عليهم.</li><li>تتابع: الشاحنة على الخريطة لحد التسليم ورفع إثبات التسليم.</li></ol>
${on ? `<h2>السعر</h2><p>بالشرائح المعلنة: ${esc(tiersText(c))}. <a href="/prices">طريقة الحساب</a> • <a href="/heavy-loads">الحمولات فوق ${c.base_tons} طن</a></p>` : ''}
${cta()}${faqHtml(faq)}`;
  return page(base, { title: `النقل الثقيل في مصر — تريلات وشاحنات لكل الحمولات | ${brandT()}`, desc: `${brandT()} للنقل الثقيل في مصر: تريلات فرش وستارة وقلاب ولوبد وحاويات لنقل الحديد والأسمنت والمعدات والمواد الخام بين كل المحافظات، بسعر معلن وتتبع مباشر.`.slice(0, 160), canon: '/heavy-transport-egypt', body, ld: [faqLd(faq)], crumbs: [['النقل الثقيل في مصر', '/heavy-transport-egypt']] });
}
function roadPage(base) {
  const c = cfg(); const on = pricesOn(c); const pairs = [['القاهرة', 'الإسكندرية'], ['العاشر من رمضان', 'القاهرة'], ['العين السخنة', 'القاهرة'], ['الإسكندرية', 'القاهرة'], ['القاهرة', 'أسوان'], ['العاشر من رمضان', 'الإسكندرية'], ['دمياط', 'القاهرة'], ['بورسعيد', 'العاشر من رمضان']];
  const faq = [['بتنقلوا بين أي محافظات؟', 'بين كل محافظات مصر: من الموانئ والمناطق الصناعية للقاهرة والدلتا والصعيد والبحر الأحمر وسيناء والوادي الجديد.'], ['أتابع شحنتي إزاي؟', 'الشاحنة بتظهر على الخريطة من موبايل السائق، والموقع بيتحدّث كل 20 ثانية لحد التسليم.']];
  const body = `<h1>النقل البري للبضائع في مصر</h1><p class="sx-lead">نقل بضائع بالتريلا والشاحنات بين كل محافظات مصر مع ${esc(brandT())}: ${pricesOn() ? 'سعر استرشادي من الحاسبة في ثواني، ' : ''}شاحنة وسائق متراجعين، وتتبع مباشر لحد التسليم.</p>
<h2>خطوط مطلوبة</h2><div class="sx-tw"><table><thead><tr><th scope="col">الخط</th><th scope="col">المسافة التقريبية</th>${on ? `<th scope="col">تريلا ${c.base_tons} طن</th>` : ''}</tr></thead><tbody>${pairs.map(([a, z]) => { const d = pd(c, a, z); const x = on ? q(c, a, z, c.base_tons) : null; return d ? `<tr><td><a href="${routeUrl(a, z)}">${esc(a)} ← ${esc(z)}</a></td><td>${n0(d.km)} كم</td>${on ? `<td>${priceStr(x)}</td>` : ''}</tr>` : ''; }).join('')}</tbody></table></div>
<p><a href="/routes">كل خطوط النقل</a> • <a href="/cities">المحافظات والمدن</a></p>
<h2>حسب نوع الحمولة</h2><ul class="sx-grid">${CARGO.map(g => `<li><a href="/cargo/${g.s}">${esc(g.n)}</a></li>`).join('')}</ul>
${cta()}${faqHtml(faq)}`;
  return page(base, { title: `النقل البري للبضائع بين محافظات مصر — خطوط وأسعار | ${brandT()}`, desc: `نقل بري للبضائع بين كل محافظات مصر مع ${brandT()}: ${pricesOn() ? 'سعر استرشادي من الحاسبة، ' : ''}شاحنات متراجعة، وتتبع مباشر لحد التسليم.`, canon: '/road-freight-egypt', body, ld: [faqLd(faq)], crumbs: [['النقل البري للبضائع', '/road-freight-egypt']] });
}
function heavyLoadsPage(base) {
  const c = cfg(); const on = pricesOn(c); const tons = [c.base_tons, 40, 50, 60, 80, 100].filter((t, i, a) => t >= c.base_tons && a.indexOf(t) === i); const pairs = [['القاهرة', 'الإسكندرية'], ['العين السخنة', 'أسيوط']];
  const faq = [[`سعر نقل 50 طن بيتحسب إزاي؟`, `سعر الوزن الأساسي (${c.base_tons} طن) من شرائح المسافة، وكل طن فوقه بيزود السعر بنسبة ثابتة. فالطن الزيادة أرخص من متوسط سعر الطن في الوزن الأساسي.`], ['أقل من 30 طن بيتحاسب إزاي؟', `بيتحاسب كرحلة كاملة (${c.base_tons} طن).`]];
  const body = `<h1>نقل الحمولات الثقيلة: 40 و50 و60 طن وأكتر</h1><p class="sx-lead">التريلات بتشيل حمولات كبيرة، والسعر بيتحسب على الوزن الأساسي ${c.base_tons} طن مع زيادة محسوبة لكل طن فوقه. الجداول دي محسوبة بنفس حاسبة الموقع.</p>
${on ? pairs.map(([a, z]) => { const rs = tons.map(t => [t, q(c, a, z, t)]).filter(x => x[1]); return rs.length ? `<h2><a href="${routeUrl(a, z)}">${esc(a)} ← ${esc(z)}</a></h2><div class="sx-tw"><table><thead><tr><th scope="col">الوزن</th><th scope="col">السعر الاسترشادي</th><th scope="col">للطن</th></tr></thead><tbody>${rs.map(([t, x]) => `<tr><td>${t} طن</td><td>${priceStr(x)}</td><td>${n0(x.per_ton)} جنيه</td></tr>`).join('')}</tbody></table></div>` : ''; }).join('') + `<p class="sx-note">${esc(c.note || '')}</p>` : '<p>السعر بيتحدد لكل شحنة حسب المسافة والوزن ونوع الشاحنة.</p>'}
<h2>شاحنات الحمولات الثقيلة</h2><p>${['flatbed-trailer', 'tipper-trailer', 'lowbed-trailer', 'container-trailer', 'curtain-trailer'].map(tl).join(' • ')}</p>
${cta('عندك حمولة تقيلة؟')}${faqHtml(faq)}`;
  return page(base, { title: `نقل حمولات 40 و50 و60 طن — الأسعار | ${brandT()}`, desc: `أسعار استرشادية لنقل الحمولات الثقيلة 40 و50 و60 طن وأكتر في مصر، محسوبة من شرائح المسافة والوزن.`, canon: '/heavy-loads', body, ld: [faqLd(faq)], crumbs: [['النقل الثقيل في مصر', '/heavy-transport-egypt'], ['الحمولات الثقيلة', '/heavy-loads']] });
}
// ---- robots.txt و sitemap.xml و llms.txt ----
// ---- النقل البري الدولي: صفحة لكل دولة (السعودية، ليبيا، السودان) ----
// السعر الدولي من شيت الإدارة (أسعار النقل الدولي في النظام)، والحجز من فورم الصفحة.
const INTL = [
  { s: 'saudi-arabia', n: 'السعودية', to: 'للسعودية', cities: ['جدة', 'الرياض', 'الدمام', 'تبوك', 'المدينة المنورة', 'ينبع'],
    way: 'مفيش حدود برية مباشرة بين مصر والسعودية، فالتريلا بتعدّي البحر الأحمر بالعبّارة (رورو) من الموانئ المصرية على البحر الأحمر زي سفاجا ونويبع، وبعد الوصول بتكمل الرحلة بري جوه المملكة لحد مكان التسليم.',
    gates: ['ميناء سفاجا', 'ميناء نويبع'], trucks: ['curtain-trailer', 'box-trailer', 'flatbed-trailer', 'refrigerated-trailer'],
    cargo: 'مواد بناء، سلع غذائية، منتجات زراعية، بضائع على بالتات، ومعدات.',
    faq: [['هل في طريق بري مباشر من مصر للسعودية؟', 'لأ. التريلا بتعدّي بالعبّارة من موانئ البحر الأحمر المصرية، وبعدها بتكمل بري جوه السعودية.'], ['الرحلة بتاخد قد إيه؟', 'حسب ميعاد العبّارة والتخليص الجمركي والمسافة لحد مدينة التسليم. بنقولك المدة المتوقعة مع عرض السعر.']] },
  { s: 'libya', n: 'ليبيا', to: 'لليبيا', cities: ['طبرق', 'البيضاء', 'بنغازي', 'مصراتة', 'طرابلس'],
    way: 'الطريق بري بالكامل: من القاهرة أو الإسكندرية على الطريق الساحلي لمرسى مطروح، وبعدها منفذ السلوم البري على الحدود، ومنه لطبرق وبنغازي وباقي المدن الليبية.',
    gates: ['منفذ السلوم البري'], trucks: ['curtain-trailer', 'box-trailer', 'flatbed-trailer', 'lowbed-trailer'],
    cargo: 'مواد بناء وحديد وأسمنت، سلع غذائية، أجهزة ومعدات، ومنتجات صناعية.',
    faq: [['التريلا بتعدّي من أنهي منفذ لليبيا؟', 'من منفذ السلوم البري بعد مرسى مطروح.'], ['بتوصلوا لأنهي مدن في ليبيا؟', 'طبرق والبيضاء وبنغازي ومصراتة وطرابلس، وغيرها حسب الطلب وحالة الطريق وقت الرحلة.']] },
  { s: 'sudan', n: 'السودان', to: 'للسودان', cities: ['وادي حلفا', 'دنقلا', 'عطبرة', 'الخرطوم', 'بورتسودان'],
    way: 'الطريق بري جنوب أسوان لحد الحدود، والعبور من منفذ أرقين (غرب النيل) أو منفذ قسطل (شرق بحيرة ناصر)، وبعدها وادي حلفا ودنقلا ولحد باقي المدن السودانية.',
    gates: ['منفذ أرقين', 'منفذ قسطل'], trucks: ['curtain-trailer', 'box-trailer', 'flatbed-trailer', 'tanker-trailer'],
    cargo: 'سلع غذائية، مواد بناء، أجهزة ومعدات، وبضائع عامة.',
    faq: [['التريلا بتعدّي من أنهي منفذ للسودان؟', 'من منفذ أرقين أو منفذ قسطل جنوب أسوان، حسب مدينة التسليم وحالة المنفذ وقت الرحلة.'], ['ممكن أشحن لأي مدينة في السودان؟', 'بنأكد معاك الخط والمدينة وقت الطلب، لأن حالة الطرق والمنافذ بتتغير.']] }];
const INTL_BY = Object.fromEntries(INTL.map(c => [c.s, c]));
const INTL_DOCS = ['فاتورة تجارية (Commercial Invoice)', 'شهادة منشأ', 'قائمة تعبئة (Packing List)', 'شهادة أو بيان تصدير جمركي', 'أي شهادات تانية مطلوبة حسب نوع البضاعة (زي شهادات الحجر الزراعي أو الجودة)'];
const intlCta = (c) => `<div class="sx-cta"><div><b>عايز تحجز نقلة ${esc(c.to)}؟</b><span>اختار مدينة التحميل والتسليم ونوع التريلا من الحاسبة، هتشوف السعر وتحجز على طول.</span></div><div class="sx-cta-b"><a class="sx-btn" href="#book">احسب السعر واحجز</a><a class="sx-btn line" href="/international">كل الدول</a></div></div>`;
const intlBook = (c) => `<section class="sx-book" id="book"><h2>احسب السعر واحجز</h2><div id="intl-book" data-country="${c ? esc(c.n) : ''}"><p class="sx-note">بنحمّل الأسعار…</p></div><noscript><p>شغّل الجافاسكريبت عشان تشوف الأسعار وتحجز.</p></noscript></section>`;
function intlPage(base, c) {
  const tk = c.trucks.map(s => TRUCKS.find(t => t.s === s)).filter(Boolean);
  const faq = c.faq.concat([['محتاج مستندات إيه للتصدير؟', `أهمها: ${INTL_DOCS.slice(0, 4).join('، ')}. والمستندات النهائية بنأكدها معاك حسب نوع البضاعة.`], ['كيف يُحسب السعر؟', 'السعر حسب مدينة التحميل ومدينة التسليم ونوع التريلا، وبيظهرلك من الحاسبة اللي في الصفحة وتقدر تحجز على طول.']]);
  const body = `<h1>النقل البري للبضائع من مصر ${esc(c.to)}</h1><p class="sx-lead">${esc(brandT())} بتنقل بضايعك من أي محافظة في مصر ${esc(c.to)}: بنرتب الشاحنة والسائق، وبنتابع الشحنة لحد ما توصل.</p>
${intlBook(c)}
<h2>الطريق والمنفذ</h2><p>${esc(c.way)}</p><ul class="sx-facts">${c.gates.map(g => `<li>${esc(g)}</li>`).join('')}</ul>
<h2>مدن بنوصلها في ${esc(c.n)}</h2><ul class="sx-grid">${c.cities.map(x => `<li>${esc(x)}</li>`).join('')}</ul>
<h2>بننقل إيه</h2><p>${esc(c.cargo)} <a href="/cargo">كل أنواع الحمولات</a></p>
${tk.length ? `<h2>التريلات المناسبة</h2><ul class="sx-grid">${tk.map(t => `<li><a href="/trucks/${t.s}">${esc(t.n)}</a><small>${esc(t.use || '')}</small></li>`).join('')}</ul>` : ''}
<h2>المستندات المطلوبة</h2><ul class="sx-facts">${INTL_DOCS.map(x => `<li>${esc(x)}</li>`).join('')}</ul><p class="sx-note">الخطوط والمنافذ وإجراءاتها بتتغير من وقت للتاني، فبنأكد كل التفاصيل معاك وقت الطلب.</p>
<h2>إزاي بنشتغل</h2><ol><li>ابعتلنا: مدينة التحميل في مصر، ومدينة التسليم، ونوع البضاعة ووزنها.</li><li>نبعتلك عرض السعر والمدة المتوقعة والمستندات المطلوبة.</li><li>نحمّل: شاحنة وسائق متراجعين، وإنت بتوافق عليهم.</li><li>تتابع الشحنة لحد التسليم في ${esc(c.n)}.</li></ol>
${intlCta(c)}${faqHtml(faq)}
<section class="sx-rel"><h2>دول تانية</h2><ul>${INTL.filter(x => x !== c).map(x => `<li><a href="/international/${x.s}">النقل البري من مصر ${esc(x.to)}</a></li>`).join('')}</ul></section>`;
  const svc = { '@context': 'https://schema.org', '@type': 'Service', serviceType: `نقل بري للبضائع من مصر ${c.to}`, provider: { '@id': base + '/#org' }, areaServed: [{ '@type': 'Country', name: 'مصر' }, { '@type': 'Country', name: c.n }], url: base + '/international/' + c.s };
  return page(base, { title: `النقل البري للبضائع من مصر ${c.to} | ${brandT()}`, desc: `شحن ونقل بري للبضائع من مصر ${c.to} مع ${brandT()}: ${c.gates.join(' و')}، مدن التسليم، المستندات المطلوبة، وشوف السعر واحجز أونلاين.`, canon: '/international/' + c.s, body, ld: [svc, faqLd(faq)], scripts: ['/intl-book.js'], crumbs: [['النقل الدولي', '/international'], [c.n, '/international/' + c.s]] });
}
function intlIndex(base) {
  const body = `<h1>النقل البري الدولي من مصر</h1><p class="sx-lead">من أي محافظة في مصر لدول الجوار: السعودية (بالعبّارة)، وليبيا والسودان (بري من المنافذ). اختار الدولة وشوف الطريق والمنافذ والمستندات.</p>
${intlBook(null)}
<ul class="sx-cards">${INTL.map(c => `<li><h3><a href="/international/${c.s}">النقل من مصر ${esc(c.to)}</a></h3><p>${esc(c.gates.join(' • '))}</p><p>${esc(c.cities.slice(0, 4).join('، '))}</p></li>`).join('')}</ul>
${cta('عندك شحنة داخل مصر؟')}`;
  return page(base, { title: `النقل البري الدولي من مصر للسعودية وليبيا والسودان | ${brandT()}`, desc: `نقل بري للبضائع من مصر للسعودية وليبيا والسودان مع ${brandT()}: المنافذ والطرق والمستندات وشوف السعر واحجز أونلاين.`, canon: '/international', body, scripts: ['/intl-book.js'], crumbs: [['النقل الدولي', '/international']] });
}
function robots(base) { return `User-agent: *\nAllow: /\nDisallow: /api/\nDisallow: /staff/\nDisallow: /client/\nDisallow: /supplier/\nDisallow: /driver/\nDisallow: /agent/\nDisallow: /t/\nDisallow: /app-manifest/\n\nSitemap: ${base}/sitemap.xml\n`; }
function urls() { return ['/', '/track', '/calculator', '/apps', '/download', '/terms', '/privacy', '/account-deletion', '/account-deletion-en', '/heavy-transport-egypt', '/road-freight-egypt', '/heavy-loads', '/cargo', '/prices', '/routes', '/cities', '/trucks', '/faq', '/become-agent', '/international'].concat(INTL.map(c => '/international/' + c.s), CARGO.map(g => '/cargo/' + g.s)).concat(routePairs().map(([a, z]) => routeUrl(a, z)), places().map(a => `/cities/${SLUG[a]}`), TRUCKS.map(t => `/trucks/${t.s}`)); }
function sitemap(base) { const day = require('./dzday').today(); return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls().map(u => `<url><loc>${esc(base + u)}</loc><lastmod>${day}</lastmod></url>`).join('\n')}\n</urlset>\n`; }
function llms(base) {
  const c = cfg(); const on = pricesOn(c);
  return `# ${brand()} (${legal()})\n\n> وسيط شحن بري للبضائع في مصر: بيوصّل صاحب البضاعة بمقدّم خدمة النقل. السعر بعد مراجعة تفاصيل الشحنة، وتتبع مباشر للشاحنة من موبايل السائق لحد التسليم. Diziel is an Egyptian road freight broker that connects shippers with transport providers, with quotes confirmed per shipment and live truck tracking.\n\n` + (hours() ? `- مواعيد العمل: ${hours()}${open247() ? ' (Open 24 hours, 7 days a week)' : ''}\n\n` : '') +
    (on ? `## طريقة التسعير\n- ${tiersText(c)}.\n- الوزن الأساسي ${c.base_tons} طن، والأقل منه بيتحاسب كرحلة كاملة. أقل مسافة محاسبة ${n0(c.min_km)} كم.\n- الأسعار استرشادية وغير ملزمة.\n\n` : '') +
    `## صفحات مهمة\n- [النقل البري الدولي من مصر](${base}/international)\n- [النقل الثقيل في مصر](${base}/heavy-transport-egypt)\n- [النقل البري للبضائع](${base}/road-freight-egypt)\n- [أنواع الحمولات](${base}/cargo)\n- [الحمولات الثقيلة 40-60 طن](${base}/heavy-loads)\n- [أسعار النقل وطريقة الحساب](${base}/prices)\n- [خطوط النقل بين المحافظات](${base}/routes)\n- [المحافظات والمدن](${base}/cities)\n- [أنواع الشاحنات](${base}/trucks)\n- [أسئلة شائعة](${base}/faq)\n- [حاسبة السعر](${base}/#calc)\n`;
}

// ---- الراوتر: يرجّع true لو الصفحة اتخدمت ----
// UI-179 (قرار محمد ٢٥ ديسمبر): تحت 900px كان الـCSS بيخفي .sx-nav و.sx-btn من غير أي بديل،
//   فالموبايل مالوش قائمة ولا زرار دخول/تسجيل. القائمة دي بتظهر على الموبايل بس وبتفتح كل اللينكات والأزرار.
function menuHtml() {
  const links = [['/heavy-transport-egypt', 'النقل الثقيل'], ['/cargo', 'الحمولات'], ['/prices', 'أسعار النقل'], ['/routes', 'خطوط النقل'], ['/trucks', 'أنواع الشاحنات'], ['/faq', 'أسئلة شائعة'], ['/track', 'تتبع شحنة'], ['/calculator', 'احسب السعر'], ['/contact', 'تواصل معنا'], ['/?login=1', 'تسجيل الدخول'], ['/quote.html', 'اطلب رحلة'], ['/staff/', 'دخول لوحة التشغيل']];
  return '<details class="sx-menu"><summary aria-label="القائمة" aria-haspopup="true">☰</summary><nav class="sx-menu-p" aria-label="قائمة الموقع">' + links.map(([h, t]) => '<a href="' + h + '">' + t + '</a>').join('') + '</nav></details>';
}
function handle(req, res, url, SEC) {
  _host = String((req.headers && req.headers.host) || '');
  const p = decodeURIComponent(url.pathname).replace(/\/+$/, '') || '/'; const base = baseOf(req);
  const html = (s, code = 200) => { res.writeHead(code, Object.assign(SEC(false), { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'public, max-age=600' })); res.end(tenantCopy(s)); return true; };
  const txt = (s, type) => { res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'public, max-age=3600', 'X-Content-Type-Options': 'nosniff' }); res.end(s); return true; };
  if (p === '/robots.txt') return txt(robots(base), 'text/plain; charset=utf-8');
  if (p === '/sitemap.xml') return txt(sitemap(base), 'application/xml; charset=utf-8');
  if (p === '/llms.txt') return txt(llms(base), 'text/plain; charset=utf-8');
  if (p === '/prices') return html(pricesPage(base));
  if (p === '/routes') return html(routesIndex(base));
  if (p === '/cities') return html(citiesIndex(base));
  if (p === '/trucks') return html(trucksIndex(base));
  if (p === '/faq') return html(faqPage(base));
  if (p === '/contact') return html(contactPage(base));   // UI-193: صفحة تواصل
  if (p === '/become-agent') return html(agentPage(base));
  if (p === '/heavy-transport-egypt') return html(heavyPage(base));
  if (p === '/road-freight-egypt') return html(roadPage(base));
  if (p === '/heavy-loads') return html(heavyLoadsPage(base));
  if (p === '/cargo') return html(cargoIndex(base));
  if (p === '/international') return html(intlIndex(base));
  { const im = p.match(/^\/international\/([a-z-]+)$/); if (im) { if (!INTL_BY[im[1]]) return html(notFound(base), 404); if (!/bot|crawl|spider|slurp/i.test(req.headers['user-agent'] || '')) require('./site').bump('intl'); return html(intlPage(base, INTL_BY[im[1]])); } }
  { const cm = p.match(/^\/cargo\/([a-z0-9-]+)$/); if (cm) return CARGO_BY[cm[1]] ? html(cargoPage(base, CARGO_BY[cm[1]])) : html(notFound(base), 404); }
  let m = p.match(/^\/routes\/([a-z0-9-]+)-to-([a-z0-9-]+)$/);
  if (m) { const a = BY_SLUG[m[1]], z = BY_SLUG[m[2]]; const ok = a && z && a !== z && HUBS.includes(a); const s = ok && routePage(base, a, z); return s ? html(s) : html(notFound(base), 404); }
  m = p.match(/^\/cities\/([a-z0-9-]+)$/); if (m) { const a = BY_SLUG[m[1]]; return a ? html(cityPage(base, a)) : html(notFound(base), 404); }
  { const cm = p.match(/^\/c\/([A-Za-z0-9-]+)$/); if (cm) { const body = require('./campaignpage').handle(base, cm[1], req, brand()); return body ? html(body) : html(notFound(base), 404); } }   // UJ-MKT-8: صفحة هبوط لكل حملة
  m = p.match(/^\/trucks\/([a-z0-9-]+)$/); if (m) { const t = TRUCKS.find(x => x.s === m[1]); return t ? html(truckPage(base, t)) : html(notFound(base), 404); }
  return false;
}
// ---- الدومين العام: الموقع العام اتنقل لـ diziel.app (التطبيقات شغالة على الدومينين) ----
// أول ما يصل طلب حقيقي على https://diziel.app (أي الدومين متوصل والشهادة شغالة) يُسجل أن الدومين الجديد شغال،
// ومن ساعتها الروابط الأساسية (canonical) بتبقى عليه، وصفحات الموقع العامة على ops.diziel.app بتتحوّل له تحويل دائم (301).
const PUBLIC = (process.env.SITE_URL || 'https://diziel.com').replace(/\/+$/, '');   // UJ-SEO-CANON-01: الأساسي diziel.com — وdiziel.app بيعمل 301 ليه (تحقق حي ٢٢ ديسمبر)
// 2026-12-22 (إصلاح عطل نشر 5b5419e6): التعريف ده كان ملزوق في آخر سطر التعليق فوق، فكان بيتقرا تعليق —
// وPUBLIC_HOST فضل غير معرّف → ReferenceError في seo.js:594 على كل HTML ديناميكي (٥٠٠).
const PUBLIC_HOST = (() => { try { return new URL(PUBLIC).host; } catch { return ''; } })();
const hostOf = (req) => String(req.headers.host || '').toLowerCase().replace(/:\d+$/, '');
const protoOf = (req) => String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim() || (req.socket && req.socket.encrypted ? 'https' : 'http');
const isLive = () => !!PUBLIC_HOST && D.getSettings().public_host_live === PUBLIC_HOST;
function baseOf(req) {
  const h = hostOf(req); if (PUBLIC_HOST && (h === PUBLIC_HOST || h === 'www.' + PUBLIC_HOST)) { if (protoOf(req) === 'https' && !isLive()) D.setSetting('public_host_live', PUBLIC_HOST); return PUBLIC; }
  return isLive() ? PUBLIC : `${protoOf(req)}://${req.headers.host || 'localhost'}`;
}
const PUBLIC_PATHS = /^\/(?:|index\.html|track|calculator|apps|terms|privacy|account-deletion|account-deletion-en|prices|routes(?:\/[a-z0-9-]+)?|cities(?:\/[a-z0-9-]+)?|trucks(?:\/[a-z0-9-]+)?|cargo(?:\/[a-z0-9-]+)?|heavy-transport-egypt|road-freight-egypt|heavy-loads|faq|become-agent|sitemap\.xml|llms\.txt)$/;
// تحويل دائم لصفحات الموقع العامة للدومين الأساسي (www والدومين القديم). يرجع true لو عُمل تحويل.
// UJ-SEO-9: الدومين القديم (diziel.app) يتحوّل 301 على نفس المسار مش على الروت.
// قبل كده كان بيروح على https://diziel.com/ دايمًا، فأي لينك قديم بيفقد صفحته.
const OLD_HOSTS = new Set(['diziel.app', 'www.diziel.app']);
const APP_PREFIX = /^\/(api|admin|staff|client|driver|partner|owner|driver-app|mcp)(\/|$)/;
function redirect(req, res, url) {
  if (req.method !== 'GET' && req.method !== 'HEAD') return false; const h = hostOf(req); const pth = url.pathname.replace(/\/+$/, '') || '/';
  if (OLD_HOSTS.has(h) && !APP_PREFIX.test(url.pathname)) {
    res.writeHead(301, { Location: PUBLIC + (pth === '/' ? '/' : url.pathname) + url.search, 'Cache-Control': 'public, max-age=3600' }); res.end(); return true;
  }
  const www = PUBLIC_HOST && h === 'www.' + PUBLIC_HOST; const old = isLive() && h && h !== PUBLIC_HOST && !www && !/^(localhost|127\.|\[::1\])/.test(h);
  if (!(www || (old && PUBLIC_PATHS.test(pth === '/' ? '/' : pth)))) return false;
  res.writeHead(301, { Location: PUBLIC + (pth === '/index.html' ? '/' : url.pathname) + url.search, 'Cache-Control': 'public, max-age=3600' }); res.end(); return true;
}
module.exports = { handle, homeHtml, baseOf, redirect, urls, SLUG, HUBS, TRUCKS, vehicleLd, truckPage, brand, homeFaq, tenantCopy };
