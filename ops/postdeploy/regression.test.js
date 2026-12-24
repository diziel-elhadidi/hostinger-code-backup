'use strict';
// test/regression.test.js — غلاف لبند ١٣٢: بيشغّل test/regression.js جوه test/run-all.js
const { run } = require('../../test/regression');
run().then((bad) => process.exit(bad ? 1 : 0)).catch((e) => { console.error('REGRESSION CRASH', e); process.exit(2); });
