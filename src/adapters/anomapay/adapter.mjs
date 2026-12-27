// Workflow A — AnomaPay on BNB Smart Chain (dry-run).
//
// What runs for real (locally, no network):
//   * @anomaorg/anoma-app-sdk 2.0.1: keyring -> Pay Address, Pay Address validation/decode,
//     TransferBuilder.init + createMintResources (the ARM deposit resource pair and its
//     Merkle action-tree root), buildMintParameters (the exact `Parameters { resources }`
//     payload the proving backend would receive).
//   * A Permit2 PermitWitnessTransferFrom EIP-712 signature over the action-tree root,
//     signed with a fresh throwaway local EVM key (unfunded; nothing is submitted).
//
// What is simulated (labelled `simulated: true`, `sim:` ids):
//   * the shielded pool itself — see dryrun-backend.mjs.
//
// What is NOT implemented here (live mode): fetching the backend network configuration,
// indexer resource sync, Permit2 allowance, submitting the payload to the proving backend,
// polling status, reading the on-chain transaction. `livePayIntent()` refuses with the
// prerequisite list — live mode needs the user's real funds and explicit approval.

import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';
import { canonicalJson, keccakCanonical, unixSeconds, EVM_ADDRESS_RE } from '../../lib/canonical.mjs';
import { loadAnomaSdk } from '../../lib/sdk-node.mjs';
import { assertIntentPayable, intentCommitment } from '../../domain/intent.mjs';
import { buildSettlementReceipt, commitmentReference } from '../../domain/receipt.mjs';
import { inspectPayAddress } from './keys.mjs';
import { DryRunShieldedPool } from './dryrun-backend.mjs';

export const PERMIT2_ADDRESS_DEFAULT = '0x000000000022D473030F116dDEE9F6B43aC78BA3';
export const PERMIT2_DEADLINE_OFFSET_SECONDS = 1800;

// Permit2 PermitWitnessTransferFrom with the AnomaPay witness { actionTreeRoot }.
const PERMIT2_TYPES = {
  PermitWitnessTransferFrom: [
    { name: 'permitted', type: 'TokenPermissions' },
    { name: 'spender', type: 'address' },
    { name: 'nonce', type: 'uint256' },
    { name: 'deadline', type: 'uint256' },
    { name: 'witness', type: 'Witness' },
  ],
  TokenPermissions: [
    { name: 'token', type: 'address' },
    { name: 'amount', type: 'uint256' },
  ],
  Witness: [{ name: 'actionTreeRoot', type: 'bytes32' }],
};

export function loadBnbReference() {
  const url = new URL('../../../config/bnb.reference.json', import.meta.url);
  return JSON.parse(readFileSync(url, 'utf8'));
}

function jsonSafe(value) {
  return JSON.parse(JSON.stringify(value, (_k, v) => (typeof v === 'bigint' ? v.toString() : v)));
}

export class AnomaPayDryRunAdapter {
  constructor({ sdk, chainConfig, pool } = {}) {
    this.sdk = sdk ?? null;
    this.chainConfig = chainConfig ?? loadBnbReference();
    this.pool = pool ?? new DryRunShieldedPool();
    this.transferBuilder = null;
    this.verifyingKeySource = null;
  }

  static async create(options = {}) {
    const adapter = new AnomaPayDryRunAdapter(options);
    await adapter.init();
    return adapter;
  }

  /** Loads the SDK and initialises a TransferBuilder (local WASM only, no network). */
  async init() {
    if (this.transferBuilder) return this;
    this.sdk = this.sdk ?? (await loadAnomaSdk());
    const sdk = this.sdk;
    const fromBackend = this.chainConfig.transferLogicVerifyingKey;
    const raw = fromBackend ?? this.chainConfig.localPreviewTransferLogicRef;
    if (!raw) throw new Error('no transfer logic verifying key available');
    // SDK 2.0.1 TransferBuilder.init expects 64 hex chars, without the 0x prefix.
    const verifyingKey = String(raw).replace(/^0x/, '');
    if (verifyingKey.length !== 64) throw new Error(`transfer logic verifying key must be 64 hex chars, got ${verifyingKey.length}`);
    this.transferBuilder = await sdk.TransferBuilder.init(verifyingKey);
    this.verifyingKeySource = fromBackend
      ? 'backend network configuration (transferLogicVerifyingKey)'
      : 'sdk:LEGACY_TRANSFER_LOGIC_REF (local dry-run preview only — live runs must use the backend configuration value)';
    return this;
  }

