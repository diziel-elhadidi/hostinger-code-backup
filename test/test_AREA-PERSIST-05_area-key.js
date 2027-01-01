'use strict';
// ============================================================================
// test/test_AREA-PERSIST-05_area-key.js — AREA-PERSIST-05 (١ يناير ٢٠٢٧)
//   العيب: التلات تطبيقات على نفس الدومين وبتستخدم مفتاح تخزين واحد `diziel_area`
//   (main.dart.js: read/write/delete) ⇒ منطقة تطبيق بتتسرب لتطبيق تاني والدخول بيرجع فاضي.
//   الحل (طبقة ويب): public/app/area-key.js بيعيد توجيه `diziel_area` لمفتاح خاص بكل تطبيق
//   + ترحيل مرة واحدة من المفتاح القديم + ما بيمسحش المفتاح القديم عشان الباقي يلحق يرحّل.
//
//   الفحص بيشغّل السكربت الحقيقي على تخزين حقيقي الشكل (كائن بنفس واجهة Storage:
//   getItem/setItem/removeItem/key/length) من غير أي حزمة خارجية — `node` لوحده.
//   كل تطبيق بياخد تخزين جديد بنفس المحتوى الابتدائي = «نفس الأصل» في المتصفح.
//   التشغيل: node test/test_AREA-PERSIST-05_area-key.js
// ============================================================================
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
// ٢٠٢٧-٠١-٠١: المفتاح الحقيقي في المتصفح = بادئة flutter_secure_storage + الاسم.
// الفحص القديم كان بيفترض الاسم المجرّد، فكان بيفوّت على شيم مش بيمسك المفتاح الحقيقي.
const FSS = 'FlutterSecureStorage.';
const A = (k) => FSS + k;
const ROOT = path.join(__dirname, '..');
const SRC = fs.readFileSync(path.join(ROOT, 'public', 'app', 'area-key.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 200) : '')); } };

// تخزين بنفس واجهة Storage (نفس الشكل اللي المتصفح بيوفّره للتطبيق)
function makeStorage() {
  const data = new Map();
  class Storage {
    getItem(k) { k = String(k); return data.has(k) ? data.get(k) : null; }
    setItem(k, v) { data.set(String(k), String(v)); }
    removeItem(k) { data.delete(String(k)); }
    key(i) { const ks = [...data.keys()]; return i >= 0 && i < ks.length ? ks[i] : null; }
    clear() { data.clear(); }
    get length() { return data.size; }
  }
  return { Storage, store: new Storage() };
}

// يشغّل التطبيق في «أصل» واحد بمحتوى تخزين معيّن. مسار الصفحة زي الإنتاج: /app/<app>/
function boot(app, seed, pathname) {
  const { Storage, store } = makeStorage();
  for (const [k, v] of Object.entries(seed || {})) store.setItem(k, v);
  const sandbox = {
    window: { Storage, localStorage: store, console: { log() { }, error() { }, warn() { } } },
    // document.currentScript = null وقت التشغيل ⇒ السكربت بيرجع للمسار /app/<app>/
    document: { currentScript: null },
    location: { pathname: pathname || ('/app/' + app + '/') },
  };
  sandbox.window.document = sandbox.document;
  sandbox.window.location = sandbox.location;
  vm.runInNewContext(SRC, sandbox, { filename: 'area-key.js' });
  return { w: sandbox.window, ls: store };
}

// ── ١) التطبيق الأول (client): بيرحّل من المفتاح القديم ويكتب على مفتاحه ──
const C = boot('client', { [A('diziel_area')]: 'client' });
ok(C.w.__dzAreaKey === A('diziel_area_client'), 'client بيستخدم مفتاحه الخاص', C.w.__dzAreaKey);
ok(C.ls.getItem(A('diziel_area_client')) === 'client', 'ترحيل مرة واحدة: القيمة المطابقة وصلت للمفتاح الخاص', C.ls.getItem(A('diziel_area_client')));
ok(C.ls.getItem(A('diziel_area_migrated_client')) === '1', 'الترحيل متعلّم (مايتكررش)', C.ls.getItem(A('diziel_area_migrated_client')));
ok(C.ls.getItem(A('diziel_area')) === 'client', 'المفتاح القديم ما اتمسحش (عشان التطبيقات التانية ترحّل)', C.ls.getItem(A('diziel_area')));

C.ls.setItem(A('diziel_area'), 'CLIENT_AREA');
ok(C.ls.getItem(A('diziel_area_client')) === 'CLIENT_AREA', 'الكتابة على «diziel_area» بتتحفظ في مفتاح client', C.ls.getItem(A('diziel_area_client')));
ok(C.ls.getItem(A('diziel_area')) === 'CLIENT_AREA', 'وقراءتها بترجع نفس القيمة من مفتاح client');
C.ls.removeItem(A('diziel_area'));
ok(C.ls.getItem(A('diziel_area_client')) == null, 'الحذف بيحذف مفتاح client بس');
ok(C.ls.getItem(A('diziel_area_partner')) == null && C.ls.getItem(A('diziel_area_staff')) == null, 'مفيش لمس لمفاتيح التطبيقات التانية');

// ── ٢) التطبيق التاني (partner) على نفس الأصل: مابيشوفش قيمة client ──
const P = boot('partner', { [A('diziel_area')]: 'partner', [A('diziel_area_client')]: 'CLIENT_AREA', [A('diziel_area_migrated_client')]: '1' });
ok(P.w.__dzAreaKey === A('diziel_area_partner'), 'partner بيستخدم مفتاحه الخاص', P.w.__dzAreaKey);
ok(P.ls.getItem(A('diziel_area')) === 'partner', 'partner بيقرا قيمته هو (partner) مش قيمة client', P.ls.getItem(A('diziel_area')));
P.ls.setItem(A('diziel_area'), 'PARTNER_AREA');
ok(P.ls.getItem(A('diziel_area_partner')) === 'PARTNER_AREA', 'كتابة partner بتروح لمفتاحه', P.ls.getItem(A('diziel_area_partner')));
ok(P.ls.getItem(A('diziel_area_client')) === 'CLIENT_AREA', 'قيمة client ما اتغيرتش بكتابة partner', P.ls.getItem(A('diziel_area_client')));

// ── ٣) التطبيق التالت (staff) ──
const S = boot('staff', { [A('diziel_area')]: 'staff', [A('diziel_area_client')]: 'CLIENT_AREA', [A('diziel_area_partner')]: 'PARTNER_AREA' });
ok(S.w.__dzAreaKey === A('diziel_area_staff'), 'staff بيستخدم مفتاحه الخاص', S.w.__dzAreaKey);
ok(S.ls.getItem(A('diziel_area')) === 'staff', 'staff بيقرا قيمته هو (staff)', S.ls.getItem(A('diziel_area')));
ok(S.ls.getItem(A('diziel_area_client')) === 'CLIENT_AREA' && S.ls.getItem(A('diziel_area_partner')) === 'PARTNER_AREA', 'قيم التطبيقين التانيين زي ما هي', S.ls.getItem(A('diziel_area_client')) + '/' + S.ls.getItem(A('diziel_area_partner')));

// ── ٣ب) قيمة تخص تطبيق تاني: ما تتنسخش ──
const X = boot('client', { [A('diziel_area')]: 'staff' });
ok(X.ls.getItem(A('diziel_area_client')) == null, 'قيمة تخص تطبيق تاني (staff) ما اتنسختش لمفتاح client', X.ls.getItem(A('diziel_area_client')));
ok(X.ls.getItem(A('diziel_area_migrated_client')) === '1', 'العلامة اتعلّمت برضه (مايعادش المحاولة)', X.ls.getItem(A('diziel_area_migrated_client')));
const Y = boot('staff', { [A('diziel_area')]: 'partner' });
ok(Y.ls.getItem(A('diziel_area_staff')) == null, 'قيمة partner ما اتنسختش لمفتاح staff', Y.ls.getItem(A('diziel_area_staff')));
const Z = boot('staff', { [A('diziel_area')]: 'staff' });
ok(Z.ls.getItem(A('diziel_area_staff')) === 'staff', 'القيمة المطابقة (staff) بتتنسخ لمفتاح staff', Z.ls.getItem(A('diziel_area_staff')));

// ── ٣ج) key() بيرجّع اسم المفتاح الخاص مش المشترك ──
const K = boot('client', { [A('diziel_area')]: 'client' });
const names = [];
for (let i = 0; i < K.ls.length; i++) names.push(K.ls.key(i));
ok(names.indexOf(A('diziel_area_client')) >= 0 && names.indexOf(A('diziel_area')) < 0, 'key() بيشوف المفتاح الخاص مش المشترك', JSON.stringify(names));

// ── ٣د) المفتاح الحقيقي (بالبادئة) هو اللي بيتخطّف + الاسم المجرّد احتياطي ──
const R = boot('client', { [A('diziel_area')]: 'client' });
ok(R.w.__dzAreaKey === A('diziel_area_client'), 'المفتاح الخاص بالبادئة الحقيقية', R.w.__dzAreaKey);
R.ls.setItem(A('diziel_area'), 'BY_PREFIX');
ok(R.ls.getItem(A('diziel_area_client')) === 'BY_PREFIX', 'الكتابة على المفتاح الحقيقي بتروح للخاص', R.ls.getItem(A('diziel_area_client')));
R.ls.setItem('diziel_area', 'BY_BARE');
ok(R.ls.getItem(A('diziel_area_client')) === 'BY_BARE', 'الاسم المجرّد كمان بيتحوّل (احتياطي)', R.ls.getItem(A('diziel_area_client')));

// ── ٤) مسار مش تابع لتطبيق: مفيش تدخّل ──
const N = boot('', { [A('diziel_area')]: 'CAI' }, '/app/');
ok(N.ls.getItem(A('diziel_area')) === 'CAI' && !N.w.__dzAreaKey, 'مسار مش تطبيق: السكربت مابيعملش حاجة', N.w.__dzAreaKey);

// ── ٥) كل تطبيق معلن في index.html بتاعه ──
for (const app of ['client', 'partner', 'staff']) {
  const html = fs.readFileSync(path.join(ROOT, 'public', 'app', app, 'index.html'), 'utf8');
  ok(new RegExp('area-key\\.js"[^>]*data-app="' + app + '"').test(html), 'index.html بتاع ' + app + ' بيحمّل area-key.js بـdata-app=' + app);
  ok(html.indexOf('area-key.js') < html.indexOf('<script src="flutter_bootstrap.js"'), 'السكربت بيتحمّل قبل flutter_bootstrap.js في ' + app);
}

console.log('\nAREA-PERSIST-05: ' + pass + ' نجح · ' + fail + ' فشل');
process.exit(fail ? 1 : 0);
