const http = require('http');
const td = require('./tiledark.js');
const srv = http.createServer((req, res) => { if (!td.tryServe(req, res)) { res.writeHead(404); res.end('x'); } });
const get = (p) => new Promise((r) => { const t0 = Date.now(); http.get('http://127.0.0.1:8801' + p, (res) => { let n = 0; res.on('data', c => n += c.length); res.on('end', () => r({ code: res.statusCode, bytes: n, ms: Date.now() - t0, cache: res.headers['x-tile-cache'] || '-', cc: res.headers['cache-control'] || '-' })); }).on('error', e => r({ code: 'ERR', msg: e.message })); });
srv.listen(8801, '127.0.0.1', async () => {
  for (const t of ['12/2403/1689', '12/2403/1690', '12/2404/1689', '13/4806/3378']) {
    console.log('MISS?', t, JSON.stringify(await get('/tiles/dark/' + t + '.png')));
  }
  for (const t of ['12/2403/1689', '12/2404/1689']) {
    console.log('REPEAT', t, JSON.stringify(await get('/tiles/dark/' + t + '.png')));
  }
  console.log('BADZ', JSON.stringify(await get('/tiles/dark/2/1/1.png')));
  srv.close(); process.exit(0);
});
