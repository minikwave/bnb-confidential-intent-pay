// Public BSC reads only. No receipt, Pay Address or invoice payload leaves this process.
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
import { parseAbi, encodeFunctionData, decodeFunctionData, decodeFunctionResult, toHex, keccak256 } from 'viem';
import { loadAnomaSdk } from '../src/lib/sdk-node.mjs';
import { verifySettlementReceipt } from '../src/domain/receipt.mjs';

const read = async path => JSON.parse(await readFile(new URL('../' + path, import.meta.url)));
const cfg = await read('config/bnb.reference.json');
const reference = await read('evidence/anomapay-bsc-recheck.json');
const source = 'https://pay.v2.prod.heliax.app/configuration/all';
const rpc = 'https://bsc-dataseed.binance.org/';
const roles = ['protocolAdapter', 'erc20Forwarder', 'genericCallForwarder'];
const symbols = ['USDC', 'USDT'];
const addresses = Object.fromEntries([
  ...roles.map(role => [role, cfg[role]]),
  ...symbols.map(symbol => [symbol, cfg.tokens.find(t => t.symbol === symbol).contract])
]);
const abi = parseAbi([
  'function VERSION() view returns (string)',
  'function paused() view returns (bool)',
  'function riscZeroVerifierPaused() view returns (bool)',
  'function getProtocolAdapter() view returns (address)',
  'function getLogicRef() view returns (bytes32)',
  'function isLogicRefDenied(bytes32 logicRef, bool consumed) view returns (bool)',
  'function symbol() view returns (string)',
  'function decimals() view returns (uint8)'
]);
const same = (a, b) => typeof a === 'string' && typeof b === 'string' && a.toLowerCase() === b.toLowerCase();
const digest = b => createHash('sha256').update(b).digest('hex');
const normalizedKey = value => '0x' + value.replace(/^0x/, '').toLowerCase();

async function configuration() {
  const res = await fetch(source, { redirect: 'error', credentials: 'omit', signal: AbortSignal.timeout(15000) });
  assert.equal(res.status, 200);
  const bytes = new Uint8Array(await res.arrayBuffer());
  const configs = JSON.parse(new TextDecoder().decode(bytes)).configurations;
  const rows = configs.filter(x => x.chainId === 56);
  assert.equal(rows.length, 1);
  const b = rows[0];
  const selected = {};
  for (const symbol of symbols) {
    const matches = b.tokens.filter(t => t.symbol === symbol);
    assert.equal(matches.length, 1);
    const { address, decimals, feeEnabled } = matches[0];
    selected[symbol] = { address, decimals, feeEnabled };
  }
  return {
    source, status: res.status, utc: new Date().toISOString(), responseSha256: digest(bytes),
    chain: b.chain, enabled: b.enabled, testnet: b.testnet, tokenCount: b.tokens.length,
    testnetIds: configs.filter(x => x.testnet).map(x => x.chainId),
    protocolAdapter: b.protocolAdapterAddress, erc20Forwarder: b.forwarderAddress,
    genericCallForwarder: b.genericCallForwarderAddress,
    transferLogic: normalizedKey(b.transferLogicVerifyingKey),
    genericCallLogic: normalizedKey(b.genericCallLogicVerifyingKey), selected
  };
}

