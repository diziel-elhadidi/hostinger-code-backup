// 2026-12-13 (محمد): تحويل صوتي موحّد للعربي → لاتيني. نفس الاسم يخرج بنفس الشكل في كل مكان.
const OVER = {
  'TEST-سواق': 'Test Driver', 'TEST': 'Test', 'اختبار': 'Test', 'سواق': 'Driver', 'سائق': 'Driver',
  'محمد': 'Mohamed', 'أحمد': 'Ahmed', 'احمد': 'Ahmed', 'محمود': 'Mahmoud', 'مصطفى': 'Mostafa', 'مصطفي': 'Mostafa',
  'إبراهيم': 'Ibrahim', 'ابراهيم': 'Ibrahim', 'عبد': 'Abd', 'الله': 'Allah', 'الرحمن': 'Alrahman', 'الرحيم': 'Alrahim',
  'عبدالله': 'Abdullah', 'عبدالرحمن': 'Abdelrahman', 'عبدالعزيز': 'Abdelaziz', 'عبدالفتاح': 'Abdelfattah',
  'علي': 'Ali', 'على': 'Ali', 'حسن': 'Hassan', 'حسين': 'Hussein', 'خالد': 'Khaled', 'عمر': 'Omar', 'عمرو': 'Amr',
  'يوسف': 'Youssef', 'طارق': 'Tarek', 'وليد': 'Walid', 'كمال': 'Kamal', 'فتحي': 'Fathy', 'سامح': 'Sameh',
  'رمضان': 'Ramadan', 'سالم': 'Salem', 'صالح': 'Saleh', 'سيد': 'Sayed', 'إسماعيل': 'Ismail', 'اسماعيل': 'Ismail',
  'شركة': 'Company', 'مؤسسة': 'Establishment', 'مجموعة': 'Group', 'فرع': 'Branch', 'شريك': 'Partner', 'مالك': 'Owner',
  'مورد': 'Supplier', 'عميل': 'Client', 'تجريبي': 'Trial', 'حسابات': 'Accounts', 'عرض': 'Demo', 'مراجعة': 'Review',
  'النيل': 'Al Nile', 'القاهرة': 'Cairo', 'مصر': 'Egypt', 'الوفاء': 'Al Wafaa', 'المثال': 'Al Mathal', 'الدلتا': 'Al Delta',
  'الأهرام': 'Al Ahram', 'البحر': 'Al Bahr', 'الأحمر': 'Al Ahmar', 'النور': 'Al Nour', 'الريف': 'Al Rif',
  'الجديدة': 'Al Gadida', 'الأمل': 'Al Amal', 'الشرق': 'Al Sharq', 'النصر': 'Al Nasr', 'السلام': 'Al Salam',
  'الوادي': 'Al Wadi', 'الرواد': 'Al Rawad', 'برج': 'Borg', 'العرب': 'Al Arab', 'الصعيد': 'Al Saeed',
  'الإسماعيلية': 'Al Ismailia', 'الاسماعيلية': 'Al Ismailia', 'الإسكندرية': 'Al Alexandria', 'الاسكندرية': 'Al Alexandria',
  'المنصورة': 'Al Mansoura', 'بني': 'Bani', 'سويف': 'Sweif', 'طنطا': 'Tanta', 'قنا': 'Qena', 'كفر': 'Kafr', 'سيناء': 'Sinai',
  'ديزل': 'Diziel', 'نقل': 'Transport', 'الثقيل': 'Heavy', 'خفيف': 'Light', 'خفيفة': 'Light', 'ثقيلة': 'Heavy',
  'للتجارة': 'For Trade', 'والتوريدات': 'And Supplies', 'للنقل': 'For Transport', 'والتخليص': 'And Clearance',
  'للمقاولات': 'For Contracting', 'للصناعات': 'For Industries', 'غذائية': 'Food', 'للأسمنت': 'For Cement', 'للزيوت': 'For Oils',
  'للحديد': 'For Iron', 'والصلب': 'And Steel', 'وصلب': 'And Steel', 'والصابون': 'And Soap', 'للنسيج': 'For Textiles',
  'للمحاجر': 'For Quarries', 'للكيماويات': 'For Chemicals', 'للسيراميك': 'For Ceramics', 'للزراعة': 'For Agriculture',
  'للخدمات': 'For Services', 'للحاصلات': 'For Crops', 'للتوزيع': 'For Distribution', 'للتوريدات': 'For Supplies',
  'للتنمية': 'For Development', 'للتطوير': 'For Development', 'للتجزئة': 'For Retail', 'للتبريد': 'For Refrigeration',
  'للبلاستيك': 'For Plastics', 'للبتروكيماويات': 'For Petrochemicals', 'للألبان': 'For Dairy', 'للأرز': 'For Rice',
  'للأدوية': 'For Pharma', 'للأخشاب': 'For Wood', 'والأسمنت': 'And Cement', 'وكلنكر': 'And Clinker', 'وشحوم': 'And Fats',
  'وزيوت': 'And Oils', 'وخضروات': 'And Vegetables', 'وجرانيت': 'And Granite',
  'حافظ': 'Hafez', 'متولى': 'Metwally', 'متولي': 'Metwally', 'عادل': 'Adel', 'عبدالسلام': 'Abdelsalam',
  'عبداللطيف': 'Abdellatif', 'عبدربة': 'Abdrba', 'فرج': 'Farag', 'علام': 'Allam', 'إبراهيم': 'Ibrahim',
  'صابر': 'Saber', 'شعبان': 'Shaban', 'رجب': 'Ragab', 'مسعد': 'Mosaad', 'سعيد': 'Saeed', 'سعد': 'Saad',
  'عطية': 'Attia', 'عطيه': 'Attia', 'مبارك': 'Mubarak', 'منصور': 'Mansour', 'ناصر': 'Nasser', 'نصر': 'Nasr',
  'فؤاد': 'Fouad', 'فوزي': 'Fawzy', 'رأفت': 'Raafat', 'شريف': 'Sherif', 'أشرف': 'Ashraf', 'اشرف': 'Ashraf',
  'جمال': 'Gamal', 'جابر': 'Gaber', 'سليمان': 'Soliman', 'عثمان': 'Osman', 'بدوي': 'Badawy', 'بدوى': 'Badawy',
  'الليثي': 'El Leithy', 'الشريف': 'El Sherif', 'الجندي': 'El Gendy', 'الشرقاوي': 'El Sharkawy',
  'عبدالعال': 'Abdelal', 'عبدالغني': 'Abdelghany', 'عبدالهادي': 'Abdelhady', 'عبدالمنعم': 'Abdelmoneim',
  'عبدالرازق': 'Abdelrazek', 'عبدالوهاب': 'Abdelwahab', 'عبدالسلام': 'Abdelsalam', 'عبدالرحيم': 'Abdelrahim',
  'محمدين': 'Mohamdeen', 'حمادة': 'Hamada', 'حماده': 'Hamada', 'إمام': 'Emam', 'امام': 'Emam', 'بسيوني': 'Basyouny',
  'مواد': 'Materials', 'معدات': 'Equipment', 'سائبة': 'Bulk', 'سايب': 'Bulk', 'رخام': 'Marble', 'بضائع': 'Goods',
  'اسمنت': 'Cement', 'أسمنت': 'Cement', 'فحص': 'Inspection', 'الموافقة': 'Approval', 'منظفات': 'Detergents',
  'منسوجات': 'Textiles', 'مغلقه': 'Closed', 'معبئة': 'Packed', 'مشروبات': 'Beverages', 'محجرية': 'Quarry',
  'مجمده': 'Frozen', 'مجمدة': 'Frozen', 'مبردةمجمدة': 'Chilled Frozen', 'لحم': 'Meat', 'كيماويات': 'Chemicals',
  'كيماوي': 'Chemical', 'كود': 'Code', 'كهربائية': 'Electrical', 'قمح': 'Wheat', 'قش': 'Straw', 'فاكهه': 'Fruit',
  'عامة': 'General', 'طوب': 'Bricks', 'شكاير': 'Sacks', 'سيراميك': 'Ceramics', 'سيارات': 'Cars', 'زيوت': 'Oils',
  'ذرة': 'Corn', 'دريس': 'Drees', 'خطرة': 'Hazardous', 'خاص': 'Private', 'حديد': 'Iron', 'حاوية': 'Container',
  'حاويات': 'Containers', 'تبن': 'Hay',
};
const CH = { 'ا':'a','أ':'a','إ':'e','آ':'aa','ب':'b','ت':'t','ث':'th','ج':'g','ح':'h','خ':'kh','د':'d','ذ':'dh','ر':'r','ز':'z','س':'s','ش':'sh','ص':'s','ض':'d','ط':'t','ظ':'z','ع':'a','غ':'gh','ف':'f','ق':'q','ك':'k','ل':'l','م':'m','ن':'n','ه':'h','و':'w','ي':'y','ى':'a','ة':'a','ء':'','ئ':'e','ؤ':'o','ـ':'','ً':'','ٌ':'','ٍ':'','َ':'','ُ':'','ِ':'','ّ':'','ْ':'' };
function word(w) {
  const raw = String(w).replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660)).replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06F0)).replace(/[^\u0621-\u064A0-9A-Za-z\-]/g, '');
  if (!raw) return '';
  if (OVER[raw]) return OVER[raw];
  const clean = raw.replace(/-/g, '');
  if (OVER[clean]) return OVER[clean];
  if (/^[A-Za-z0-9]/.test(clean)) return clean.charAt(0).toUpperCase() + clean.slice(1);
  let s2 = clean, pre = '';
  if (s2.length > 3 && s2.startsWith('ال')) { pre = 'Al '; s2 = s2.slice(2); }
  if (/^عبدال/.test(s2) && s2.length > 5) {   // عبدالرحمن → Abdel + Rahman
    const rest = s2.slice(5);
    const rr = OVER[rest] || OVER['ال' + rest] || null;
    const tail = rr || (function () { let t = ''; for (const c of rest) t += (CH[c] != null ? CH[c] : c); return t.charAt(0).toUpperCase() + t.slice(1); })();
    return 'Abdel' + tail;
  }
  const isV = (c) => 'اويىة'.indexOf(c) >= 0;
  let out = '';
  for (let i = 0; i < s2.length; i++) {
    const c = s2[i];
    if (c === 'ل' && s2[i + 1] === 'ا') { out += 'la'; i++; continue; }
    if (c === 'و' || c === 'ي') {
      const prev = s2[i - 1], next = s2[i + 1];
      const long = prev && !isV(prev) && (!next || !isV(next));
      out += c === 'و' ? (i === 0 ? 'W' : (long ? 'ou' : 'w')) : (i === 0 ? 'Y' : (long ? 'i' : 'y'));
      continue;
    }
    out += (CH[c] != null ? CH[c] : c);
  }
  out = out.replace(/([aeiou])\1+/g, '$1').replace(/(.)\1{2,}/g, '$1$1');
  if (/^[bcdfghjklmnpqrstvwxyz]{2}/i.test(out)) out = out[0] + 'a' + out.slice(1);
  if (!out) return '';
  return pre + out.charAt(0).toUpperCase() + out.slice(1);
}
function translit(ar) {
  const parts = String(ar == null ? '' : ar).trim().split(/[\s\u00A0]+/).filter(Boolean);
  const seen = new Map();
  const words = parts.map((w) => { if (seen.has(w)) return seen.get(w); const r = word(w); seen.set(w, r); return r; }).filter(Boolean);
  return words.join(' ').replace(/\s+/g, ' ').trim();
}
// 2026-12-15 (قرار محمد): دالة العرض على لغة التفضيل — العربي افتراضي، والإنجليزي لو prefs.lang=en
function disp(row, lang) {
  if (!row) return '';
  const en = String(row.name_en == null ? '' : row.name_en).trim();
  const ar = String(row.name_ar == null ? '' : row.name_ar).trim();
  const nm = String(row.name == null ? '' : row.name).trim();
  const L = String(lang == null ? '' : lang).toLowerCase();
  if (L.indexOf('en') === 0) return en || nm || ar;
  return ar || nm || en;
}
// PLACE-NAME-I18N (١ يناير ٢٠٢٧ — قرار main): اسم المكان على اللغة.
//   إنجليزي ⇒ name_en لو موجود ومعمور، وإلا name · عربي ⇒ name · مفيش صف ⇒ '' (المتصل يقرر).
//   name_en عمود nullable (ميجريشن db.js:1621) — على قاعدة قديمة ممكن مش موجود، فبنتحقق مرة واحدة
//   ونبني الـSELECT على الأساس ده بدل ما الكوير يرمي.
let _placeEn = null;
function placeHasEn(D) { if (_placeEn == null) { try { _placeEn = D.db.prepare('PRAGMA table_info(places)').all().some((c) => String(c.name) === 'name_en'); } catch (e) { _placeEn = false; } } return _placeEn; }
function placeCols(D) { return placeHasEn(D) ? 'name, name_en' : 'name'; }
function placePick(row, lang) { return row ? disp({ name: row.name, name_en: row.name_en || '', name_ar: '' }, lang) : ''; }
module.exports = { translit, word, disp, placeHasEn, placeCols, placePick };
