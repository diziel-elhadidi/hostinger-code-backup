'use strict';
const assert = require('node:assert');
const G = require('../retentiongate');
let pass = 0, fail = 0;
const t = (name, fn) => { try { fn(); pass++; console.log('ok  ' + name); } catch (e) { fail++; console.log('FAIL ' + name + ' → ' + e.message); } };

t('مفيش إعدادات = مقفول', () => assert.strictEqual(G.enforceOn(undefined), false));
t('null = مقفول', () => assert.strictEqual(G.enforceOn(null), false));
t('مفيش المفتاح = مقفول', () => assert.strictEqual(G.enforceOn({}), false));
t('off = مقفول', () => assert.strictEqual(G.enforceOn({ retention_enforce: 'off' }), false));
t('dry = مقفول', () => assert.strictEqual(G.enforceOn({ retention_enforce: 'dry' }), false));
t('سلسلة فاضية = مقفول', () => assert.strictEqual(G.enforceOn({ retention_enforce: '' }), false));
t('رقم 0 = مقفول', () => assert.strictEqual(G.enforceOn({ retention_enforce: 0 }), false));
t('on = مفتوح', () => assert.strictEqual(G.enforceOn({ retention_enforce: 'on' }), true));
t('ON بحروف كبيرة = مفتوح', () => assert.strictEqual(G.enforceOn({ retention_enforce: 'ON' }), true));
t(' on  بمسافات = مفتوح', () => assert.strictEqual(G.enforceOn({ retention_enforce: ' on ' }), true));
t('قيمة غريبة = مقفول (fail-safe)', () => assert.strictEqual(G.enforceOn({ retention_enforce: 'yes-please' }), false));
t('ملخص بيعرض الخمس قواعد', () => {
  const s = G.summarize({ accounts: 3, persons: 0, docs: 12, signups: 1, corr: [{}, {}] });
  assert.strictEqual(s.length, 5);
  assert.ok(s[0].endsWith(': 3'));
  assert.ok(s[4].endsWith(': 2'));
});
t('ملخص بيتخطى القواعد الغايبة', () => assert.strictEqual(G.summarize({ accounts: 1 }).length, 1));
t('ملخص بقيم فاضية = أصفار', () => assert.ok(G.summarize({ accounts: null }).length === 0));
console.log('\n' + pass + ' pass · ' + fail + ' fail');
process.exit(fail ? 1 : 0);
