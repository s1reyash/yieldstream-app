# YieldStream Vesting — End-to-End Demo Script

**Purpose:** A concise, **unedited** screen capture proving the stack works
together: wallet connect → create vesting schedule → inspect cliff/linear
progress → claim / clawback → verify transaction hash on Stellar Testnet
explorer.

Record in **one continuous take**. Do not cut or splice. If you make a mistake,
start the recording over from the beginning.

---

## Prerequisites (do before hitting record)

- [ ] `YieldStreamVesting` contract is deployed on Stellar Testnet.
- [ ] `NEXT_PUBLIC_VESTING_CONTRACT_ID` and `NEXT_PUBLIC_DISTRIBUTOR_CONTRACT_ID`
  are set in Vercel and the app has been redeployed to production.
- [ ] You have a funded Testnet identity (Freighter extension or a secret key
  for dev mode).
- [ ] Open these links in advance so you can paste them without searching:
  - Live app: `https://yieldstream-protocol.vercel.app/dashboard`
  - Distributor contract: `https://stellar.expert/explorer/testnet/contract/CC25WDHZ7SQC2UMZJHIPYM2U5ROYFXVDZMP3THMIL3IJY6HOCGGX2FPG`
  - Vesting contract: `https://stellar.expert/explorer/testnet/contract/<VESTING_ID>`
  - SDK repo: `https://github.com/yieldstream-org/yieldstream-sdk`
  - Contract repo: `https://github.com/yieldstream-org/yieldstream-contract`

---

## Recording checklist

| # | Action | What to show on screen |
|---|--------|------------------------|
| 1 | Open the live app dashboard | Navigate to `/dashboard`. Show the "Vesting dashboard — Testnet" heading and the empty/no-schedules state. |
| 2 | Connect wallet | Click "Connect Freighter" (or "Use dev secret key" → enter seed → connect). Show the connected address chip in the wallet bar. |
| 3 | Create a vesting schedule | Click "Create vesting schedule". Fill in: beneficiary, token (native XLM), amount (e.g. 1000), start time (now), cliff time (+30 days), end time (+365 days), creator clawback enabled. Click "Create vesting schedule". |
| 4 | Sign & submit | Click "Sign & submit on Testnet". Show the signing prompt (Freighter) or dev-key confirmation. Wait for "Vesting schedule created" with the new ID. |
| 5 | Inspect the new schedule | The schedule card appears. Show: creator, beneficiary, token, total escrowed, start/cliff/end timestamps, vested 0%, claimable 0, clawbackable = full amount. |
| 6 | Advance time (optional but powerful) | If using dev mode or a local clock, show how vested % grows as time passes between cliff and end. |
| 7 | Claim as beneficiary | With the beneficiary wallet connected, click "Claim". Sign and submit. Show the card update: claimedAmount increases, claimable drops. |
| 8 | Clawback as creator (while enabled) | With the creator wallet connected, click "Clawback". Sign and submit. Show: only unvested tokens returned; revokedVested snapshots so already-earned tokens remain claimable. |
| 9 | Verify on explorer | Click "View transaction on stellar.expert" for the create/claim/clawback tx. Show the Testnet transaction page with status SUCCESS and the contract ID. |
| 10 | Close | Return to the dashboard. Show the final state of all schedules. |

**Total target length:** 3–5 minutes.

---

## URLs to verify before submitting

- [ ] Live app loads at `https://yieldstream-protocol.vercel.app/dashboard`
- [ ] `https://github.com/yieldstream-org/yieldstream-app` opens
- [ ] `https://github.com/yieldstream-org/yieldstream-contract` opens
- [ ] `https://github.com/yieldstream-org/yieldstream-sdk` opens
- [ ] `https://yieldstream-protocol.vercel.app/docs` opens
- [ ] `https://stellar.expert/explorer/testnet/contract/<VESTING_ID>` resolves
- [ ] Transaction links from the demo resolve to SUCCESS on stellar.expert testnet

---

## After recording

1. Upload the video (YouTube unlisted or GitHub release asset).
2. Paste the video link into the repo README and the submission form.
3. Confirm no `.env` files or secret keys appear anywhere in the video frame.
