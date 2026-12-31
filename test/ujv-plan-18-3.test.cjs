'use strict';
// UJ-PLAN-18.3 — مادة ممنوعة
const { named } = require('./ujv-harness.cjs');
const N = named('UJ-PLAN-18-3');
const { boot, PLAN } = require('./ujplan-harness.cjs');
const { p } = boot();
const threw = (o) => { try { p.create('CL01', Object.assign({}, PLAN, o), 'c'); return null; } catch (e) { return e; } };
N.ok(p.bannedList().length === 7, 'قايمة المواد الممنوعة الافتراضية ٧', p.bannedList().length);
const e1 = threw({ cargo: 'بنزين ٩٢' });
N.ok(!!e1 && e1.status === 400 && /ممنوعة/.test(e1.message), 'بنزين بيترفض', e1 && e1.message);
N.ok(!!threw({ cargo_type: 'أسطوانات غاز' }), 'أسطوانات غاز بتترفض', true);
N.ok(!!threw({ cargo: 'سولار' }), 'كلمة جوه الأقواس (سولار) بتتمسك', true);
N.ok(threw({ cargo: 'سيراميك' }) === null, 'بضاعة عادية بتعدي', true);
const custom = boot({ settings: { lists: { truck_types: ['جامبو'] }, banned_materials: ['أسبستوس'] } });
let ce = null; try { custom.p.create('CL01', Object.assign({}, PLAN, { cargo: 'أسبستوس' }), 'c'); } catch (e) { ce = e; }
N.ok(!!ce && custom.p.bannedList().length === 1, 'القايمة بتتقرا من الإعدادات', custom.p.bannedList());
N.done();