// The network targets below come from the repository's reviewed public deployment fixture.
async function chainState(config) {
  let n = 0;
  async function batch(inputs) {
    const calls = inputs.map(([method, ...params]) => {
      assert.ok(['eth_chainId', 'eth_getBlockByNumber', 'eth_getCode', 'eth_call'].includes(method));
      return { jsonrpc: '2.0', id: ++n, method, params };
    });
    const res = await fetch(rpc, { method: 'POST', credentials: 'omit', redirect: 'error',
      signal: AbortSignal.timeout(18000), headers: { 'content-type': 'application/json' },
      body: JSON.stringify(calls) });
    assert.equal(res.status, 200);
    const replies = await res.json();
    assert.ok(Array.isArray(replies) && replies.length === calls.length);
    return calls.map(c => {
      const reply = replies.find(r => r.id === c.id);
      if (reply?.error || reply?.result == null)
        throw new Error('BSC read ' + c.id + ' failed (' + (reply?.error?.code ?? 'invalid response') + ')');
      return reply.result;
    });
  }
  const [chainId, block] = await batch([['eth_chainId'], ['eth_getBlockByNumber', 'finalized', false]]);
  assert.equal(chainId, '0x38');
  assert.match(block.hash, /^0x[0-9a-f]{64}$/);
  const header = { rpc, chainId: 56, blockTag: 'finalized', blockNumber: BigInt(block.number).toString(),
    blockHash: block.hash, blockUtc: new Date(Number(BigInt(block.timestamp)) * 1000).toISOString() };
  const all = [...roles, ...symbols];
  const code = await batch(all.map(k => ['eth_getCode', addresses[k], block.number]));
  const states = {};
  for (const [i, k] of all.entries()) {
    assert.match(code[i], /^0x([0-9a-f]{2})+$/);
    states[k] = { address: addresses[k], bytecodeBytes: (code[i].length - 2) / 2, codeKeccak256: keccak256(code[i]) };
  }
  const calls = [
    ['protocolAdapter', 'VERSION', 'version'], ['protocolAdapter', 'paused', 'paused'],
    ['protocolAdapter', 'riscZeroVerifierPaused', 'verifierPaused'],
    ...roles.slice(1).flatMap(k => [[k, 'VERSION', 'version'], [k, 'getProtocolAdapter', 'adapter'],
      [k, 'getLogicRef', 'logic']]),
    ...symbols.flatMap(k => [[k, 'symbol', 'onchainSymbol'], [k, 'decimals', 'decimals']])
  ];
  const reads = [];
  async function readViews(spec) {
    const requests = spec.map(([role, functionName, , args]) => ['eth_call', {
      to: addresses[role], data: encodeFunctionData({ abi, functionName, args: args ?? [] })
    }, block.number]);
    const values = await batch(requests);
    for (const [i, [role, functionName, field, , outputRole]] of spec.entries()) {
      states[outputRole ?? role][field] = decodeFunctionResult({ abi, functionName, data: values[i] });
      reads.push({ ...requests[i][1], value: values[i] });
    }
  }
  await readViews(calls.slice(0, 9));
  await readViews(calls.slice(9));
  await readViews(roles.slice(1).flatMap(role => [false, true].map(consumed => [
    'protocolAdapter', 'isLogicRefDenied', consumed ? 'deniedForConsumption' : 'deniedForCreation',
    [states[role].logic, consumed], role
  ])));
  const [again] = await batch([['eth_getBlockByNumber', block.number, false]]);
  assert.equal(again.hash, block.hash);
  for (const role of roles.slice(1)) {
    states[role].adapterMatches = same(states[role].adapter, config.protocolAdapter);
    states[role].logicMatches = same(states[role].logic,
      role === 'erc20Forwarder' ? config.transferLogic : config.genericCallLogic);
  }
  for (const symbol of symbols) states[symbol].feeEnabled = config.selected[symbol].feeEnabled;
  const { USDC, USDT, ...contracts } = states;
  return { ...header, contracts, tokens: { USDC, USDT }, reads };
}

// Replay only the fixed public getters. Each getter and each flag must occur exactly once.
export function viewsMatch(state) {
  const data = { ...state.contracts, ...state.tokens };
  const expected = new Map();
  function expect(role, functionName, result, args = []) {
    const encoded = encodeFunctionData({ abi, functionName, args });
    expected.set(addresses[role].toLowerCase() + encoded, result);
  }
  for (const k of roles) expect(k, 'VERSION', data[k].version);
  expect('protocolAdapter', 'paused', data.protocolAdapter.paused);
  expect('protocolAdapter', 'riscZeroVerifierPaused', data.protocolAdapter.verifierPaused);
  for (const k of roles.slice(1)) {
    expect(k, 'getProtocolAdapter', data[k].adapter);
    expect(k, 'getLogicRef', data[k].logic);
    expect('protocolAdapter', 'isLogicRefDenied', data[k].deniedForCreation, [data[k].logic, false]);
    expect('protocolAdapter', 'isLogicRefDenied', data[k].deniedForConsumption, [data[k].logic, true]);
  }
  for (const k of symbols) {
    expect(k, 'symbol', data[k].onchainSymbol);
    expect(k, 'decimals', data[k].decimals);
  }
  for (const row of state.reads) {
    const id = row.to.toLowerCase() + row.data;
    if (!expected.has(id)) return false;
    const { functionName } = decodeFunctionData({ abi, data: row.data });
    const actual = decodeFunctionResult({ abi, functionName, data: row.value });
    if (actual !== expected.get(id)) return false;
    expected.delete(id);
  }
  return expected.size === 0;
}

