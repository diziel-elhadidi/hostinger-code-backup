'use strict';
// UJ-MONEY-02: تعريف واحد بس لجدول client_credits في كود المنتج.
const N = require('./_named')('UJ-MONEY-02');
const defs = N.fs.readdirSync(N.ROOT).filter((f) => f.endsWith('.js')).filter((f) => /CREATE TABLE (IF NOT EXISTS )?client_credits\s*\(/.test(N.read(f)));
N.ok(defs.length === 1, 'CREATE TABLE client_credits في ملف واحد', defs.join(' · '));
N.done();
