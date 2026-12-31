'use strict';
// عيوب معالج الطلب الخمسة (اتقاست حي ٣٠/١٢) — الفحص على المسار الحقيقي، مش على نص متوقع.
// ORDER-WIZARD-NUMBERING-SKIP · ORDER-WIZARD-REQUIRED-MISMATCH · ORDER-DRAFT-LOCKOUT ·
// ORDER-CANCEL-RETURNS-UNKNOWN-STATE · ORDER-SUBMIT-BLOCKED-BY-DOCS
const N = require('./_named')('ORDER-WIZARD-5');
const H = require('./_ujops');
const { D } = H.boot('orderwizard');
const G = require('../gates');
const SK = require('../statuskeys');

const APP = N.read('public/app.js');

// ---- ١) ORDER-WIZARD-NUMBERING-SKIP: الأرقام بتتحسب من ترتيب الخطوات، مش مكتوبة بالإيد ----
N.ok(/const numberWizard = \(\) => \{/.test(APP), '١أ) فيه دالة ترقيم بتحسب من ترتيب الخطوات', '');
N.ok(/numberWizard\(\);/.test(APP), '١ب) والترقيم بيتنفذ عند بناء المعالج', '');
N.ok(/const panes = \[stepType, stepPlace, stepGoods, stepOps, stepPay, stepReview\];/.test(APP), '١ج) الخطوات معرّفة بترتيبها على الشاشة', '');
N.ok(/replace\(\/\^\\s\*\\d\+\\s\*\\\.\\s\*\/, n \+ '\. '\)/.test(APP), '١د) الرقم بيستبدل بالتسلسل الفعلي (مفيش قفزة 1 ← 4)', '');

// ---- ٢) ORDER-WIZARD-REQUIRED-MISMATCH: النجمة بتتبع شرط الإلزام الفعلي ----
N.ok(/const syncJumboLbl = \(\) => \{[^}]*needsLen\(\) \? 'طول الشاحنة \*' : 'طول الشاحنة'/.test(APP), '٢أ) نجمة «طول الشاحنة» بتتبع needsLen() — نفس شرط التحقق', '');
N.ok(/syncJumbo\(\);/.test(APP) || /syncJumboLbl\(\)/.test(APP), '٢ب) التزامن بينفّذ مع تغيير النوع', '');

// ---- ٣) ORDER-DRAFT-LOCKOUT: المسودة تتلغي في أي وقت ----
const draft = G.clientCanCancel({ status: 'مسودة' }, []);
N.ok(draft.ok === true && draft.code === 'OK', '٣أ) المسودة تتلغي من غير نافذة سماح', JSON.stringify(draft));
N.ok(SK.resolveStatusKey('مسودة').key === 'draft', '٣ب) «مسودة» مفتاح حالة معروف مش نص حر', SK.resolveStatusKey('مسودة'));

// ---- ٤) ORDER-CANCEL-RETURNS-UNKNOWN-STATE: الحالة مفهومة مش «حالة غير معروفة» ----
const fresh = G.clientCanCancel({ status: 'جديد' }, []);
N.ok(fresh.ok === true && fresh.known === true && fresh.key && fresh.key !== 'unknown', '٤أ) طلب جديد داخل النافذة: إلغاء مسموح وحالة معروفة', JSON.stringify(fresh));
const unknown = G.clientCanCancel({ status: 'حالة مخترعة' }, []);
N.ok(unknown.ok === false && unknown.code === 'UNKNOWN_STATUS' && unknown.message_ar, '٤ب) الحالة الغريبة ليها كود ورسالة عربي — مش ٥٠٠ ولا نص مبهم', JSON.stringify(unknown));
const started = G.clientCanCancel({ status: 'جاري التنفيذ' }, [{ status: 'في الطريق' }]);
N.ok(started.ok === false && started.code === 'TRIP_STARTED' && started.message_ar, '٤ج) نقلة بدأت: منع برسالة مفهومة', JSON.stringify(started));

// ---- ٥) ORDER-SUBMIT-BLOCKED-BY-DOCS: الرسالة بتسمّي المستند الناقص ----
const RQ = require('../reqquote');
const cli = H.code(D.insert('parties', { name: 'عميل بلا مستندات', type: 'عميل مباشر', phone: '01000000771', status: 'نشط' }, 'test'));
let thrown = null;
try { RQ.assertClientDocs({ p: { code: cli } }, (m) => { const e = new Error(m); e.status = 400; return e; }); } catch (e) { thrown = e; }
N.ok(!!thrown, '٥أ) عميل جديد من غير مستندات: الإرسال مرفوض', thrown && thrown.message);
const msg = String((thrown && thrown.message) || '');
N.ok(msg.length > 0 && !/^خطأ|غير معروف|خطأ داخلي/.test(msg), '٥ب) الرسالة مش مبهمة — بتقول السبب', msg.slice(0, 120));
N.ok(/مستند|ورق|ترخيص|سجل|بطاقة|تأمين|رخصة|نوع الحساب|نوع العميل/.test(msg), '٥ج) الرسالة بتسمّي الناقص بالاسم (مستند أو نوع الحساب)', msg.slice(0, 160));
N.ok(thrown && thrown.status === 400, '٥د) الرد ٤٠٠ بسبب واضح', thrown && thrown.status);
// ٥هـ) الرسالة بتجمّع كل الناقص مرة واحدة (نوع الحساب + المطلوب في الحالتين) — مش ناقص واحد كل مرة
N.ok(/نوع الحساب/.test(msg) && /فرد =/.test(msg) && /شركة =/.test(msg), '٥هـ) الرسالة بتجمّع الناقص كله مرة واحدة (النوع + المطلوب فرد/شركة)', msg.slice(0, 200));

N.done();
