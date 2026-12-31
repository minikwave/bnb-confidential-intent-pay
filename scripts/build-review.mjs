import {inspectQuote} from './pool-router.mjs';
import {inspectBoundary} from './pool-boundary.mjs';
import assert from 'node:assert/strict';
import {reviewPartner} from './check-near-partner.mjs';
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const read = name => JSON.parse(readFileSync(new URL('../evidence/' + name + '.json', import.meta.url)));
const scenario = (label, steps, verdict, why, measure) => ({label, steps, verdict, why, measure});
export function buildCases(load = read) {
  const a = load('anomapay-route'), sdk = load('anomapay-transfer');
  const tokens = a.tokens, route = a.route, c = a.contracts;
  assert.equal(a.chainId, 56);
  assert.equal(a.configuration.status, 200);
  assert.ok(route.checksPassed && route.tokenMatches && route.recipientMatches && route.receiptMatches);
  assert.equal(route.verdict, 'HOLD');
  assert.equal(route.amountAtomic, sdk.exact.inputAtomic);
  assert.equal(route.amountAtomic, '1000000000000000000');
  assert.ok(!a.submitted && !a.fundsMoved && !sdk.submitted && !sdk.fundsMoved);
  assert.equal(c.protocolAdapter.paused, false);
  for (const contract of [c.erc20Forwarder, c.genericCallForwarder]) {
    assert.ok(contract.adapterMatches && contract.logicMatches);
    assert.equal(contract.adapter.toLowerCase(), c.protocolAdapter.address.toLowerCase());
  }
  const token = tokens.USDC;
  assert.equal(token.decimals, 18);
  const one = BigInt(route.amountAtomic);
  const pay = (label, r, expected) => {
    assert.equal(r.payeeAtomic, expected);
    assert.equal(BigInt(r.payeeAtomic) + BigInt(r.changeAtomic), one);
    assert.equal(r.recipientFieldsMatch, true);
    const change = BigInt(r.changeAtomic) > 0n;
    return scenario(label, [
      ['BSC contract check', 'At block ' + a.blockNumber + ', both forwarders pointed to adapter v' + c.protocolAdapter.version + '. The adapter was active.'],
      ['Match the request', 'The sample recipient, USDC contract and ' + token.decimals + '-decimal amount matched the stored invoice.'],
      [change ? 'Try a smaller payment' : 'Prepare the full amount', change
        ? 'A separate SDK example prepares 0.75 USDC for the payee and returns 0.25 to the sender.'
        : 'The SDK prepared one recipient output and no change from a synthetic 1 USDC input.']
    ],'Keep it open',change ? 'This would leave 0.25 USDC of the invoice unpaid even if it settled. Neither example moved money.'
      : 'The setup checks passed. We have no evidence the payee received funds. Wait for settlement before releasing the work.',
      change ? '0.75 to payee + 0.25 change' : '1 USDC prepared · 0 sent');
  };
  assert.equal(sdk.rejected.overByOneAtomic, true);
  const login = load('near-session').runs, publicQuote = load('near-dry').probes[0];
  assert.equal(login.length,2);
  for (const entry of login) {
    assert.equal(entry.identity.status, 201);
    assert.equal(entry.identity.partnerKeyUsed, false);
    assert.equal(entry.observations[0].http,401);
    assert.equal(entry.observations[0].verdict,'HOLD');
    assert.equal(entry.observations.length,1);
  }
  assert.equal(publicQuote.status,201);
  assert.equal(publicQuote.quote.amountOut,'994398');
  const partner = reviewPartner(load);
  const usdc = value => {
    const padded = value.padStart(7,'0');
    return padded.slice(0,-6) + '.' + padded.slice(-6);
  };
  const partnerCase = row => {
    const name = row.level === 'basic' ? 'Basic' : 'Advanced';
    const amount = usdc(row.quote.amountOut);
    return scenario(name,[
      ['Quote 1 USDC','BNB Smart Chain to Arbitrum, using the 1Click partner key only. No user login or signature was needed for this check.'],
      [name + ' · HTTP ' + row.http + ' in ' + row.elapsedMs + ' ms','The response matched the dry request. The estimate was ' + amount + ' USDC with a minimum of ' + usdc(row.quote.minAmountOut) + ' USDC.'],
      ['Keep the invoice open',row.verifiedChecks + ' local receipt checks passed. No deposit address was returned and no swap was started.']
    ],'HOLD · Quote only','This recorded estimate cannot release work or prove payment. The key stays out of the demo.',amount + ' USDC · ' + row.elapsedMs + ' ms');
  };
  const pool = load('privacy-pools-bsc');
  const again = load('privacy-pools-recheck'), identity = load('privacy-pools-asset');
  assert.equal(again.chainId,56);
  assert.ok(BigInt(again.blockNumber) > BigInt(pool.blockNumber));
  assert.equal(again.result.configs.USDC.address.toLowerCase(), token.address.toLowerCase());
  assert.equal(again.result.configs.USDC.enabled,false);
  assert.equal(again.units.preview.amountCheck,'HOLD_BELOW_MINIMUM');
  assert.equal(again.units.preview.underlyingAtomic, '10000000000000000000');
  assert.equal(pool.units.preview.underlyingAtomic, again.units.preview.underlyingAtomic);
  assert.equal(identity.chainId,56);
  assert.equal(identity.to.toLowerCase(),again.result.configs.ppUSDT.address.toLowerCase());
  assert.equal(identity.data,'0x38d52e0f');
  assert.match(identity.value,/^0x0{24}[0-9a-f]{40}$/);
  assert.notEqual('0x' + identity.value.slice(-40),again.result.configs.USDT.address.toLowerCase());
  const router = load('pool-router');
  const price = inspectQuote(router,load('pool-boundary'));
  const edge = inspectBoundary(load('pool-boundary'));
  assert.equal(edge.atInputShares, '10.000000000000000000');
  const format18 = n => n / 10n**18n + '.' + String(n % 10n**18n).padStart(18, '0');
  const belowInputDecimal = format18(BigInt(edge.previewMintInput.replace('.', '')) - 1n);
  // inspectQuote checks the Zap request and independently compares it with the router.
  const zapInput = format18(BigInt(router.reads[13].value));
  assert.equal(zapInput, price.routerQuoteUSDT);
  const blockLabel = value => value.toLocaleString('en-US');
  assert.equal(edge.asset, '0x'+identity.value.slice(-40));
  assert.equal(edge.reserve, again.result.configs.USDT.address.toLowerCase());
  assert.ok(BigInt(edge.block)>BigInt(identity.blockNumber));
  assert.equal(pool.result.configs.USDC.enabled, false);
  assert.equal(pool.result.configs.USDC.address.toLowerCase(), token.address.toLowerCase());
  assert.equal(pool.units.preview.amountCheck,'HOLD_BELOW_MINIMUM');
  assert.equal(pool.units.boundaries.ppUSDT.exact.amount, '10');
  return [
    {id:'pay', label:'AnomaPay', question:'Does a valid setup mean I was paid?',
      files:[['BSC contracts','anomapay-route'],['SDK outputs','anomapay-transfer']],
      boundary:'BSC contract reads and a local SDK example with a separate synthetic payee. Matching fields do not prove identity or settlement.',
      cases:[pay('Full amount',sdk.exact,'1000000000000000000'),
        pay('Return change',sdk.withChange,'750000000000000000'),
        scenario('Add 1 base unit',[
          ['Start with 1 USDC', 'The synthetic input holds 1,000,000,000,000,000,000 base units.'],
          ['Raise the request', 'Adding a single unit asks for 1.000000000000000001 USDC.'],
          ['Check the SDK response','The SDK rejected the request before a transfer could be prepared.']
        ],'Amount rejected','The request exceeds the input. The invoice stays open and the payee receives nothing.','1 base unit over budget')]},
    {id:'near',label:'NEAR quotes',question:'Did the private route return a price?',
      files:[['Partner quotes','near-partner-only'],['User sessions','near-session'],['Public comparison','near-dry']],
      boundary:'Recorded on 30–31 Dec 2026 UTC. The partner quotes are historical. Deposits and payouts would be public on their respective chains.',
      cases:[...partner.observations.map(partnerCase),
      scenario('User only',[
        ['Prove ownership','Two fresh test identities signed empty intents. Both login requests returned HTTP 201.'],
        ['Ask for a basic quote','Both sessions returned HTTP 401 on the basic quote. No partner key was supplied.'],
        ['Stop safely','The adapter stopped before advanced mode. It never switched to a public quote.']
      ],'No private quote','Both user-only logins succeeded, but those sessions produced no private estimate.','2 logins · 0 quotes'),
      scenario('Public control',[
        ['Separate public request','We submitted a dry request for 1 USDC from BSC to Arbitrum using sample addresses.'],
        ['Read the estimate','The public request returned HTTP 201. The estimated output was 0.994398 USDC.'],
        ['Keep the comparison separate','The estimate expired. It cannot replace a private quote or confirm a payment.']
      ],'Estimate only','The public request did not produce a deposit address or trigger a swap.','0.994398 USDC · expired')]},
    {id:'pool',label:'Privacy Pools',question:'Can this invoice enter the pool?',
      files:[['Pool reads','privacy-pools-bsc'],['Recheck','privacy-pools-recheck'],['Share boundary','pool-boundary'],['Router quote','pool-router'],['Vault asset','privacy-pools-asset'],['Token catalog','privacy-pools']],
      boundary:'Historical BSC mainnet reads. These examples leave the 1 USDC invoice unchanged. No approval, conversion or deposit took place.',
      cases:[scenario('Original USDC',[
        ['Keep the invoice asset','The invoice requests BSC USDC. Its exact contract address determines eligibility.'],
        ['Check the entrypoint','Direct USDC deposits were disabled in all four snapshots, most recently at BSC block ' + blockLabel(price.block) + '.'],
        ['Explore a separate asset','Choose Share preview to test a minimum of ten ppUSDT shares, or Router quote to compare two USDT estimates.']
      ],'Deposit blocked','The original invoice stays on HOLD. The app cannot substitute another asset or treat a preview as payment.','USDC · disabled'),
      {...scenario('Share preview',[
        ['Identify the backing','The vault takes an Aave aToken backed by USDT. The 1 USDC invoice stays separate.'],
        ['Preview ten shares','Ten aTokens produced only ' + edge.tenInputShares + ' shares in the preview. The vault quoted a higher input to reach ten.'],
        ['Change one base unit','Compare the two saved inputs above. A single base unit is one quintillionth of an aToken.']
      ],'Preview only','The threshold applies to ppUSDT shares. No deposit or swap ran, and the invoice remains unpaid.','Original invoice · HOLD'),
      anchor:'pool-boundary',block:edge.block,question:'What changes at the ten-share minimum?',
      preview:[
        {label:'One unit below',input:belowInputDecimal,shares:edge.oneAtomicBelowShares,result:'Below minimum'},
        {label:'Quoted input',input:edge.previewMintInput,shares:edge.atInputShares,result:'Minimum reached'}
      ]},
      {...scenario('Router quote',[
        ['Start with the target','This separate example asks for ten ppUSDT shares. Both USDT quotes come from the same BSC block.'],
        ['Account for rounding','The vault preview required ' + price.previewMint + ' aTokens. The Zap added a buffer of ' + price.zapBufferAtomic + ' base units to the quoted input.'],
        ['Keep the invoice open','Direct USDC deposits were still disabled. The app did not approve, convert or deposit any tokens.']
      ],'Estimate only','These historical USDT quotes cannot settle the 1 USDC invoice.','Original invoice · HOLD'),
      anchor:'pool-router',block:price.block,question:'Do Router and Zap agree on ten shares?',
      quotes:[['Router',price.routerQuoteUSDT],['Zap',zapInput]]}]}
  ];
}

export const serialize = cases => '// Generated by scripts/build-review.mjs from public evidence.\nconst reviewCases = ' +
  JSON.stringify(cases, null, 2) + ';\n';

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url)
  writeFileSync(new URL('../review/cases.js', import.meta.url), serialize(buildCases()));
