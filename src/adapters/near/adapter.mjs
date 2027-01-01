// Workflow B — NEAR Confidential Intents via the 1Click API (dry-run adapter).
//
// The adapter turns a `near-confidential` ConfidentialIntent into a schema-validated 1Click
// quote request. The optional demo session is restricted to authenticated dry quotes.
// The existing partner-only path remains separate and has no live success claim.
// It never fabricates a quote: in dry-run `quote` stays null and the receipt verdict is HOLD /
// AWAITING_OBSERVATION. A real quote is requested only when requestLive:true and credentials exist.

import { EVM_ADDRESS_RE, ISO_RE } from '../../lib/canonical.mjs';
import {
  assertIntentPayable,
  parseConfidentialIntent,
  intentCommitment,
} from '../../domain/intent.mjs';
import { buildSettlementReceipt, commitmentReference } from '../../domain/receipt.mjs';
import { NEAR_DISCLOSURE } from '../../domain/disclosure.mjs';
import { loadAssetSnapshot, findAsset } from './assets.mjs';
import { parseNearQuoteRequest, describeConfidentiality, NearQuoteRequestSchema } from './quote-schema.mjs';
import { checkedDryQuote } from './checked-dry-quote.mjs';
import { readJwtFromEnv, describeAuth, OBSERVED_401_MESSAGE } from './auth.mjs';

export const ONE_CLICK_BASE_URL = 'https://1click.chaindefuser.com';
export const QUOTE_PATH = '/v0/quote';
export const TOKENS_PATH = '/v0/tokens';

export class NearIntentsAdapter {
  #session;
  constructor({ fetchImpl = globalThis.fetch, snapshot = loadAssetSnapshot(), env = process.env, baseUrl, session } = {}) {
    this.fetchImpl = fetchImpl;
    this.snapshot = snapshot;
    this.env = env;
    this.baseUrl = baseUrl ?? snapshot.oneClickApi?.baseUrl ?? ONE_CLICK_BASE_URL;
    this.#session = session;
    this.jwt = session ? null : readJwtFromEnv(env);
  }

