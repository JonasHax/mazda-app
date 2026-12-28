// Serves the project to this PC only. No packages needed.
const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = 8123;
const TYPES = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml' };
const FOLDERS = ['app', 'simulator', 'cartest', 'phone'];

http.createServer((req, res) => {
  const url = path.posix.normalize(req.url.split('?')[0]);
  if (url === '/') { res.writeHead(302, { Location: '/simulator/' }); return res.end(); }
  const file = path.join(__dirname, url.endsWith('/') ? url + 'index.html' : url);
  const allowed = FOLDERS.some((f) => file.startsWith(path.join(__dirname, f) + path.sep));
  fs.readFile(allowed ? file : '', (err, data) => {
    if (err) { res.writeHead(404); return res.end('Not found'); }
    res.writeHead(200, { 'Content-Type': (TYPES[path.extname(file)] || 'application/octet-stream') + '; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(data);
  });
}).listen(PORT, '127.0.0.1', () => console.log('Open http://localhost:' + PORT));
