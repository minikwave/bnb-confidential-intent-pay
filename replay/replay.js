const evidence = {
  "receipts": [
    {
      "record": {
        "schema": "cip/clearing-record/v1",
        "mode": "dry-run",
        "status": "simulated-settled",
        "workflow": "anomapay",
        "network": "eip155:56",
        "intentId": "7b93f03a-ae46-49e4-8633-7409d598d9d9",
        "criteriaHash": "0x7f92c24a78f31867130ed7a4a5969d5c879b1ac05e7059c6394c7e7cb31619fd",
        "commitment": "0x33c0127ebc58e16b6c1bf119ed360a6e7cf1607778015b71e2b40f0a7908d8df",
        "payee": "anomapay-pay-address:461xP7zgsNXdb6JD4EFa3q9YC23kuZ5WZJquucqjPjpGkt2qziAYJhrphRSDetXF2yYchfdrv3nz29SccxfgcZuW84wHnDc7axxwfNTq8HYoNj7sMGwg4bXPEWpUwvmUGxidzk1oLxUtmwSBdUaUGXhAPWre9b65aWNh3GXGojYZY5zPYciBTFbF",
        "token": {
          "symbol": "USDC",
          "network": "bsc",
          "contract": "0x8ac76a51cc950d9822d68b83fe1ad97b32cd580d",
          "decimals": 18
        },
        "quantity": "1000000000000000000",
        "destination": null,
        "settledAt": "2026-12-27T07:56:09.789Z",
        "references": [
          {
            "type": "commitment",
            "scheme": "cip/intent-v1",
            "network": "eip155:56",
            "value": "0x33c0127ebc58e16b6c1bf119ed360a6e7cf1607778015b71e2b40f0a7908d8df"
          }
        ],
        "settlementMeta": {
          "provider": "cip-dryrun-shielded-pool",
          "simulated": true,
          "sdk": "@anomaorg/anoma-app-sdk@2.0.1",
          "verifyingKeySource": "backend network configuration (transferLogicVerifyingKey)",
          "depositPreview": {
            "kind": "anoma-mint-parameters (dry-run preview, NOT submitted)",
            "submitted": false,
            "actionTreeRoot": "0xec4e1ba7437d85e38e01fe14cbcf3e501f561df47d600c2ef1d593e608a2fa3b",
            "actionTreeRootHex": "0xec4e1ba7437d85e38e01fe14cbcf3e501f561df47d600c2ef1d593e608a2fa3b",
            "parameterDigest": "0x8312dd563eccac2a8b315e8dcb4662fbb951c1f700080658ae28ed1a81a70c2f",
            "resourceCount": 2,
            "permit2": {
              "domain": {
                "name": "Permit2",
                "chainId": 56,
                "verifyingContract": "0x000000000022D473030F116dDEE9F6B43aC78BA3"
              },
              "primaryType": "PermitWitnessTransferFrom",
              "message": {
                "permitted": {
                  "token": "0x8ac76a51cc950d9822d68b83fe1ad97b32cd580d",
                  "amount": "1000000000000000000"
                },
                "spender": "0x4902fDf89CaA9F5957892367FE6ef2fa65Daa607",
                "nonce": "95687603246092413613628015037720012991098978782124136113320353781575931876714",
                "deadline": 1798359969,
                "witness": {
                  "actionTreeRoot": "0xec4e1ba7437d85e38e01fe14cbcf3e501f561df47d600c2ef1d593e608a2fa3b"
                }
              },
              "signer": "0xd048C6f319E60cE0D84dcD08D777B525D10C6120",
              "signerNote": "fresh throwaway local key, unfunded; never submitted"
            }
          },
          "payeePayAddressKeys": {
            "authorityPublicKey": "0x031bececf94d4fb99902a6bd80d995b27a7d3d186c2bda0d5fb63855364768a919",
            "discoveryPublicKey": "0x031c53fb003d9847a1cec7b63fc93c8a246b6f08da676f0158dc5fb545605f8cca",
            "encryptionPublicKey": "0x039e95965e38812db7651b607f7962a86c235f8cd438faa4a1663f04b9225b169d",
            "nullifierKeyCommitment": "0x70a11342dd49a2ff7a6ce3f04f4aa9d33ffc3cbbece3f24ac3fad662eaac4aa1"
          },
          "steps": [
            {
              "step": "shield",
              "simulated": true,
              "id": "sim:anomapay:shield:378881a9908b8748",
              "account": "3atcPkD1zwGfHSnXyMzpBHH2wnk5k6JheNXFUhVJW12LHwEsJhBEVka914y9ocbtTGSHjdYQQnUGMkxp8e2dugzQPUphU4sgvJvAzKTGUUxGfN8y9fwKUFyzBKoS1KuyabwVSH7AUorUrwntdASP4WLaACTMWA4mEx9hzJhyP7sbtkBEsaAU8inz",
              "token": "0x8ac76a51cc950d9822d68b83fe1ad97b32cd580d",
              "quantity": "1000000000000000000",
              "actionTreeRoot": "0xec4e1ba7437d85e38e01fe14cbcf3e501f561df47d600c2ef1d593e608a2fa3b",
              "note": "Simulated deposit. A real deposit is a public EVM transaction (Permit2 -> ERC20 forwarder -> Anoma protocol adapter)."
            },
            {
              "step": "private-transfer",
              "simulated": true,
              "id": "sim:anomapay:transfer:9999ab44d5b1b3c3",
              "from": "3atcPkD1zwGfHSnXyMzpBHH2wnk5k6JheNXFUhVJW12LHwEsJhBEVka914y9ocbtTGSHjdYQQnUGMkxp8e2dugzQPUphU4sgvJvAzKTGUUxGfN8y9fwKUFyzBKoS1KuyabwVSH7AUorUrwntdASP4WLaACTMWA4mEx9hzJhyP7sbtkBEsaAU8inz",
              "toPayAddress": "461xP7zgsNXdb6JD4EFa3q9YC23kuZ5WZJquucqjPjpGkt2qziAYJhrphRSDetXF2yYchfdrv3nz29SccxfgcZuW84wHnDc7axxwfNTq8HYoNj7sMGwg4bXPEWpUwvmUGxidzk1oLxUtmwSBdUaUGXhAPWre9b65aWNh3GXGojYZY5zPYciBTFbF",
              "token": "0x8ac76a51cc950d9822d68b83fe1ad97b32cd580d",
              "quantity": "1000000000000000000",
              "intentCommitment": "0x33c0127ebc58e16b6c1bf119ed360a6e7cf1607778015b71e2b40f0a7908d8df",
              "note": "Simulated shielded transfer. In a real transfer the amount and the parties are not visible on-chain; the backend builds the proof."
            }
          ],
          "balancesAfter": {
            "payer": "0",
            "payee": "1000000000000000000"
          }
        }
      },
      "expected": "0xe01942a4b9709ba3fb7fc0fff8b29c25be88525e1cdbec04d4e15a0df7a3e173",
      "deliverable": "0xe01942a4b9709ba3fb7fc0fff8b29c25be88525e1cdbec04d4e15a0df7a3e173",
      "disclosures": [
        "Shield (deposit) and withdraw (burn) are public EVM transactions on BNB Smart Chain: the wallet address, token, amount and timestamp are visible on-chain.",
        "The total balance of the AnomaPay shielded pool is public; which tokens a given Pay Address owns is not.",
        "A transfer inside the shielded pool does not reveal the amount or the parties on-chain; the recipient is named by their Pay Address (four public keys).",
        "The proving backend receives the transfer payload in order to build the proof and submit the transaction. It is operator-run infrastructure.",
        "Deposits and withdrawals can sometimes be correlated by timing and amount from outside the pool.",
        "DRY RUN — nothing here is a chain transaction: no funds move, no proof is submitted, and every settlement identifier is a local simulator label."
      ]
    },
    {
      "record": {
        "schema": "cip/clearing-record/v1",
        "mode": "dry-run",
        "status": "auth-required",
        "workflow": "near-confidential",
        "network": "eip155:56",
        "intentId": "e5a57c82-83d0-471d-8823-05488e2934f1",
        "criteriaHash": "0xc460d1e9f1896992a4ea140fbd44011840e7dcb7878431844556cb57910b8d34",
        "commitment": "0x46737994b9a9e6525edaa9c510d9240bfa29a92d68690ef40ad0596810a69ec1",
        "payee": "evm:0x2b1006efa6adffcc2d5c0ef63518a6054997b408",
        "token": {
          "symbol": "USDC",
          "network": "bsc",
          "contract": "0x8ac76a51cc950d9822d68b83fe1ad97b32cd580d",
          "decimals": 18
        },
        "quantity": "1000000000000000000",
        "destination": {
          "network": "arb",
          "symbol": "USDC",
          "contract": "0xaf88d065e77c8cc2239327c5edb3a432268e5831",
          "decimals": 6,
          "confidentiality": "basic"
        },
        "settledAt": null,
        "references": [
          {
            "type": "commitment",
            "scheme": "cip/intent-v1",
            "network": "eip155:56",
            "value": "0x46737994b9a9e6525edaa9c510d9240bfa29a92d68690ef40ad0596810a69ec1"
          }
        ],
        "settlementMeta": {
          "provider": "near-intents-1click",
          "simulated": true,
          "endpoint": "https://1click.chaindefuser.com/v0/quote",
          "quoteRequest": {
            "dry": true,
            "swapType": "EXACT_INPUT",
            "slippageTolerance": 100,
            "originAsset": "nep141:bnb-0x8ac76a51cc950d9822d68b83fe1ad97b32cd580d.omdep.near",
            "depositType": "ORIGIN_CHAIN",
            "destinationAsset": "nep141:arb-0xaf88d065e77c8cc2239327c5edb3a432268e5831.omft.near",
            "amount": "1000000000000000000",
            "recipient": "0x2b1006efa6adffcc2d5c0ef63518a6054997b408",
            "recipientType": "DESTINATION_CHAIN",
            "refundTo": "0x829d6580349ac63cf6728e96f40b972c6b48cf6f",
            "refundType": "ORIGIN_CHAIN",
            "deadline": "2026-12-27T08:01:09.789Z",
            "confidentiality": "basic"
          },
          "quote": null,
          "auth": {
            "present": false,
            "header": "X-API-Key",
            "envVar": "NEAR_INTENTS_JWT",
            "requiredFor": [
              "adapter partner authentication"
            ],
            "partnerDashboard": "https://partners.near-intents.org",
            "note": "Observed HTTP 401 without credentials. A Partner JWT identifies the app. User authentication must be checked separately."
          },
          "disclosure": "Confidential swap: the swap settles on the NEAR private shard, while the deposit on the origin chain and the payout on the destination chain remain public transactions. They usually happen close in time and carry similar value, so an observer can often pair them and follow the swap end to end.",
          "confidentialityMeaning": "Confidential swap (basic): the swap settles on the NEAR private shard. The deposit on the origin chain and the payout on the destination chain remain public transactions; an observer can often pair them by timing and value.",
          "error": {
            "code": "AUTH_REQUIRED",
            "attempted": false,
            "httpStatus": null,
            "message": "1Click API requires authentication for confidential quotes (observed HTTP 401: \"User authentication is required for confidential intent quotes\"). A Partner JWT identifies the integration. Confirm user-session requirements separately."
          }
        }
      },
      "expected": "0x33e940333768fafac607f9e187335b4534c7772a8160688676c3f2f06363a933",
      "deliverable": "0x33e940333768fafac607f9e187335b4534c7772a8160688676c3f2f06363a933",
      "disclosures": [
        "Confidential swap: the swap settles on the NEAR private shard, while the deposit on the origin chain and the payout on the destination chain remain public transactions. They usually happen close in time and carry similar value, so an observer can often pair them and follow the swap end to end.",
        "DRY RUN — nothing here is a chain transaction: no funds move, no proof is submitted, and every settlement identifier is a local simulator label."
      ]
    }
  ],
  "addressBytes": 135,
  "at": "2026-12-27T07:39:36.447Z",
  "assets": 235,
  "block": 150880014,
  "sdk": "2.0.1",
  "checks": {
    "wasmInitialized": true,
    "payAddressValid": true,
    "publicFieldsMatch": true,
    "payAddressRoundTrip": true,
    "truncatedAddressRejected": true,
    "intentRoundTrip": true,
    "replayOnly": true
  },
  "health": "2.8.1",
  "quote": {
    "amountIn": "100000000000000000000",
    "amountOut": "99609804",
    "amountInFormatted": "100.0",
    "amountOutFormatted": "99.609804",
    "minAmountIn": "100000000000000000000",
    "minAmountOut": "98613705",
    "timeEstimate": 42
  },
  "runs": [
    {
      "status": 201,
      "ms": 609,
      "mode": "standard",
      "dry": true,
      "depositRoute": false,
      "sha": "72a7c69d8842c8eed79fb6ae4fabb6d3754f747ccefa5e5ac78d263491ff7ede"
    },
    {
      "status": 401,
      "ms": 269,
      "mode": "basic",
      "dry": true,
      "depositRoute": false,
      "message": "User authentication is required for confidential intent quotes",
      "sha": "af4c5e01d82d99085d63f8c501ea1e46e380af499143025c433c642943ecb822"
    }
  ]
};