  #token(intent) {
    const token = intent.amount.token;
    const known = this.chainConfig.tokens.find((t) => t.contract.toLowerCase() === token.contract.toLowerCase());
    if (!known) throw new Error(`token ${token.contract} is not in the BSC token reference list`);
    return { ...token, contract: known.contract.toLowerCase(), decimals: known.decimals };
  }

  /**
   * Runs the confidential payment intent through the dry-run shielded pool and returns a
   * settlement receipt (ERC-XXXX draft verdict HOLD / AWAITING_OBSERVATION — never PASS,
   * because no on-chain settlement has been observed).
   */
  async payIntentDryRun({ intent: intentInput, payerPayAddress, payerKeyring, now = new Date() }) {
    await this.init();
    const sdk = this.sdk;
    const intent = assertIntentPayable(intentInput, now);
    if (intent.workflow !== 'anomapay') throw new Error(`AnomaPay adapter received a ${intent.workflow} intent`);

    const token = this.#token(intent);
    const quantity = BigInt(intent.amount.quantity);
    if (quantity <= 0n) throw new Error('amount must be positive');

    // 1) Pay Address of the payee — real SDK validation (length + CRC32) and decode.
    const payeeInfo = await inspectPayAddress(intent.payee.payAddress);
    if (!payeeInfo.valid) {
      const err = new Error('payee Pay Address failed SDK validation');
      err.code = 'PAY_ADDRESS_INVALID';
      throw err;
    }

    // 2) Deposit (mint) preview: real ARM resource pair + action tree root, local only.
    const evm = privateKeyToAccount(generatePrivateKey()); // throwaway, unfunded, never persisted
    const mintResources = this.transferBuilder.client.createMintResources({
      userAddress: evm.address,
      forwarderAddress: this.chainConfig.erc20Forwarder,
      token: token.contract,
      quantity,
      keyring: payerKeyring,
    });
    const actionTreeRoot = mintResources.actionTree.toWitness(); // 0x-prefixed bytes32 for Permit2
    const rootHex = mintResources.actionTree.root().toHex();

    // 3) Permit2 PermitWitnessTransferFrom signature over the action tree root (EIP-712, local).
    const deadline = unixSeconds(now) + PERMIT2_DEADLINE_OFFSET_SECONDS;
    const nonce = BigInt(`0x${randomBytes(32).toString('hex')}`);
    const permit2Domain = {
      name: 'Permit2',
      chainId: this.chainConfig.chainId,
      verifyingContract: this.chainConfig.permit2 ?? PERMIT2_ADDRESS_DEFAULT,
    };
    const permit2Message = {
      permitted: { token: token.contract, amount: quantity },
      spender: this.chainConfig.erc20Forwarder,
      nonce,
      deadline: BigInt(deadline),
      witness: { actionTreeRoot },
    };
    const signature = await evm.signTypedData({
      domain: permit2Domain,
      types: PERMIT2_TYPES,
      primaryType: 'PermitWitnessTransferFrom',
      message: permit2Message,
    });

    // 4) The `Parameters { resources }` payload the proving backend would receive.
    const parameters = this.transferBuilder.buildMintParameters(
      mintResources,
      { deadline, nonce: nonce.toString(), signature },
      evm.address,
      token.contract,
      payerKeyring
    );
    const parametersJson = jsonSafe(parameters);
    const parameterDigest = keccakCanonical(parametersJson);

    // 5) Simulated shielded pool: shield (deposit) then private transfer to the payee.
    const commitment = intentCommitment(intent);
    const shieldStep = this.pool.shield({
      account: payerPayAddress,
      token: token.contract,
      quantity,
      actionTreeRoot,
    });
    const transferStep = this.pool.privateTransfer({
      from: payerPayAddress,
      toPayAddress: intent.payee.payAddress,
      token: token.contract,
      quantity,
      intentCommitment: commitment,
    });

    const references = [commitmentReference(intent)];
    const settlementMeta = {
      provider: 'cip-dryrun-shielded-pool',
      simulated: true,
      sdk: '@anomaorg/anoma-app-sdk@2.0.1',
      verifyingKeySource: this.verifyingKeySource,
      depositPreview: {
        kind: 'anoma-mint-parameters (dry-run preview, NOT submitted)',
        submitted: false,
        actionTreeRoot,
        actionTreeRootHex: `0x${rootHex}`,
        permit2: {
          domain: permit2Domain,
          primaryType: 'PermitWitnessTransferFrom',
          message: {
            permitted: { token: token.contract, amount: quantity.toString() },
            spender: this.chainConfig.erc20Forwarder,
            nonce: nonce.toString(),
            deadline,
            witness: { actionTreeRoot },
          },
          signature,
          signer: evm.address,
          signerNote: 'fresh throwaway local key, unfunded; never submitted',
        },
        parameterDigest,
        resourceCount: parametersJson.resources?.length ?? null,
        parametersJson,
      },
      payeePayAddressKeys: payeeInfo.keys,
      steps: [shieldStep, transferStep],
      balancesAfter: {
        payer: this.pool.balanceOf(payerPayAddress, token.contract).toString(),
        payee: this.pool.balanceOf(intent.payee.payAddress, token.contract).toString(),
      },
    };

    // Bind the receipt only to a digest and public metadata. The SDK's randomized
    // resource payload and local witness signature must never reach a saved receipt.
    const depositPreview = settlementMeta.depositPreview;
    const { parametersJson: omittedPayload, permit2, ...summary } = depositPreview;
    const { signature: omittedSignature, ...permitSummary } = permit2;
    settlementMeta.depositPreview = { ...summary, permit2: permitSummary };
    const receipt = buildSettlementReceipt({
      intent,
      mode: 'dry-run',
      status: 'simulated-settled',
      references,
      generatedAt: now.toISOString(),
      settledAt: now.toISOString(),
      settlementMeta,
      targetContract: this.chainConfig.protocolAdapter,
    });

    return { receipt, depositPreview, payeeInfo, actionTreeRoot, parameterDigest };
  }

  /** Live mode is deliberately not implemented in this kickoff scaffold. */
  async livePayIntent() {
    const err = new Error(
      'LIVE_NOT_IMPLEMENTED: live AnomaPay payment needs real funds and is out of scope for this scaffold.'
    );
    err.code = 'LIVE_NOT_IMPLEMENTED';
    err.prerequisites = [
      'User approval for real USDC/USDT on BNB Smart Chain (mainnet, chainId 56) — no deposit has been made.',
      'Recheck supported testnet configuration with Heliax. Original HTTP 451 changed to 200, but only production networks were listed.',
      'A real EVM wallet (the payer) with token balance and a Permit2 allowance to the ERC20 forwarder.',
      'Indexer: register the discovery key (POST /add_key) and sync encrypted resources (GET /tags/{discoveryPrivateKey}).',
      'Submit the Parameters payload to POST /api/... transactions endpoint of the v2 backend and poll status until a chain hash exists.',
      'Only after the on-chain hash is observed: build the receipt with mode=live, status=settled and reference {type:"tx_hash", network:"eip155:56", value: hash}.',
    ];
    throw err;
  }
}

export function isEvmAddress(value) {
  return typeof value === 'string' && EVM_ADDRESS_RE.test(value);
}
