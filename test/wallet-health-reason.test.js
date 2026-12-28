'use strict';
// test/wallet-health-reason.test.js — /api/health بيقول سبب وقوف المحفظة للأدمن بس (أمر ٢٨ ديسمبر ٢٠٢٦)
//   القاعدة: العامة تشوف wallet: up|down بس · الأدمن بيشوف wallet_error (سبب التثبيت) ·
//   المحفظة اللي مابتتحمّلش أصلًا (require بيرمي) بتطلع down بسبب واضح.
//   node test/wallet-health-reason.test.js
const Module = require('module');
const origLoad = Module._load;
let stub = { health: () => ({ ok: true, installed: true, error: null }) };
Module._load = function (request) {
  if (request === './wallet') {
    if (stub && stub.__throws) { const e = new Error(stub.__throws); throw e; }
    return stub;
  }
  return origLoad.apply(this, arguments);
};
const H = require('../health');

let pass = 0, fail = 0;
const ok = (c, m) => { c ? (pass++, console.log('OK   ' + m)) : (fail++, console.log('FAIL ' + m)); };

// ١) المحفظة شغالة ⇒ up ومفيش wallet_error لأي حد
stub = { health: () => ({ ok: true, installed: true, error: null }) };
let a = H.walletPublic(H.walletState(), false);
let b = H.walletPublic(H.walletState(), true);
ok(a.wallet === 'up' && !('wallet_error' in a), 'محفظة شغالة ⇒ العامة تشوف up ومفيش wallet_error');
ok(b.wallet === 'up' && !('wallet_error' in b), 'محفظة شغالة ⇒ الأدمن كمان مفيش wallet_error');

// ٢) المحفظة واقفة بسبب تثبيت ⇒ الأدمن يشوف السبب بالحرف
stub = { health: () => ({ ok: false, installed: false, error: "SQLITE_ERROR: no such column: reversal_of" }) };
a = H.walletPublic(H.walletState(), false);
b = H.walletPublic(H.walletState(), true);
ok(a.wallet === 'down' && !('wallet_error' in a), 'محفظة واقفة ⇒ العامة تشوف down بس (مفيش تفاصيل للعامة)');
ok(b.wallet === 'down' && b.wallet_error === 'SQLITE_ERROR: no such column: reversal_of', 'الأدمن بيشوف سبب التثبيت بالحرف');

// ٣) سبب فاضي + متغير البيئة من schemafix ⇒ السبب ييجي من البيئة
stub = { health: () => ({ ok: false, installed: false, error: null }) };
process.env.WALLET_INSTALL_ERROR = 'INSTALL_FAILED: unique constraint';
b = H.walletPublic(H.walletState(), true);
ok(b.wallet === 'down' && b.wallet_error === 'INSTALL_FAILED: unique constraint', 'سبب ناقص من health() ⇒ الأدمن بيشوف WALLET_INSTALL_ERROR');
delete process.env.WALLET_INSTALL_ERROR;

// ٤) المحفظة مابتتحمّلش أصلًا (require بيرمي) ⇒ down بسبب مفهوم
stub = { __throws: "Cannot find module './wallet'" };
const st = H.walletState();
ok(st.state === 'down' && /require/.test(String(st.error)) && /Cannot find module/.test(String(st.error)), 'وحدة المحفظة مش موجودة ⇒ down وسببها require + رسالة الموديول');
b = H.walletPublic(st, true);
ok(b.wallet === 'down' && /Cannot find module/.test(b.wallet_error), 'ونفس السبب بيوصل للأدمن');

// ٥) السبب الطويل بيتقص عند ٣٠٠ حرف (مش بيبوّظ الرد)
stub = { health: () => ({ ok: false, installed: false, error: 'x'.repeat(900) }) };
b = H.walletPublic(H.walletState(), true);
ok(b.wallet_error.length === 300, 'السبب بيتقص عند ٣٠٠ حرف (' + b.wallet_error.length + ')');

// ٦) الحالة بتتحسب من health() نفسها كل مرة — مش مخزّنة
stub = { health: () => ({ ok: true, installed: true, error: null }) };
const first = H.walletState().state;
stub = { health: () => ({ ok: false, installed: false, error: 'boom' }) };
const second = H.walletState().state;
ok(first === 'up' && second === 'down', 'الحالة بتتقرا من health() كل نداء (up ⇒ down) مش ذكرى');

console.log('\n' + (fail ? 'FAILED ' + fail + ' / ' + (pass + fail) : 'OK ' + pass + '/' + pass));
process.exit(fail ? 1 : 0);
