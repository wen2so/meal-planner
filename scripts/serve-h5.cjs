const http = require('node:http')
const fs = require('node:fs')
const path = require('node:path')
const root = path.resolve(__dirname, '../dist/h5')
const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
}
if (!fs.existsSync(path.join(root, 'index.html'))) throw new Error('请先运行 npm run build:h5')
http
  .createServer((request, response) => {
    try {
      const pathname = decodeURIComponent(new URL(request.url, 'http://127.0.0.1').pathname),
        file = path.resolve(root, '.' + (pathname === '/' ? '/index.html' : pathname))
      if (!file.startsWith(root + path.sep)) {
        response.writeHead(403)
        return response.end()
      }
      const stat = fs.statSync(file)
      if (!stat.isFile()) throw new Error('not a file')
      response.writeHead(200, {
        'Content-Type': types[path.extname(file)] || 'application/octet-stream',
        'Cache-Control': 'no-store',
      })
      fs.createReadStream(file).pipe(response)
    } catch {
      response.writeHead(404)
      response.end('Not found')
    }
  })
  .listen(10087, '127.0.0.1', () => console.log('Built H5 server is ready on port 10087'))
