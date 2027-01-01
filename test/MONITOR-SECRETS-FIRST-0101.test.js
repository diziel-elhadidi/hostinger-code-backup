'use strict';
// ============================================================================
// test/MONITOR-SECRETS-FIRST-0101.test.js — MONITOR-SECRETS-FIRST (١ يناير ٢٠٢٧)
//   القرار: MONITOR_TELEGRAM_TOKEN و MONITOR_CHAT_ID يتقروا من خزنة الأسرار الأول،
//   و process.env احتياطي بس. الاختبار بيحط قيمة في الخزنة وقيمة مختلفة في env
//   ويثبت إن اللي بيفوز هو الخزنة — وده اللي بيمنع توكن يتوه في env على سيرفر تاني.
//   التشغيل: node test/MONITOR-SECRETS-FIRST-0101.test.js
// ============================================================================
const path = require('node:path');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 200) : '')); } };

process.env.MONITOR_TELEGRAM_TOKEN = 'env-token-SHOULD-LOSE';
process.env.MONITOR_CHAT_ID = '-100999';

const D = require('../db');
const SEC = require('../secrets');
const TG = require('../monitor/tg');

// ١) الخزنة فاضية → env بيفوز (الاحتياطي شغال)
try { D.db.prepare("DELETE FROM settings WHERE k IN ('MONITOR_TELEGRAM_TOKEN','MONITOR_CHAT_ID')").run(); } catch (e) {}
let t = TG.target();
ok(t.token === 'env-token-SHOULD-LOSE', 'من غير خزنة: التوكن من env (احتياطي)', t.token);
ok(t.chat === '-100999', 'من غير خزنة: الشات من env', t.chat);
ok(TG.missing().length === 0, 'من غير خزنة: missing() فاضية لأن env مكمّل');

// ٢) الخزنة فيها القيمتين → الخزنة بتفوز على env
SEC.set('MONITOR_TELEGRAM_TOKEN', 'vault-token-WINS', { actor: 'test' });
SEC.set('MONITOR_CHAT_ID', '-1006051479171', { actor: 'test' });
t = TG.target();
ok(t.token === 'vault-token-WINS', 'الخزنة بتفوز على env للتوكن', t.token);
ok(t.chat === '-1006051479171', 'الخزنة بتفوز على env للشات', t.chat);

// ٣) env فاضي تمامًا وبس الخزنة → التنبيهات مضبوطة (ده السيناريو اللي كان بيوقع)
const T2 = TG.target({});
ok(T2.token === 'vault-token-WINS' && T2.chat === '-1006051479171', 'من غير env خالص: الإعداد جاي من الخزنة', JSON.stringify(T2));
ok(TG.missing({}).length === 0, 'missing({}) فاضية والتنبيهات مش هتتقفل');

// ٤) الخزنة اتشالت → env الفاضي بيرجّع النقص صريح (مش صمت)
try { D.db.prepare("DELETE FROM settings WHERE k IN ('MONITOR_TELEGRAM_TOKEN','MONITOR_CHAT_ID')").run(); } catch (e) {}
const m = TG.missing({});
ok(m.includes('MONITOR_TELEGRAM_TOKEN') && m.includes('MONITOR_CHAT_ID'), 'من غير الاتنين: النقص بيتقال بالاسم', m.join(','));

// ٥) الاسم القديم مالوش علاقة
const T3 = TG.target({ TELEGRAM_BOT_TOKEN: 'supplier-bot-token', ADMIN_CHAT_ID: '123' });
ok(T3.token === '' && T3.chat === '', 'TELEGRAM_BOT_TOKEN مش بديل للمراقبة', JSON.stringify(T3));

console.log('\nMONITOR-SECRETS-FIRST-0101: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