async function inspectRoute(state, receipt, rehearsal) {
  const { contracts, tokens, configuration: c } = state;
  const sdk = await loadAnomaSdk();
  const { intent } = receipt;
  const { payAddress } = intent.payee;
  const { depositPreview: deposit, payeePayAddressKeys: keys } = receipt.settlement.settlementMeta;
  const permit = deposit.permit2.message;
  const names = ['authorityPublicKey', 'discoveryPublicKey', 'encryptionPublicKey', 'nullifierKeyCommitment'];
  let recipientMatches = false;
  if (typeof payAddress === 'string' && sdk.isValidPayAddress(payAddress)) {
    const decoded = sdk.decodePayAddress(payAddress);
    recipientMatches = names.every(k => same(toHex(decoded[k]), keys[k])) && sdk.encodePayAddress(decoded) === payAddress;
  }
  const adapter = contracts.protocolAdapter;
  const contractMatches = state.chainId === 56 && state.blockTag === 'finalized' &&
    c.chain === 'bsc' && c.enabled === true && c.testnet === false && c.status === 200 &&
    roles.every(k => same(contracts[k].address, addresses[k]) && same(c[k], addresses[k]) && contracts[k].bytecodeBytes > 0) &&
    roles.slice(1).every(k => same(contracts[k].adapter, adapter.address) &&
      same(contracts[k].logic, k === 'erc20Forwarder' ? c.transferLogic : c.genericCallLogic) &&
      contracts[k].deniedForCreation === false && contracts[k].deniedForConsumption === false) &&
    viewsMatch(state) && adapter.paused === false && adapter.verifierPaused === false &&
    same(c.transferLogic, normalizedKey(reference.bsc.transferLogicVerifyingKey)) &&
    same(c.transferLogic, normalizedKey(cfg.transferLogicVerifyingKey)) &&
    same(permit.spender, contracts.erc20Forwarder.address) && deposit.permit2.domain.chainId === 56 &&
    same(receipt.ercXXXX.receipt.targetContract, adapter.address);
  const { token, quantity } = intent.amount;
  const tokenMatches = symbols.every(k => tokens[k].bytecodeBytes > 0 &&
    same(c.selected[k].address, addresses[k]) && same(tokens[k].address, addresses[k]) &&
    tokens[k].decimals === 18 && c.selected[k].decimals === tokens[k].decimals && tokens[k].onchainSymbol === k) &&
    token.network === 'bsc' && token.symbol === 'USDC' && same(token.contract, tokens.USDC.address) &&
    token.decimals === tokens.USDC.decimals && same(permit.permitted.token, token.contract);
  const sdkExactAmountMatches = quantity === '1000000000000000000' && permit.permitted.amount === quantity &&
    rehearsal.token === 'USDC' && rehearsal.decimals === 18 && rehearsal.configuration.chainId === 56 &&
    rehearsal.configuration.checkedUtc === reference.utc &&
    rehearsal.configuration.sha256 === digest((await readFile(new URL('../evidence/anomapay-bsc-recheck.json', import.meta.url), 'utf8')).replace(/\r\n/g, '\n')) &&
    rehearsal.exact.inputAtomic === quantity &&
    rehearsal.exact.payeeAtomic === quantity && rehearsal.exact.changeAtomic === '0' &&
    rehearsal.exact.recipientFieldsMatch === true && rehearsal.exact.quantitiesConserved === true &&
    rehearsal.submitted === false && rehearsal.fundsMoved === false && rehearsal.settlementVerified === false;
  let receiptMatches = false;
  try {
    receiptMatches = receipt.mode === 'dry-run' && intent.workflow === 'anomapay' &&
      receipt.settlement.settlementMeta.simulated === true && deposit.submitted === false &&
      verifySettlementReceipt(receipt).ok;
  } catch {
    // A malformed invoice must stay on hold even if other checks passed.
  }
  const reason = !recipientMatches ? 'RECIPIENT_MISMATCH' : !tokenMatches ? 'TOKEN_MISMATCH' :
    !contractMatches ? 'ROUTE_MISMATCH' : !sdkExactAmountMatches ? 'AMOUNT_MISMATCH' :
      !receiptMatches ? 'RECEIPT_MISMATCH' : 'AWAITING_OBSERVATION';
  return { symbol: 'USDC', amountAtomic: '1000000000000000000', recipientMatches, tokenMatches,
    contractMatches, sdkExactAmountMatches, receiptMatches, checksPassed: reason === 'AWAITING_OBSERVATION',
    verdict: 'HOLD', reason };
}

export async function evaluateRoute(state, receipt, rehearsal) {
  try {
    return await inspectRoute(state, receipt, rehearsal);
  } catch {
    return { symbol: 'USDC', amountAtomic: '1000000000000000000', recipientMatches: false,
      tokenMatches: false, contractMatches: false, sdkExactAmountMatches: false, receiptMatches: false,
      checksPassed: false, verdict: 'HOLD', reason: 'MALFORMED_EVIDENCE' };
  }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const c = await configuration();
  const state = { configuration: c, ...await chainState(c) };
  const route = await evaluateRoute(state, await read('evidence/receipt-anomapay.json'),
    await read('evidence/anomapay-transfer.json'));
  console.log(JSON.stringify({ utc: new Date().toISOString(), ...state, route, submitted: false, fundsMoved: false }, null, 2));
}