  get auth() {
    if (this.#session) return {present: true, header: 'Authorization', source: 'ephemeral-demo'};
    return describeAuth(this.jwt, this.env);
  }

  /**
   * Builds the 1Click quote request from an intent.
   * `refundTo` is the payer's origin-chain address (required for ORIGIN_CHAIN deposits).
   */
  buildQuoteRequest({ intent: intentInput, refundTo, dry = true, now = new Date(), deadlineSeconds = 300, slippageTolerance = 100 }) {
    const intent = assertIntentPayable(intentInput, now);
    if (intent.workflow !== 'near-confidential') {
      throw new Error(`NearIntentsAdapter received a ${intent.workflow} intent`);
    }
    if (!EVM_ADDRESS_RE.test(refundTo ?? '')) {
      throw new Error('refundTo must be the payer\'s origin-chain EVM address');
    }

    const origin = findAsset(this.snapshot, {
      blockchain: intent.amount.token.network,
      symbol: intent.amount.token.symbol,
    });
    if (origin.contractAddress?.toLowerCase() !== intent.amount.token.contract.toLowerCase()) {
      throw new Error(
        `intent token contract ${intent.amount.token.contract} does not match the 1Click origin asset ${origin.assetId} (${origin.contractAddress})`
      );
    }
    if (origin.decimals !== intent.amount.token.decimals) {
      throw new Error(`intent token decimals ${intent.amount.token.decimals} != 1Click asset decimals ${origin.decimals}`);
    }

    const dest = findAsset(this.snapshot, {
      blockchain: intent.near.destination.network,
      symbol: intent.near.destination.symbol,
    });
    if (dest.contractAddress?.toLowerCase() !== intent.near.destination.contract.toLowerCase()) {
      throw new Error(
        `intent destination contract ${intent.near.destination.contract} does not match the 1Click asset ${dest.assetId} (${dest.contractAddress})`
      );
    }
    if (dest.decimals !== intent.near.destination.decimals) {
      throw new Error(`intent destination decimals ${intent.near.destination.decimals} != 1Click asset decimals ${dest.decimals}`);
    }

    const deadline = new Date(now.getTime() + deadlineSeconds * 1000).toISOString();
    if (!ISO_RE.test(deadline)) throw new Error('invalid deadline');

    const request = {
      dry,
      swapType: 'EXACT_INPUT',
      slippageTolerance,
      originAsset: origin.assetId,
      depositType: 'ORIGIN_CHAIN',
      destinationAsset: dest.assetId,
      amount: intent.amount.quantity,
      recipient: intent.payee.address,
      recipientType: 'DESTINATION_CHAIN',
      refundTo,
      refundType: 'ORIGIN_CHAIN',
      deadline,
      confidentiality: intent.near.confidentiality,
    };
    return parseNearQuoteRequest(request);
  }

  /**
   * POST /v0/quote. Without credentials a confidential request is not even attempted (the live API
   * answers 401 for it); `public` quotes are unauthenticated (verified 201).
   */
  async requestQuote(request) {
    const parsed = NearQuoteRequestSchema.parse(request);
    if (parsed.dry !== true) throw new Error('Only dry quotes are supported');
    if (this.baseUrl !== ONE_CLICK_BASE_URL) throw new Error('Unexpected 1Click host');
    const needsAuth = parsed.confidentiality !== 'public';
    if (this.#session) return this.#session.quote(parsed);
    if (needsAuth && !this.jwt && !this.#session) {
      return {
        ok: false,
        code: 'AUTH_REQUIRED',
        attempted: false,
        httpStatus: null,
        message: `1Click API requires authentication for confidential quotes (observed HTTP 401: "${OBSERVED_401_MESSAGE}"). A Partner JWT identifies the integration. Confirm user-session requirements separately.`,
      };
    }
    if (needsAuth) return checkedDryQuote(this.fetchImpl, parsed, { partnerKey:this.jwt.token });
    // A public comparison should not send credentials or put them in the receipt.
    const headers = { 'content-type': 'application/json', accept: 'application/json' };

    let response;
    try {
      response = await this.fetchImpl(`${this.baseUrl}${QUOTE_PATH}`, {
        method: 'POST', redirect: 'error',
        headers,
        body: JSON.stringify(parsed),
        signal: AbortSignal.timeout(30_000),
      });
    } catch (error) {
      return { ok: false, code: 'NETWORK_ERROR', attempted: true, httpStatus: null, message: String(error?.message ?? error) };
    }
    const text = await response.text();
    let json;
    try {
      json = JSON.parse(text);
    } catch {
      json = null;
    }
    if (response.status === 401) {
      return {
        ok: false,
        code: 'AUTH_REQUIRED',
        attempted: true,
        httpStatus: 401,
        message: json?.message ?? OBSERVED_401_MESSAGE,
      };
    }
    if (!response.ok) {
      return {
        ok: false,
        code: 'QUOTE_FAILED',
        attempted: true,
        httpStatus: response.status,
        message: json?.message ?? text.slice(0, 300),
      };
    }
    return { ok: true, code: 'OK', attempted: true, httpStatus: response.status, quote: json };
  }

  /** Public, unauthenticated token list (read-only). */
  async fetchTokens() {
    const response = await this.fetchImpl(`${this.baseUrl}${TOKENS_PATH}`, {
      method: 'GET',
      headers: { accept: 'application/json' },
      signal: AbortSignal.timeout(30_000),
    });
    const json = await response.json();
    return { httpStatus: response.status, tokens: json };
  }

  /**
   * Dry-run for a near-confidential intent: validates the quote request, records the auth
   * state, and (only with requestLive:true and explicit credentials) asks the real API for a dry quote.
   */
  async dryRunPay({ intent: intentInput, refundTo, now = new Date(), requestLive = false }) {
    const intent = parseConfidentialIntent(intentInput);
    assertIntentPayable(intent, now);
    const request = this.buildQuoteRequest({ intent, refundTo, dry: true, now });

    const auth = this.auth;
    const needsAuth = request.confidentiality !== 'public';
    let result = { request, auth, quote: null, status: 'quote-ready', error: null };

    if (needsAuth && !this.jwt && !this.#session) {
      result = {
        request,
        auth,
        quote: null,
        status: 'auth-required',
        error: {
          code: 'AUTH_REQUIRED',
          attempted: false,
          httpStatus: null,
          message: `1Click API requires authentication for confidential quotes (observed HTTP 401: "${OBSERVED_401_MESSAGE}"). A Partner JWT identifies the integration. Confirm user-session requirements separately.`,
        },
      };
    } else if (requestLive) {
      const res = await this.requestQuote(request);
      if (res.ok) {
        result = { request, auth, quote: res.quote, status: 'quote-received', error: null };
      } else {
        result = {
          request,
          auth,
          quote: null,
          status: res.code === 'AUTH_REQUIRED' ? 'auth-required' : 'quote-failed',
          error: res,
        };
      }
    }

    const references = [commitmentReference(intent)];
    const settlementMeta = {
      provider: 'near-intents-1click',
      simulated: true,
      endpoint: `${this.baseUrl}${QUOTE_PATH}`,
      quoteRequest: request,
      quote: result.quote, // null unless a real (dry:true) quote was received
      auth: result.auth,
      disclosure: NEAR_DISCLOSURE,
      confidentialityMeaning: describeConfidentiality(request.confidentiality),
      error: result.error,
    };

    const receipt = buildSettlementReceipt({
      intent,
      mode: 'dry-run',
      status: result.status, // 'auth-required' | 'quote-ready' | 'quote-received' | 'quote-failed' -> HOLD unless live
      references,
      generatedAt: now.toISOString(),
      settledAt: null,
      settlementMeta,
    });

    return { receipt, request, status: result.status, auth: result.auth, quote: result.quote, error: result.error };
  }
}
