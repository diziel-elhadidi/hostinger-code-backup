'use strict';
// IN-PROCESS-CALL (٢٩ ديسمبر ٢٠٢٦، أمر main): نفس فكرة هارنس _evharness — server.emit('request')
//   بدل ما التيست يفتح بورت ويعمل connect. البورت ممنوع في بعض الصناديق (ECONNREFUSED)،
//   والفحص لازم يفضل تأكيد حقيقي مش skip.
const { EventEmitter } = require('node:events');
module.exports = function mkcall(server) {
  return function call(method, url, opt) {
    opt = opt || {};
    return new Promise((resolve) => {
      const req = new EventEmitter();
      req.method = method; req.url = url;
      req.headers = Object.assign({ 'content-type': 'application/json', 'x-requested-with': 'app' }, opt.headers || {});
      if (opt.cookie) req.headers.cookie = opt.cookie;
      req.socket = { remoteAddress: opt.ip || process.env.DZ_TEST_IP || '127.0.0.1' };
      req.destroy = () => { };
      let done = false;
      const finish = (v) => { if (!done) { done = true; resolve(v); } };
      const res = new EventEmitter();
      Object.assign(res, {
        status: 0, statusCode: 200, headers: {}, body: '', finished: false,
        setHeader(k, v) { this.headers[k] = v; },
        getHeader(k) { return this.headers[k]; },
        getHeaders() { return this.headers; },
        removeHeader(k) { delete this.headers[k]; },
        writeHead(s, h) { this.status = s; this.statusCode = s; if (h) Object.assign(this.headers, h); },
        write(b) { this.body += String(b || ''); return true; },
        flushHeaders() { },
        destroy() { },
        end(b) {
          if (b) this.body += String(b); this.finished = true;
          const s = this.status || this.statusCode || 200; this.status = s;
          let j = null; try { j = JSON.parse(this.body); } catch (e) { }
          finish({ status: s, headers: this.headers, json: j, body: this.body });
        }
      });
      server.emit('request', req, res);
      setTimeout(() => {
        if (opt.body !== undefined) req.emit('data', Buffer.from(JSON.stringify(opt.body)));
        req.emit('end');
      }, 25);
    });
  };
};
