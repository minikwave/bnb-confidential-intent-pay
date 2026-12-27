import { mkdir, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { requestPair, estimateOnly, checkTestnet } from './guard.mjs';

// Closed allowlist. No endpoint, token, wallet or key is read from user input.
const near = 'https://1click.chaindefuser.com/v0/';
const rpc = 'https://data-seed-prebsc-1-s1.bnbchain.org:8545';
const heliax = [
  'https://pay.v2.prod.heliax.app/',
  'https://pay.v2.prod.heliax.app/health',
  'https://pay.prod.heliax.app/health',
  'https://galileo.prod.heliax.app/health',
];
const started = new Date().toISOString();
const dir = new URL('../runs/' + started.replace(/[:.]/g, '-') + '/', import.meta.url);
await mkdir(dir, {recursive: true});

async function save(file, value) {
  await writeFile(new URL(file + '.json', dir), JSON.stringify(value, null, 2) + '\n', {flag: 'wx'});
}
function pick(obj, keys) {
  return Object.fromEntries(keys.filter(k => obj?.[k] !== undefined).map(k => [k, obj[k]]));
}
async function read(url, request) {
  if (!(heliax.includes(url) && !request || url === near + 'tokens' && !request ||
      url === near + 'quote' && request?.dry === true ||
      url === rpc && ['eth_chainId','eth_blockNumber'].includes(request?.method))) {
    throw new Error('Unsupported request');
  }
  const event = {utc: new Date().toISOString(), method: request ? 'POST' : 'GET', url,
    headers: request ? {'Content-Type':'application/json'} : {}, request};
  const start = performance.now();
  try {
    const r = await fetch(url, {method:event.method, headers:event.headers, body:JSON.stringify(request),
      credentials:'omit', signal:AbortSignal.timeout(20000), redirect:'error'});
    const bytes = new Uint8Array(await r.arrayBuffer());
    Object.assign(event, {status:r.status, elapsedMs:Math.round(performance.now() - start),
      serverDate:r.headers.get('date'), responseBytes:bytes.length,
      responseSha256:createHash('sha256').update(bytes).digest('hex')});
    const data = bytes.length ? JSON.parse(new TextDecoder().decode(bytes)) : null;
    if (url === near + 'tokens') {
      if (Array.isArray(data)) {
        event.tokenCount = data.length;
        event.response = data.map(t => pick(t, ['assetId','blockchain','symbol','decimals','contractAddress']));
      }
    } else if (url === near + 'quote') {
      event.depositRoutePresent = Boolean(data?.depositAddress || data?.chainDepositAddresses ||
        data?.quote?.depositAddress || data?.quote?.chainDepositAddresses);
      event.response = pick(data, ['timestamp','statusCode','message','error','path']);
      if (data?.quoteRequest) event.response.quoteRequest = pick(data.quoteRequest, Object.keys(request));
      if (data?.quote) event.response.quote = pick(data.quote, ['amountIn','amountOut','amountInFormatted',
        'amountOutFormatted','minAmountIn','minAmountOut','timeEstimate']);
    } else if (url === rpc) {
      event.response = pick(data, ['jsonrpc','id','result']);
    } else {
      event.response = pick(data, ['message','status','version','commit','service','api_version','transactions_enabled']);
    }
  } catch (e) {
    event.error = e.name;
    event.elapsedMs = Math.round(performance.now() - start);
  }
  return event;
}

const backends = await Promise.all(heliax.map(url => read(url)));
await save('heliax', backends);
console.log('Heliax', backends.map(x=>[x.url, x.status, x.response?.status]));
const chain = await read(rpc, {jsonrpc:'2.0',id:1,method:'eth_chainId',params:[]});
const checks = [chain];
if (chain?.response?.result === '0x61') {
  checks.push(await read(rpc, {jsonrpc:'2.0',id:2,method:'eth_blockNumber',params:[]}));
}
await save('bsc-testnet', checks);
console.log('BSC read-only', checks.map(x=>[x.request.method, x.response?.result]));

const tokens = await read(near + 'tokens');
await save('tokens', tokens);
console.log('1Click tokens', tokens.status, tokens.tokenCount);
const [standard, confidential] = requestPair(tokens.response);
const preview = await read(near + 'quote', standard);
await save('quote-standard', preview);
console.log('Standard dry quote', preview.status, preview.response?.quote?.amountOutFormatted);
const gated = await read(near + 'quote', confidential);
await save('quote-basic', gated);
console.log('Basic dry quote', gated.status, gated.response?.message);
console.log('Output under runs/', started.replace(/[:.]/g, '-'));
estimateOnly(preview);
checkTestnet(chain);
if (backends[1].response?.status !== 'ok' || gated.status !== 401 ||
    !/^0x[0-9a-f]+$/i.test(checks[1]?.response?.result)) {
  throw new Error('Live result changed. Review this run before updating the demo.');
}
