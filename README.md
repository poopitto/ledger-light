# Almsledger

Reputation-graph audit for charity financial reports on [GenLayer](https://genlayer.com). A charity opens a dossier with a matching bond; an objective LLM scores the report's overhead, peer charities attest for or against it weighted by their own on-chain reputation, and the two signals blend under validator consensus into a final efficiency score that a challenge window and whistleblower bounty can still overturn.

## How it works

Before any matching payout, the contract requires 2-3 independent public HTTPS
sources. Every validator fetches those pages inside GenVM, compares them with the
submitted report, and must agree that the material claims are corroborated.
Uncorroborated dossiers are forced to a zero efficiency signal and `release`
rejects them explicitly.

1. Register a charity profile (it starts at 500/1000 reputation) and fund a dossier with a GEN matching bond.
2. Submit the financial report. An objective LLM audit returns an overhead percentage and maps it to a 0–1000 efficiency score.
3. Peer charities attest for or against the report; each attestation is weighted by the attester's own reputation, frozen at signing time.
4. Blend: the final score fuses the LLM reading (60%) with the reputation-weighted attestation tally (40%); the ruling sets the charity's and attesters' reputation gains and losses.
5. Release or challenge: an efficient verdict releases the matching after a 3-epoch window, within which a whistleblower can bond 10% to force a re-audit and collect the bond plus a 15% bounty if the ruling overturns.

## Architecture

```
backend/ledger-light.py   GenLayer Intelligent Contract (Python, runs on the GenVM)
frontend/                 React + Vite + TypeScript dashboard (genlayer-js)
```

A single 0–1000 score carries both the LLM's objective overhead reading and the reputation-weighted peer tally, so one number drives the ruling, the matching release, and every reputation adjustment, and the contract keeps the full dossier and attestation history on-chain for the dashboard to read.

## Live deployment

- **Network**: GenLayer Studionet (chain id 61999)
- **Contract**: `0xA0B298C876137a5F7C53E41cC8AF090aB5889AE0`
- **App**: https://poopitto.github.io/ledger-light/

## Run locally

```bash
cd frontend
npm install
npm run dev
npm run build
```

The committed `.env` holds the public Studionet config; no secrets are required. Copy `.env.example` to `.env.local` only to override.

## Environment variables

| Name | Required | Description |
|------|----------|-------------|
| `VITE_CONTRACT_ADDRESS` | yes | Deployed Almsledger contract on Studionet |
| `VITE_CHAIN_ID` | yes | GenLayer chain id (61999) |
| `VITE_RPC_URL` | yes | Studionet JSON-RPC endpoint |

## Deploy the contract

```bash
npx genlayer deploy --contract backend/ledger-light.py
```

## Contract methods (`Almsledger`)

| Method | Type | Description |
|--------|------|-------------|
| `register_charity` | write | Create a charity profile (starts at 500/1000 reputation) so it can fund dossiers and attest. |
| `fund_matching` | payable | Open a dossier by posting a GEN matching bond; returns the new dossier id. |
| `submit_reports` | write | Attach the report and 2-3 independent public HTTPS evidence URLs. |
| `attest_peer` | write | A peer charity stakes a reputation-weighted opinion of the dossier's overhead. |
| `audit` | write | Validators independently fetch external sources, corroborate claims, and agree on the overhead result. |
| `blend_attestations` | write | Fuse the LLM score with the reputation-weighted attestation tally into the final ruling. |
| `release` | write | Release matching only after the challenge window and successful external corroboration. |
| `challenge_dossier` | payable | Stake a bond to force a re-audit of a blended dossier within the challenge window. |
| `resolve_challenge` | write | Re-audit the dossier and settle bond, bounty, and reputation on the new verdict. |
| `advance_epoch` | write | Admin advances the epoch clock that opens and closes challenge windows. |
| `set_admin` | write | Rotate the admin/keeper address. |
| `get_dossier` | view | Full dossier record: scores, ruling, matching, and lifecycle epochs. |
| `get_profile` | view | Charity profile: reputation and dossier/attestation counters. |
| `get_attestation` | view | A single attestation's opinion, frozen weight, and alignment. |
| `get_challenge` | view | A challenge's bond, bounty, and resolution state. |
| `get_pool_balance` | view | Total wei held across matching bonds and challenge stakes. |
| `list_dossiers` | view | All dossier ids. |
| `list_profiles` | view | All registered charity addresses. |
| `list_dossiers_of` | view | Dossier ids opened by an address. |
| `get_counts` | view | Compact counter string for the dashboard. |

## License

MIT
