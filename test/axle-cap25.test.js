'use strict';
// بند ٤٧ (قرار وزير النقل ٩٠٧/٢٠٢٦): ٥٪ سماح مجاني · غرامة ٣٥ للطن · سقف ٢٥٪ وبعده منع
require('./_harness').prepare('axle25');
const AX = require('../axleload');
let fails = 0; const ok = (c, m, got) => { console.log((c ? '✓ ' : '✗ ') + m + (c ? '' : ' — ' + JSON.stringify(got))); if (!c) fails++; };
const band = (w) => AX.assess(w, 40000);
ok(band(42000).band === 'grace' && band(42000).fee_egp === 0, '٥٪ مجانًا', band(42000));
ok(band(44000).band === 'fine' && band(44000).fee_egp === 140, '١٠٪: ٤ طن × ٣٥', band(44000));
ok(band(50000).band === 'fine', '٢٥٪ بالظبط لسه بغرامة', band(50000).band);
ok(band(50100).band === 'block' && band(50100).fee_egp === 0, 'فوق ٢٥٪ منع', band(50100));
ok(band(52000).band === 'block' && band(52000).block_limit_kg === 50000, '٣٠٪ بقت منع', band(52000));
console.log(fails ? 'FAILED ' + fails : 'OK'); process.exit(fails ? 1 : 0);
