'use strict';
const fs = require('fs');
let s = fs.readFileSync('docacl.js', 'utf8');
const OLD = "{ timeout: 20000, stdio: 'pipe' });";
const NEW = "{ timeout: 20000, stdio: 'pipe', env: Object.assign({}, process.env, { PYTHONPATH: require('node:path').join(__dirname, 'pylibs') }) });";
if (s.split(OLD).length !== 2) { console.error('STOP: execFileSync opts غير موجودين مرة واحدة'); process.exit(3); }
fs.writeFileSync('docacl.js', s.replace(OLD, NEW));
console.log('OK: PYTHONPATH=pylibs للطفل');
