'use strict';
// M19: متغير اختبار على سيرفر غير تيست = تحذير في /api/health؛ على التيست أو من غيره = ok. (health.js مش بيحمّل db.js)
const H = require('../health'); const fail = [];
const t = (n, env, want) => { const r = H._checks.testBypassCheck(env).status; if (r !== want) fail.push(n + ': ' + r + ' بدل ' + want); };
t('برود + FAST_LOGIN', { DIZIEL_TEST_FAST_LOGIN: '1', DATA_DIR: '/home/u/domains/diziel.app/data' }, 'warn');
t('برود + STEPUP', { DIZIEL_TEST_STEPUP: '1', DATA_DIR: '/home/u/domains/diziel.app/data' }, 'warn');
t('تيست + FAST_LOGIN', { DIZIEL_TEST_FAST_LOGIN: '1', DATA_DIR: '/home/u/domains/test.diziel.app/data' }, 'ok');
t('برود من غير متغيرات', { DATA_DIR: '/home/u/domains/diziel.app/data' }, 'ok');
t('برود + قيمة فاضية', { DIZIEL_TEST_FAST_LOGIN: '', DATA_DIR: '/x/diziel.app' }, 'ok');
if (fail.length) { console.error('FAIL\n' + fail.join('\n')); process.exit(1); } console.log('OK m19 5 cases');
