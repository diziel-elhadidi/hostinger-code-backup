/* AREA-PERSIST-05 (١ يناير ٢٠٢٧)
   ----------------------------------------------------------------------------
   العيب: التلات تطبيقات (client · partner · staff) على نفس الدومين، والتطبيق المبني
   بيقرا ويكتب مفتاح تخزين واحد `diziel_area` (main.dart.js: read/write/delete).
   يعني منطقة تطبيق بتتسرب لتطبيق تاني، والدخول بيرجع فاضي.

   الحل هنا (طبقة ويب، من غير ما نلمس الـbundle المبني):
   - كل تطبيق بيعلن نفسه في السكربت: <script src="/app/area-key.js" data-app="client">
   - بنعيد توجيه `diziel_area` لمفتاح خاص بكل تطبيق: diziel_area_client / _partner / _staff
   - ترحيل مرة واحدة: أول تشغيل لأي تطبيق، لو مفتاحه فاضي والمفتاح القديم فيه قيمة،
     بينسخها له ويعلّم إنه رحّل (diziel_area_migrated_<app>) — المفتاح القديم ما يتمسحش
     عشان التطبيقات التانية تلحق ترحّل.
   ---------------------------------------------------------------------------- */
(function () {
  'use strict';
  // ٢٠٢٧-٠١-٠١: المفتاح الحقيقي في المتصفح مش `diziel_area` — flutter_secure_storage
  // على الويب بيحفظ كل مفتاح ببادئة `FlutterSecureStorage.` (شوفناه في localStorage
  // على test.diziel.app). الشيم القديم كان بيخطّف الاسم المجرّد فماكانش بيمسك حاجة.
  var PREFIX = 'FlutterSecureStorage.';
  var SHARED_BARE = 'diziel_area';
  var SHARED = PREFIX + SHARED_BARE;
  var APPS = { client: 1, partner: 1, staff: 1 };

  function appOf(script) {
    var a = (script && script.getAttribute && script.getAttribute('data-app')) || '';
    a = String(a).trim().toLowerCase();
    if (APPS[a]) return a;
    // احتياطي: من المسار /app/<app>/
    var m = String(location.pathname || '').match(/\/app\/(client|partner|staff)(\/|$)/);
    return m ? m[1] : '';
  }

  var APP = appOf(document.currentScript);
  if (!APP) return;                       // مش تطبيق معروف: مفيش تدخّل
  var KEY = SHARED + '_' + APP;           // المفتاح الخاص (بالبادئة)
  var FLAG = SHARED + '_migrated_' + APP;

  var ls;
  try { ls = window.localStorage; } catch (e) { return; }
  if (!ls) return;

  // ── ترحيل مرة واحدة ──
  // القيمة القديمة بتتنسخ **بس لو بتاعة نفس التطبيق** — لو المستخدم آخر مرة كان في الستاف
  // (diziel_area='staff') وفتح العميل، ماينفعش تتحول لـdiziel_area_client='staff' (ده كان بيرجّع ٤٠٣
  // «الحساب مش على التطبيق ده»). أي قيمة تانية تتجاهل، والعلامة بتتعلّم دايمًا عشان مايعادش المحاولة.
  var APPVAL = { client: 'client', partner: 'partner', staff: 'staff' }[APP];
  try {
    var mine = ls.getItem(KEY);
    var old = ls.getItem(SHARED);
    if ((mine == null || mine === '') && old === APPVAL) ls.setItem(KEY, old);
    ls.setItem(FLAG, '1');
  } catch (e) { }

  // ── إعادة توجيه المفتاح القديم للمفتاح الخاص ──
  var proto = window.Storage && window.Storage.prototype;
  if (!proto || proto.__dzAreaPatched) return;
  proto.__dzAreaPatched = true;

  function mapKey(k) {
    var s = String(k);
    if (s === SHARED) return KEY;
    if (s === SHARED_BARE) return KEY;     // احتياطي: أي نسخة بتكتب الاسم المجرّد
    return k;
  }

  var getItem = proto.getItem, setItem = proto.setItem, removeItem = proto.removeItem, keyOf = proto.key;
  proto.getItem = function (k) { return getItem.call(this, mapKey(k)); };
  proto.setItem = function (k, v) { return setItem.call(this, mapKey(k), v); };
  proto.removeItem = function (k) { return removeItem.call(this, mapKey(k)); };
  // key(i): لو الموضع بيشاور على المفتاح المشترك، بيرجّع اسم المفتاح الخاص.
  // length و clear(): سايبين زي ما هما — التطبيقات المبنية مش بتنادي key() ولا clear()
  // (صفر نداء لـkey في التلات bundles)، وطول التخزين مش بيتقرا في أي قرار.
  // ملاحظة: الشيم بيركب على Storage.prototype فبيمسك sessionStorage كمان، مش localStorage بس.

  proto.key = function (i) { try { var k = keyOf.call(this, i); return k === SHARED ? KEY : k; } catch (e) { return keyOf.call(this, i); } };

  // علامة للفحص: أي تطبيق بيقرا/يكتب على مفتاحه هو
  try { window.__dzAreaKey = KEY; } catch (e) { }
})();
