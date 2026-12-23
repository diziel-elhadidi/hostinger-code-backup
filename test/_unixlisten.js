'use strict';
// البوكس ده مافيهوش loopback (كل عملية في نطاق شبكة لوحدها، /proc/net/tcp فاضي)،
// فالسيرفر اللي بيسمع على TCP مش بيتوصل. الاختبارات اللي محتاجة تضرب HTTP
// بتستعمل ده عشان تحوّل listen لـunix socket: DZ_TEST_SOCKET=/tmp/x.sock
const http = require('http');
const orig = http.Server.prototype.listen;
http.Server.prototype.listen = function (...args) {
  const sock = process.env.DZ_TEST_SOCKET;
  if (!sock) return orig.apply(this, args);
  const cbs = args.filter((a) => typeof a === 'function');
  return orig.call(this, sock, ...cbs);
};
