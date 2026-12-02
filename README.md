<div align="center">
<img src="./app/icon.svg" alt="YieldStream logo" width="80" height="80" />

# YieldStream App

[![CI](https://github.com/yieldstream-org/yieldstream-app/actions/workflows/ci.yml/badge.svg)](https://github.com/yieldstream-org/yieldstream-app/actions/workflows/ci.yml)
[![Deployed](https://img.shields.io/badge/live-yieldstream--protocol.vercel.app-5eead4)](https://yieldstream-protocol.vercel.app)
[![License](https://img.shields.io/badge/license-MIT%20OR%20Apache--2.0-blue.svg)](#license)

[Contract](https://github.com/yieldstream-org/yieldstream-contract) · [SDK](https://github.com/yieldstream-org/yieldstream-sdk) · [Protocol Docs](https://yieldstream-protocol.vercel.app/docs) · [Issues](https://github.com/yieldstream-org/yieldstream-app/issues)

</div>

Web interface for the [YieldStream
protocol](https://github.com/yieldstream-org/yieldstream-contract) — a
multi-tenant Merkle distributor on Stellar/Soroban.

Two surfaces:

- **Landing / protocol docs** — how the root-commit + proof-claim model works
- **Issuer dashboard + claim UI** — campaign creation (recipient CSV →
  Merkle root → escrow) and wallet-connected claims via Freighter, plus the
  vesting schedules dashboard (cliff + linear vesting with creator clawback)
  at `/dashboard`

**Status:** the landing page is live at
[yieldstream-protocol.vercel.app](https://yieldstream-protocol.vercel.app),
auto-deployed on push to `main`. The dashboard consumes
[`@stellar/stellar-sdk`](https://github.com/stellar/js-stellar-sdk) to call
the deployed `YieldStreamVesting` contract on Stellar Testnet.

## Development

```bash
npm install
npm run dev         # http://localhost:3000
npm run typecheck
npm run build
```

### Environment setup

Create `.env.local` (gitignored) with the Stellar Testnet configuration — see
[`docs/APP_SDK.md`](docs/APP_SDK.md) for the full variable list and SDK usage
examples:

```bash
NEXT_PUBLIC_STELLAR_NETWORK=testnet
NEXT_PUBLIC_SOROBAN_RPC_URL=https://soroban-testnet.stellar.org
NEXT_PUBLIC_NETWORK_PASSPHRASE="Test SDF Network ; September 2015"
NEXT_PUBLIC_DISTRIBUTOR_CONTRACT_ID=CC25WDHZ7SQC2UMZJHIPYM2U5ROYFXVDZMP3THMIL3IJY6HOCGGX2FPG
NEXT_PUBLIC_VESTING_CONTRACT_ID=<deployed YieldStreamVesting testnet contract ID>
```

Never commit `.env*` files. `NEXT_PUBLIC_VESTING_CONTRACT_ID` must be set once
the `YieldStreamVesting` contract is deployed on Testnet; the dashboard reads
schedules from that contract.

## Contributing

Pick a labeled issue in this repo (tiers 100/150/200), comment for
assignment, open a PR against `main`. CI runs typecheck + build. Client-side
hashing must stay byte-identical with the contract — conformance is enforced
through the vendored test vectors in the SDK repo.

## Documentation

- [Protocol documentation site](https://yieldstream-protocol.vercel.app/docs)
  — mechanics, contract reference, issuer and recipient guides, developer setup.
  Source lives in this repo under [`app/docs/`](app/docs).
- [App SDK integration](docs/APP_SDK.md) — environment variables, SDK usage
  examples, and live Testnet verification notes for the vesting dashboard.
- [Contributing guide](CONTRIBUTING.md)
- [Code of conduct](CODE_OF_CONDUCT.md)
- [Security policy](SECURITY.md)
- [Open issues](https://github.com/yieldstream-org/yieldstream-app/issues)

## Maintainers

| | |
|---|---|
| Owner / lead | [@CHASE3020](https://github.com/CHASE3020) |
| Triage | Applications and PRs answered within 48h, review within 5 days |
| Security | [Private disclosure](https://github.com/yieldstream-org/yieldstream-app/security/advisories/new) — see [SECURITY.md](SECURITY.md) |

## Contributors

<a href="https://contrib.rocks/image?repo=yieldstream-org/yieldstream-app">
<img src="https://contrib.rocks/image?repo=yieldstream-org/yieldstream-app" alt="Contributors" />
</a>

## License

Dual MIT / Apache-2.0, at your option.
