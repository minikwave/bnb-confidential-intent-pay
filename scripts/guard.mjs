import assert from 'node:assert/strict';

export const origin = 'nep141:bnb-0x55d398326f99059ff775485246999027b3197955.omdep.near';
export const destination = 'nep141:eth-0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48.omft.near';

export function requestPair(tokens, clock = Date.now()) {
  assert.ok(Array.isArray(tokens), 'Missing token list');
  for (const [assetId, blockchain, symbol, decimals] of [
    [origin, 'bsc', 'USDT', 18], [destination, 'eth', 'USDC', 6]
  ]) {
    const found = tokens.filter(t => t.assetId === assetId);
    assert.ok(found.length === 1 && found[0].blockchain === blockchain &&
      found[0].symbol === symbol && found[0].decimals === decimals, 'Missing or mismatched asset');
  }
  const quote = Object.freeze({
    dry: true, swapType: 'EXACT_INPUT', slippageTolerance: 100,
    originAsset: origin, depositType: 'ORIGIN_CHAIN', destinationAsset: destination,
    amount: (100n * 10n ** 18n).toString(), recipientType: 'DESTINATION_CHAIN',
    refundType: 'ORIGIN_CHAIN', deadline: new Date(clock + 600000).toISOString(),
    // Synthetic addresses for API validation only. Never fund them.
    recipient: '0x' + '1'.repeat(40), refundTo: '0x' + '2'.repeat(40),
  });
  return [quote, Object.freeze({...quote, confidentiality: 'basic'})];
}

export function estimateOnly(record) {
  const body = record.request;
  const response = record.response;
  const quote = response?.quote;
  assert.ok(record.status === 201 && body.dry === true && response?.quoteRequest?.dry === true,
    'A dry estimate is required');
  assert.ok(body.confidentiality === undefined && body.originAsset === origin && body.destinationAsset === destination &&
    body.amount === '100000000000000000000' && body.swapType === 'EXACT_INPUT', 'Route mismatch');
  for (const k of [...Object.keys(body), 'confidentiality']) {
    assert.ok(body[k] === response.quoteRequest[k], 'Quote request mismatch');
  }
  assert.ok(quote && !quote.depositAddress && !quote.chainDepositAddresses &&
    !response.depositAddress && !response.chainDepositAddresses && !record.depositRoutePresent,
    'Unexpected deposit instructions');
  assert.ok(quote.amountIn === body.amount && typeof quote.amountOut === 'string' &&
    /^[1-9][0-9]*$/.test(quote.amountOut), 'Unexpected amounts');
  return {input: quote.amountIn, output: quote.amountOut, status: 'estimate-only'};
}

export function checkTestnet(record) {
  assert.ok(record?.status === 200 && record.response?.result === '0x61', 'Expected BSC testnet (97)');
}
