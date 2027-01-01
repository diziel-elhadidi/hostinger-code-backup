'use strict';
// ============================================================================
// test/logout-kills-session.test.js — أمر-١٩٣/٢ (محمد، ٢٣ ديسمبر ٢٠٢٦)
//
// /logout لازم يقفل الجلسة فعلًا: بعض الصفوف في sessions متخزنة **هاش** (newSession بيكتب
// D.th(tok)) وبعضها القديم **خام**. المسح بالهاش بس أو بالخام بس بيسيب صف شغال.
// القاعدة (نفس vaultgate.js:96): DELETE … WHERE token IN (الخام، الهاش).
//   node test/logout-kills-session.test.js
// ============================================================================
const fs = require('node:fs'), path = require('node:path');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('✓ ' + l); } };
const SRC = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');

const at = SRC.indexOf("if (p[0] === 'logout' && method === 'POST')");
const seg = at >= 0 ? SRC.slice(at, at + 1800) : '';
ok(!!seg, 'لقيت بلوك /logout في server.js', at);

// ١) بيمسح بالخام والهاش الاتنين
ok(/const keys = \[\]/.test(seg), 'بيبني قايمة مفاتيح (خام + هاش)');
ok(/keys\.push\(String\(t\)\)/.test(seg), 'بيضيف التوكن الخام زي ما هو');
ok(/D\.th\(t\)/.test(seg) && /keys\.push\(h\)/.test(seg), 'وبيضيف الهاش كمان (D.th)');
ok(/DELETE FROM sessions WHERE token IN \(/.test(seg), 'والمسح بـIN على القايمة');

// ٢) القراءة المزدوجة زي vaultgate
const VG = fs.readFileSync(path.join(__dirname, '..', 'vaultgate.js'), 'utf8');
ok(/DELETE FROM vault_gate_sessions WHERE token IN \(\?,\?\)/.test(VG), 'نفس قاعدة vaultgate.js:96 (IN (الخام، الهاش))');

// ٣) قرار main (٢٥ ديسمبر ٢٠٢٦): الخروج ما بيلغيش توكنات التحديث (auth_tokens).
// توكن التحديث مستقل عن صف الجلسة (جدول لوحده، لكل جهاز، ٦٠ يوم) وبيستخدمه التطبيق،
// فإلغاؤه من متصفح واحد بيقطع تكامل شغال. بند ٤٧٩ بيتطبق في endSessions.
ok(!/authtok'\)\.revokeAll/.test(seg), 'الخروج ما بيلغيش توكنات التحديث (قرار ٢٥ ديسمبر)');
ok(/DELETE FROM sessions WHERE user_id=\?/.test(seg), 'وبيقفل كل جلسات الحساب (مش المتصفح ده بس)');
const AT = fs.readFileSync(path.join(__dirname, '..', 'authtok.js'), 'utf8');
ok(/function endSessions[\s\S]{0,300}revokeAll\(userId\)/.test(AT), 'وإلغاء التوكنات لسه موجود في endSessions');

console.log('\nLOGOUT-KILLS-SESSION: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
