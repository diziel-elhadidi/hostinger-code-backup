'use strict';
// test/roles-allows.test.js — roles.allows (H12): قرار الصلاحية النقي.
// 2026-01-01 (قرار main): فحص POST /offers/:id/installment-decision اتشال — الراوت نفسه اتشال
// (server.js:4578)؛ المتبقي بيغطي roles.allows النقية.
// التشغيل: node test/roles-allows.test.js
const H = require('./_evharness').boot('rolesallows');
const R = require('../roles');
const M = require('../meta');

const safe = (fn) => { try { return fn(); } catch (e) { return 'THROW: ' + e.message; } };
H.ok('roles.allows متصدّرة', typeof R.allows === 'function');
H.ok('gateRole و gateOn موجودين (اللي allows بيعتمد عليهم)', typeof R.gateRole === 'function' && typeof R.gateOn === 'function');
H.ok('admin عنده update على offers', safe(() => R.allows({ role: 'admin', id: 1, username: 'a' }, M.entities.offers, 'update')) === true);
H.ok('sales عنده update على offers', safe(() => R.allows({ role: 'sales', id: 2, username: 's' }, M.entities.offers, 'update')) === true);
H.ok('driver مالوش update على offers', safe(() => R.allows({ role: 'driver', id: 3, username: 'd' }, M.entities.offers, 'update')) === false);
H.ok('كيان مش معروف ما يفتحش', safe(() => R.allows({ role: 'admin', id: 1 }, null, 'update')) === false);
H.done();
