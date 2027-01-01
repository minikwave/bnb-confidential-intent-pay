import {createServer} from 'node:http';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {evaluate,Stop,partnerConfig} from './engine.mjs';
const assets=new Map([['/',['index.html','text/html']],['/style.css',['style.css','text/css']],['/app.js',['app.js','text/javascript']]]);
assets.set('/evidence/paired.json',['evidence/paired.json','application/json']);
export function server(config={}) {
  let busy=false,last=-Infinity;
  return createServer({requestTimeout:18000,headersTimeout:8000},async(req,res)=>{
    const reply=(status,value,type='application/json')=>{
      res.writeHead(status,{'Content-Type':type+'; charset=utf-8','Cache-Control':'no-store','Referrer-Policy':'no-referrer',
        'Content-Security-Policy':"default-src 'self'; object-src 'none'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'; img-src 'self' data:",
        'X-Content-Type-Options':'nosniff'});
      res.end(type==='application/json'?JSON.stringify(value):value);
    };
    const host='127.0.0.1:'+req.socket.localPort;
    if(req.headers.host!==host||req.headers.origin&&req.headers.origin!=='http://'+host)return reply(403,{error:'LOCAL_ONLY'});
    if(req.method==='GET'&&assets.has(req.url)){
      const [name,type]=assets.get(req.url);
      return reply(200,readFileSync(new URL(name,import.meta.url)),type);
    }
    if(req.method==='GET'&&req.url==='/api/config')return reply(200,{enabled:Boolean(config.key)});
    if(req.url!=='/api/quote')return reply(404,{error:'NOT_FOUND'});
    if(req.method!=='POST'||req.headers['x-veil']!=='1'||req.headers['content-type']!=='application/json'||req.headers.origin!=='http://'+host)return reply(403,{error:'LOCAL_ONLY'});
    try{
      let text='';req.setEncoding('utf8');
      for await(const chunk of req){text+=chunk;if(text.length>1024)throw new Stop('INVALID_INPUT',413)}
      let input;
      try{input=JSON.parse(text)}catch{throw new Stop('INVALID_INPUT',400)}
      if(input?.source!=='fresh')return reply(200,await evaluate(input));
      if(busy||Date.now()-last<1000)throw new Stop('RATE_LIMIT',429);
      busy=true;last=Date.now();
      try{return reply(200,await evaluate(input,config))}finally{busy=false}
    } catch(e){if(e instanceof Stop)return reply(e.status,{error:e.message});reply(502,{error:'UNAVAILABLE'})}
  });
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const port=Number(process.env.VEIL_PORT||18757);
  if(!Number.isInteger(port)||port<1024||port>65535)throw Error('Choose a valid VEIL_PORT');
  server(partnerConfig()).listen(port,'127.0.0.1',()=>console.log('Veil Invoice  http://127.0.0.1:'+port+'/'));
}
