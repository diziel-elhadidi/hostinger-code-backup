'use strict';
const fs = require('fs');
let s = fs.readFileSync('docacl.js', 'utf8');
const OLD = "  const tmpOut = px.join(os.tmpdir(), 'marked-' + requestId + '-' + Date.now() + '.png');";
const NEW = "  const tmpOut = px.join(D.DATA_DIR, 'files', 'marked-' + requestId + '-' + Date.now() + '.png');   // وليس os.tmpdir: Passenger يعطي TMPDIR غير قابل للكتابة";
if (s.split(OLD).length !== 2) { console.error('STOP: tmpOut غير موجود مرة واحدة'); process.exit(3); }
s = s.replace(OLD, NEW);
const OLD2 = "  } catch (e) { try { console.error('docmark fail: ' + String(e.message).slice(0, 200)); } catch {} }";
const NEW2 = "  } catch (e) { try { console.error('docmark fail: ' + String(e.message).slice(0, 120) + ' | ' + String((e.stderr || '')).slice(0, 300)); } catch {} }";
if (s.split(OLD2).length === 2) s = s.replace(OLD2, NEW2);
fs.writeFileSync('docacl.js', s);
console.log('OK: tmpOut -> DATA_DIR/files + stderr in log');
