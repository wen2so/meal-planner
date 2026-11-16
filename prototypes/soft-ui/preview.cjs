(function preview(){
const http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const server=http.createServer((req,res)=>{const url=new URL(req.url,'http://127.0.0.1');if(url.pathname==='/'||url.pathname==='/index.html'){res.setHeader('Content-Type','text/html; charset=utf-8');res.setHeader('Cache-Control','no-store');res.end(fs.readFileSync(path.join(__dirname,'index.html')));}else if(url.pathname==='/favicon.ico'){res.writeHead(204);res.end();}else{res.writeHead(404);res.end('Not found');}});
server.listen(4177,'127.0.0.1',()=>console.log('Local: http://127.0.0.1:4177/'));
process.on('SIGINT',()=>server.close(()=>process.exit(0)));
})();
