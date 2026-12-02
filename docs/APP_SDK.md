# YieldStream App SDK integration

This document describes how the `yieldstream-app` frontend connects to the
deployed `YieldStreamVesting` Soroban contract on Stellar Testnet: environment
configuration, SDK usage examples, and live testnet verification notes.

## 1. Environment variables

All configuration is read from `NEXT_PUBLIC_*` environment variables so it is
available to browser code. Create `.env.local` for local development (gitignored,
never commit it) and set the same variables in your production deployment.

| Variable | Example | Description |
|---|---|---|
| `NEXT_PUBLIC_STELLAR_NETWORK` | `testnet` | Must be `testnet`. Mainnet is not supported by this build. |
| `NEXT_PUBLIC_SOROBAN_RPC_URL` | `https://soroban-testnet.stellar.org` | Stellar Testnet Soroban RPC endpoint. HTTPS required; localhost is rejected in production builds. |
| `NEXT_PUBLIC_NETWORK_PASSPHRASE` | `Test SDF Network ; September 2015` | Must equal the Stellar Testnet passphrase exactly. |
| `NEXT_PUBLIC_DISTRIBUTOR_CONTRACT_ID` | `CC25WDHZ7SQC2UMZJHIPYM2U5ROYFXVDZMP3THMIL3IJY6HOCGGX2FPG` | Existing deployed distributor contract ID. Must be a `C…` contract address. |
| `NEXT_PUBLIC_VESTING_CONTRACT_ID` | `<deployed on testnet>` | Deployed `YieldStreamVesting` contract ID. Set this once the vesting contract is live on Testnet. |

Configuration is validated by `src/lib/env.ts` (`loadEnv` / `getEnv`):
`EnvValidationError` is thrown with a remediation hint if any variable is
missing, the network/passphrase is not Testnet, the RPC URL is not a valid URL
(or points at localhost in production), or a contract ID is not a `C…` address.

Install the Stellar SDK once:

```bash
npm install @stellar/stellar-sdk@17
npm run typecheck   # tsc --noEmit
npm run build       # next build
```

## 2. SDK client (`src/lib/sdk.ts`)

`YieldStreamVestingClient` is a thin typed wrapper over
`@stellar/stellar-sdk`'s `contract.Client` for the deployed vesting contract.
All token amounts are `bigint` in the token's smallest unit (stroops for native
XLM) — no floating-point math is used for amounts, vesting fractions, or basis
points.

```ts
import { getEnv } from "@/lib/env";
import { YieldStreamVestingClient } from "@/lib/sdk";

const env = getEnv(); // throws EnvValidationError if misconfigured
const client = new YieldStreamVestingClient(env); // rpc.Server over env.rpcUrl
```

### Read views

All read views simulate locally against Testnet and return immediately — no
wallet signature is required.

```ts
// Total number of schedules created on this contract.
const count: bigint = await client.getVestingCount();

// Full schedule record (see VestingSchedule type below).
const schedule: VestingSchedule = await client.getVesting(1n);

// Vested amount at a given unix timestamp (seconds).
const vested: bigint = await client.vestedAmount(1n, Math.floor(Date.now() / 1000));

// Claimable amount at a given timestamp: vested - claimed - revoked.
const claimable: bigint = await client.claimableAmount(1n, Math.floor(Date.now() / 1000));
```

### Write entrypoints (creator / beneficiary signed)

Writes are simulated, then signed by the appropriate account and submitted to
Testnet Soroban RPC. `prepare*` returns unsigned XDR for a SEP-43 wallet
(Freighter); `signAndSend` signs with an injected callback and waits for
finalisation.

```ts
// Prepared unsigned transaction for the wallet to sign.
const prepared = await client.prepareCreateVesting({
  creator: wallet.address,          // signs create_vesting
  beneficiary: "GC…",
  token: "native",                  // "native" (XLM) or a "C…" token contract
  totalAmount: 1000n * 10_000_000n, // 1000 XLM in stroops (7 decimals)
  startTime: Math.floor(Date.now() / 1000),
  cliffTime: Math.floor(Date.now() / 1000) + 30 * 86_400,
  endTime: Math.floor(Date.now() / 1000) + 365 * 86_400,
  clawbackEnabled: true,
});

// Sign with Freighter (window.stellar.signTransaction) and submit.
await client.signAndSend(prepared, wallet.signTransaction);

// Claim (signed by beneficiary):
const claim = await client.prepareClaim({ beneficiary: wallet.address, vestingId: 1n });
await client.signAndSend(claim, wallet.signTransaction);

// Clawback (signed by creator; returns only unvested tokens):
const clawback = await client.prepareClawback({ creator: wallet.address, vestingId: 1n });
await client.signAndSend(clawback, wallet.signTransaction);

// Or submit an XDR already signed by a wallet:
await client.submitSignedTransaction(signedEnvelopeXdr);
```

