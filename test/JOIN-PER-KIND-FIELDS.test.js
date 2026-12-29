'use strict';
// ٢٩ ديسمبر ٢٠٢٦ — عيبان في /join.html على برود من مسار دعوة حقيقي:
//   • العميل: السابمِت بيرجع «اختار نوع العميل: فرد أو شركة» ومفيش كنترول ليه في الصفحة.
//   • الوكيل: السابمِت بيرجع «اكتب المحافظة والمنطقة التي ستعمل فيها» ومفيش حقل خالص.
//   • تناقض: فورم كلمة مرور وتحته «مفيش كلمة مرور».
//   • «عدد العربيات» ظاهر للعميل والسواق.
// القاعدة: كل تحقق في السيرفر له حقل ظاهر، وكل حقل ظاهر بيتحقق منه، والحقول حسب نوع الحساب.
const fs = require('node:fs'), path = require('node:path');
const N = require('./_named')('JOIN-PER-KIND-FIELDS');
const html = fs.readFileSync(path.join(__dirname, '..', 'public', 'join.html'), 'utf8');
const srv = fs.readFileSync(path.join(__dirname, '..', 'onboard.js'), 'utf8');

// ١) العميل: كنترول نوع العميل ظاهر ومربوط بالتحقق
N.ok(/<select id="client_class" name="client_class">/.test(html), '١) فيه كنترول نوع العميل (select)');
N.ok(/<option value="فرد">فرد<\/option>\s*<option value="شركة">شركة<\/option>/.test(html), '٢) الاختيارين فرد وشركة');
N.ok(/if \(kind === 'client'\) \{ show\(\$\('cclsbox'\), true\); \}/.test(html), '٣) الكنترول بيظهر للعميل بس');
N.ok(/body\.client_class = \$\('client_class'\)\.value/.test(html), '٤) القيمة بتتبعت للسيرفر (client_class)');
N.ok(/اختار نوع العميل: فرد أو شركة/.test(srv), '٥) [بنيوي] السيرفر بيفرض نفس الحقل (onboard.js)');

// ٢) الوكيل: محافظة + منطقة
N.ok(/<input id="agent_gov"/.test(html) && /<input id="agent_area"/.test(html), '٦) فيه حقل المحافظة والمنطقة للوكيل');
N.ok(/if \(kind === 'agent'\) \{ show\(\$\('agentbox'\), true\); \}/.test(html), '٧) حقول الوكيل بتظهر للوكيل بس');
N.ok(/body\.address = gov \+ ' — ' \+ area/.test(html), '٨) المحافظة والمنطقة بيتبعتوا في address (اللي السيرفر بيقراه)');
N.ok(/اكتب المحافظة والمنطقة التي ستعمل فيها/.test(srv), '٩) [بنيوي] السيرفر بيفرض نفس الحقل');
N.ok(/<select id="agent_field"[\s\S]{0,600}?استقطاب سائقين وملاك فقط[\s\S]{0,300}?استقطاب ومتابعة تشغيل[\s\S]{0,300}?إدارة أسطول/.test(html), '٩ب) مجال الوكالة قايمة من القيم الثلاثة اللي السيرفر بيقبلها');
N.ok(/if \(!\$\('agent_field'\)\.value\)/.test(html), '٩ج) مفيش إرسال من غير اختيار مجال الوكالة');

// ٣) كلمة المرور: النص يوصف اللي بيحصل فعلًا
N.ok(!/مفيش كلمة مرور/.test(html.replace(/<div id="sclsbox"[\s\S]*?<\/div>/, '')), '١٠) مفيش «مفيش كلمة مرور» بره خانة المورد');
N.ok(/كود من ٦ أرقام على إيميلك/.test(html), '١١) النص بيشرح كود التأكيد على الإيميل');
N.ok(/if \(kind === 'supplier'\) \{ show\(\$\('pwbox'\), false\)/.test(html), '١٢) خانة كلمة المرور بتختفي للمورد (دخوله بكود)');

// ٤) عدد العربيات للمورد بس
N.ok(/<div id="trucksbox" class="hide">/.test(html), '١٣) عدد العربيات جوّه بوكس مخفي افتراضيًا');
N.ok(/show\(\$\('trucksbox'\), true\)/.test(html), '١٤) البوكس بيظهر للمورد بس');
const trucksBox = (html.match(/<div id="trucksbox"[\s\S]*?<\/div>/) || [''])[0];
N.ok(/trucks_count/.test(trucksBox), '١٥) حقل عدد العربيات جوّه بوكس المورد نفسه (مش ظاهر لكل الأنواع)');

// ٥) نظافة الصفحة: مفيش id مكرر
const terms = (html.match(/id="terms"/g) || []).length;
N.ok(terms === 1, '١٦) عنصر الشروط مرة واحدة (مفيش id مكرر)', terms);
N.ok(!/أوافق على شروط الخدمة/.test(html), '١٧) البلوك المكرر المكسور اتشال');
N.done();
