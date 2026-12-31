// Share one restricted response format between the CLI session and partner-only adapter.
import { createHash } from 'node:crypto';
import { parseNearQuoteRequest } from './quote-schema.mjs';

const problem = (httpStatus, code = 'QUOTE_FAILED') => ({
  ok: false, attempted: true, code, httpStatus, message: 'No verified confidential estimate',
});

function hasFunding(value) {
  return value != null && typeof value === 'object' &&
    Object.entries(value).some(([k,v]) =>
      (v != null && /deposit(address|memo|route)|chainDepositAddresses/i.test(k)) || hasFunding(v));
}

export async function checkedDryQuote(transport, input, { partnerKey, userToken } = {}) {
  const q = parseNearQuoteRequest(input);
  if (!q.dry || q.swapType !== 'EXACT_INPUT' || q.appFees !== undefined ||
      q.depositType !== 'ORIGIN_CHAIN' || q.refundType !== 'ORIGIN_CHAIN' ||
      q.recipientType !== 'DESTINATION_CHAIN' || !['basic','advanced'].includes(q.confidentiality))
    throw Error('Only confidential dry quotes are allowed');
  if (!partnerKey && !userToken) return {...problem(null,'AUTH_REQUIRED'), attempted:false};
  const headers = {accept:'application/json', 'content-type':'application/json'};
  if (partnerKey) headers['X-API-Key'] = partnerKey;
  if (userToken) headers.Authorization = 'Bearer ' + userToken;
  let response;
  try {
    response = await transport('https://1click.chaindefuser.com/v0/quote', {
      method:'POST', redirect:'error', credentials:'omit', cache:'no-store',
      headers, body:JSON.stringify(q), signal:AbortSignal.timeout(20_000),
    });
  } catch { return problem(null,'TRANSPORT_ERROR'); }
  const status = response.status;
  if (status === 401 || status === 403) {
    const error = problem(status,'AUTH_REQUIRED');
    const details = await response.json().catch(() => null);
    if (details?.message === 'Invalid token') error.diagnostic = 'Invalid token';
    return error;
  }
  if (status !== 201) return problem(status);
  try {
    const raw = await response.text();
    const result = JSON.parse(raw);
    if (hasFunding(result) || !Object.keys(q).every(k => result?.quoteRequest?.[k] === q[k]) ||
        (result.quoteRequest.appFees != null && (!Array.isArray(result.quoteRequest.appFees) || result.quoteRequest.appFees.length)))
      return problem(status,'UNVERIFIED_ECHO');
    const {amountIn, amountOut, minAmountOut} = result.quote ?? {};
    if (q.amount !== amountIn ||
        ![amountOut,minAmountOut].every(n => typeof n === 'string' && /^[1-9]\d{0,77}$/.test(n)) ||
        BigInt(minAmountOut) > BigInt(amountOut)) return problem(status,'INVALID_AMOUNTS');
    return {ok:true, code:'OK', attempted:true, httpStatus:status,
      quote:{quoteRequest:q, quote:{amountIn, amountOut, minAmountOut},
        responseSha256:createHash('sha256').update(raw).digest('hex')}};
  } catch { return problem(status,'INVALID_RESPONSE'); }
}