`signAndSend` simulates, signs, submits, and polls `getTransaction` for up to
two minutes, returning `{ hash, status, ledger? }`. `submitSignedTransaction`
takes a wallet-signed envelope XDR and waits the same way.

### Client-side schedule math (pure, integer-only)

```ts
// Vested at `now` per the cliff + linear schedule.
const vested = YieldStreamVestingClient.vestedAt(schedule, nowSeconds);
// Claimable right now: vested - claimed - revoked, never negative.
const claimable = YieldStreamVestingClient.claimableAt(schedule, nowSeconds);
// Unvested portion — what a creator clawback can return.
const clawbackable = YieldStreamVestingClient.clawbackableAt(schedule, nowSeconds);
```

### Amount helpers (no floats)

```ts
const stroops = YieldStreamVestingClient.parseAmountUnits("1000.50", 7); // 10005000n
const display = YieldStreamVestingClient.formatAmountUnits(10005000n, 7); // "1000.50"
```

### Wallet helpers

```ts
YieldStreamVestingClient.isWalletAvailable(); // Freighter (window.stellar) present?
const freighterSigner = YieldStreamVestingClient.getFreighter(); // SEP-43 callback

// Dev-only smoke-test signer (never with mainnet/live funds):
const devSigner = YieldStreamVestingClient.devKeypairSigner(secretKey, env.networkPassphrase);

YieldStreamVestingClient.isValidAccount("G…"); // StrKey ed25519 check
YieldStreamVestingClient.isValidContract("C…"); // StrKey contract check
YieldStreamVestingClient.formatAddress("GC…"); // GC……ABCD for display
```

### Types

`VestingSchedule`: `{ id, creator, beneficiary, token, totalAmount, startTime,
cliffTime, endTime, clawbackEnabled, claimedAmount, revokedVested }` — times are
unix seconds, amounts are `bigint` minor units. `PreparedVestingTx` carries the
unsigned envelope XDR, network passphrase, and the signing account's public key.

## 3. Entry points and actor semantics

Matches the `YieldStreamVesting` contract entrypoints:

- `create_vesting(creator, beneficiary, token, total_amount, start_time,
  cliff_time, end_time, clawback_enabled)` — signed by `creator`; escrows
  `total_amount`.
- `claim(beneficiary, vesting_id)` — signed by `beneficiary`; transfers
  `vested(now) - claimed`.
- `clawback(creator, vesting_id)` — signed by `creator`; returns only unvested
  tokens and snapshots `revoked_vested` so earned vested tokens remain
  claimable.
- Views: `get_vesting(vesting_id)`, `get_vesting_count()`,
  `vested_amount(vesting_id, timestamp)`, `claimable_amount(vesting_id,
  timestamp)`.

## 4. Live testnet verification

- Network: Stellar Testnet (`Test SDF Network ; September 2015`).
- Distributor contract (existing):
  `CC25WDHZ7SQC2UMZJHIPYM2U5ROYFXVDZMP3THMIL3IJY6HOCGGX2FPG`
  — https://stellar.expert/explorer/testnet/contract/CC25WDHZ7SQC2UMZJHIPYM2U5ROYFXVDZMP3THMIL3IJY6HOCGGX2FPG
- Vesting contract: set `NEXT_PUBLIC_VESTING_CONTRACT_ID` after the
  `YieldStreamVesting` contract is deployed on Testnet, then verify at
  `https://stellar.expert/explorer/testnet/contract/<VESTING_CONTRACT_ID>`.
- Every submitted transaction links to
  `https://stellar.expert/explorer/testnet/tx/<HASH>` from the dashboard.

Verify end-to-end on Testnet: create a schedule with the creator wallet, watch
`get_vesting_count` increment, check `vested_amount` / `claimable_amount`
against the dashboard progress bars as time passes, claim as the beneficiary,
and clawback (while enabled) as the creator to confirm only unvested tokens are
returned.
