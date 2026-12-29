// ٢٩ ديسمبر ٢٠٢٦ (قرار محمد): «دخول بالبصمة» ما يظهرش في شاشة الدخول غير لو الجهاز فعّلها من بياناتي/الأمان.
const fs = require('fs'), path = require('path'), vm = require('vm');
const { JSDOM } = require('jsdom');
const ROOT = path.join(__dirname, '..');
const SRC = fs.readFileSync(path.join(ROOT, 'public', 'passkey.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, n, x) => { if (c) { pass++; console.log('✓ ' + n); } else { fail++; console.log('✗ ' + n + (x !== undefined ? ' — ' + x : '')); } };
const boot = (hash, store) => {
  const dom = new JSDOM('<!doctype html><html><body><div class="login"><input id="u" value="01007776666"><button>متابعة</button></div></body></html>', { url: 'https://dashboard.diziel.app/' + (hash || ''), runScripts: 'outside-only', pretendToBeVisual: true });
  const w = dom.window;
  try { Object.defineProperty(w, 'isSecureContext', { value: true, configurable: true }); } catch (e) { }
  w.PublicKeyCredential = function () { };
  w.fetch = async () => ({ ok: false, status: 401, json: async () => ({}) });
  for (const k of Object.keys(store || {})) w.localStorage.setItem(k, store[k]);
  const ctx = dom.getInternalVMContext();
  vm.runInContext(SRC, ctx, { filename: 'passkey.js' });
  return { dom, w };
};
const run = (w) => { try { w.eval('0'); } catch (e) { } try { w.document.dispatchEvent(new w.Event('DOMContentLoaded')); } catch (e) { } };
(async () => {
  // (١) جهاز ما فعّلش البصمة: مفيش زرار في الدخول
  const a = boot('index.html#login', {});
  await new Promise(r => setTimeout(r, 300));
  ok(!a.w.document.getElementById('pk-login'), '١) من غير تفعيل: مفيش «دخول بالبصمة» في شاشة الدخول');
  // (٢) بعد التفعيل من الإعدادات: الزرار يظهر
  const b = boot('index.html#login', { dz_pk_on: '1' });
  await new Promise(r => setTimeout(r, 300));
  ok(!!b.w.document.getElementById('pk-login'), '٢) بعد التفعيل: الزرار بيظهر في شاشة الدخول');
  // (٣) مفتاح التفعيل مش بره شاشة «بياناتي/الأمان»
  const c = boot('index.html#/dashboard', {});
  await new Promise(r => setTimeout(r, 300));
  ok(!c.w.document.getElementById('pk-reg'), '٣) مفتاح التفعيل مش ظاهر بره #/account');
  // (٤) الكود: العلم بيتشال عند الإلغاء وبيتحط عند التفعيل
  ok(/localStorage\.removeItem\('dz_pk_on'\)/.test(SRC) && /localStorage\.setItem\('dz_pk_on', '1'\)/.test(SRC), '٤) [بنيوي] التفعيل بيحط العلم والإلغاء بيشيله');
  ok(/\/\^#\\\/account\//.test(SRC) || /#\\\/account/.test(SRC), '٥) [بنيوي] المفتاح مربوط بمسار #/account');
  console.log('\n' + pass + ' ناجح · ' + fail + ' فاشل');
  process.exit(fail ? 1 : 0);
})();
