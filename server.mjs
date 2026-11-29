import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {loadReplays} from './replays.mjs';
const [html,reports]=await Promise.all([readFile(new URL('./index.html',import.meta.url)),loadReplays({allowMock:true})]);
const server=createServer((req,res)=>{
  res.setHeader('Cache-Control','no-store');
  res.setHeader('Content-Security-Policy',"default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'");
  const url=new URL(req.url,'http://127.0.0.1'); if(req.method!=='GET'){res.writeHead(405).end();return;}
  if(url.pathname==='/'){res.writeHead(200,{'content-type':'text/html; charset=utf-8'}).end(html);return;}
  if(url.pathname==='/audit'&&Object.hasOwn(reports,url.searchParams.get('mode'))){
    res.writeHead(200,{'content-type':'application/json; charset=utf-8'}).end(JSON.stringify(reports[url.searchParams.get('mode')]));return;
  }
  res.writeHead(404).end();
});
server.listen(Number(process.env.PORT||3417),'127.0.0.1');
