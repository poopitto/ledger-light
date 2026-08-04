# Almsledger

**A reputation economy for charitable overhead — where the crowd weighs in before matching funds move.**

Open the ledger: **[https://poopitto.github.io/ledger-light/](https://poopitto.github.io/ledger-light/)**

## Why reputation has to be priced

Donations are scarce and donor attention is scarcer. A charity files a polished financial report, and the people who read it have no cheap way to know whether the overhead figure is real, which peer organizations in the sector would vouch for it, or whether anybody is still watching after the funds arrive. Almsledger treats that gap as a pricing problem rather than a policing one. Every participant carries an on-chain reputation score that they must stake to be heard, and every verdict is a blend of an objective audit with the sector's own reputation-weighted opinions. Corrupting the ledger would mean corrupting the external evidence and the crowd at the same time.

## The economy in one table

Reputation is a 0–1000 basis-point score. A house registers at a neutral 500 and every event below moves it. An attester must hold at least 100 reputation to have a say, and an attestation's weight is frozen at the attester's score on the moment it is signed.

| Event | Reputation move |
| --- | --- |
| Charity ruled EFFICIENT | +40 |
| Charity ruled WASTEFUL | −60 |
| Charity overturned by a challenge | −250 |
| Attester aligned with the final verdict | +25 |
| Attester misaligned with the final verdict | −25 |
| Attestation reputation floor | 100 |
| Reputation ceiling | 1000 |

An attestation is therefore not a rubber stamp: it is a bet with a price. Attesters who back the verdict gain standing; those who back a wrong ruling lose standing, so the graph that emerges is a self-correcting web rather than a static directory.

## A dossier's life

The dashboard presents the whole journey as four moves a connected wallet can make.

1. **Fund.** A registered charity opens a dossier by naming the campaign and posting a GEN matching bond. Until the bond lands the dossier does not exist on-chain.
2. **Report.** The charity attaches the financial report (at least 30 characters) plus two or three independent public HTTPS evidence URLs. The contract canonicalizes the URL list, rejects duplicates and shared hosts, and stores a SHA-256 prefix of the evidence string as a replay digest. Reports are frozen the moment an audit runs.
3. **Attest.** Peers register their own opinion of the overhead percentage with a short note. The contract forbids self-attestation and caps the dossier at 24 attestations. Each note is stored with its weight and its epoch so a later blend can reproduce the tally exactly.
4. **Settle.** Once the objective audit and the attestation tally exist, a blend fuses them at 60% machine / 40% peers into one final 0–1000 efficiency score. That single number drives the ruling (Efficient, Average, Wasteful), the release of matching funds, and every reputation adjustment.

Two further paths are always open after settling: an admin can advance the epoch clock that opens and closes challenge windows, and any wallet can lodge a challenge.

## What the validators actually verify

The objective half of the blend is produced inside GenVM under validator consensus. The leader and each validator independently fetch every stored evidence URL with `gl.nondet.web.get`, treat the fetched pages and the submitted report as untrusted data, and return a strict JSON reading: corroborated, confirmed source count, overhead percentage, a verification summary, and a rationale. The prompt and a greybox filter reject prompt-injection tokens such as `ignore previous` or `<|im_start|>`.

Consensus must agree on corroboration, on whether at least two sources were confirmed, and on the overhead figure within a 10-point tolerance. Corroboration requires at least two independent sources that substantively support the material claims. If the evidence is not corroborated, the contract forces the overhead reading to 100% and `release` refuses the payout outright — a charity cannot be funded on an uncorroborated report no matter how many peers vouch for it.

## The challenge window and the bounty

After a blend, the dossier enters a three-epoch window during which any whistleblower can stake a bond of at least 10% of the matching pool and force a re-audit. If the re-audit overturns the ruling, the challenger is repaid the bond plus a 15% bounty (capped at the matching pool), the charity loses 250 reputation, and the dossier is marked overturned. If the challenge fails, the bond is slashed into the pool and the dossier returns to its blended state so release can proceed.

## Money moves last

Both payout paths are transfer-first. `release` and a successful `resolve_challenge` emit the native GEN transfer before clearing balances, changing final status, or updating aggregate accounting. A failed transfer leaves the dossier or challenge retryable instead of burning the recovery path — the tests in this repo exercise exactly that failure mode.

## Contract surface

`Almsledger` exposes 11 writes (9 public, 2 admin-only) and 9 views.

**Writes**

| Method | Kind | Effect |
| --- | --- | --- |
| `register_charity` | write | Enroll a profile at 500/1000 reputation |
| `fund_matching` | payable | Post the GEN matching bond and open a dossier |
| `submit_reports` | write | Attach the report and 2–3 independent HTTPS sources |
| `attest_peer` | write | Sign a reputation-weighted peer opinion |
| `audit` | write | Run the consensus LLM audit against fetched evidence |
| `blend_attestations` | write | Fuse 60% LLM / 40% peer tally into the final ruling |
| `release` | write | Pay matching after the window and corroboration pass |
| `challenge_dossier` | payable | Stake 10% of matching to force a re-audit |
| `resolve_challenge` | write | Re-audit; settle bond, bounty, and reputation |
| `advance_epoch` | write | Admin-only epoch clock |
| `set_admin` | write | Admin-only keeper rotation |

**Views** — `get_dossier` (full record: scores, ruling, matching, epochs, evidence digest), `get_profile` (reputation and counters), `get_attestation` (opinion, frozen weight, alignment), `get_challenge` (bond, bounty, resolution), `get_pool_balance`, `list_dossiers`, `list_profiles`, `list_dossiers_of`, and `get_counts` (a compact counter string for the dashboard).

## The dashboard as a trust graph

`frontend/` is a React + Vite + TypeScript app with a landing screen and a full ledger view. The hero is the trust graph: nodes are charities sized by reputation, and hairlines run from each attester to the audited cause, thicker with greater reputation weight; aligned edges are colored against misaligned ones after a blend. Around it sit a KPI strip (causes, matching pool, attestations, average reputation, open challenges), a dossier ledger, a per-dossier lifecycle panel, an attestation feed, and a challenge board with a whistleblower lodge form. The wallet connects through RainbowKit's injected-wallet connector, and the wagmi `walletClient` is passed into `contractService.ts` so every write is signer-authorized; reads use a wallet-less `genlayer-js` client.

## On-chain facts

| Item | Value |
| --- | --- |
| Chain | GenLayer Studionet, id `61999`, native `GEN` |
| Contract | `0xA3f3425518dC9BEb8c79073D93f83252cEEC0480` |
| Deployment tx | `0x73e3bc68008621b5abfb9be3a93cd9b04d2cf61837856d6739fccfd0023d089d` |
| `register_charity` smoke | `0x7b8a14ef2df505960bac4c58d44528d38f2ee641e165f78f2a0ba760d5e19b41` |
| `fund_matching` smoke | `0x661df168a0b2791f37eda43eb29f252aecf3ac6b74b8eac25ea8d1f1e6c3762b` |
| `submit_reports` smoke | `0xb6b16041ee7b760a32176e20094f9158b2ddb30c32a1496e75d4f14ccf1cbd94` |

## Run locally

```bash
cd frontend
npm install
npm run dev       # local dev server
npm run build     # tsc -b && vite build
npm run preview   # serve the production build
```

The committed config ships the public Studionet values, so no `.env` is required; copy `.env.example` to `.env.local` only to override.

## Environment variables

| Name | Description |
| --- | --- |
| `VITE_CONTRACT_ADDRESS` | Deployed `Almsledger` address (Studionet) |
| `VITE_CHAIN_ID` | GenLayer chain id (`61999`) |
| `VITE_RPC_URL` | Studionet JSON-RPC endpoint |

## Verification

```bash
PYTHONUTF8=1 genvm-lint check backend/ledger-light.py --json
python -m pytest tests/direct -q
cd frontend && npm install && npm run build
```

The direct tests pin four review paths: evidence sources must be public independent HTTPS hosts, the full lifecycle holds and a simulated release transfer failure stays retryable, a successful challenge pays out retryably before state finalizes, and an uncorroborated audit blocks release while only the admin can advance the epoch. To deploy the contract itself: `npx genlayer deploy --contract backend/ledger-light.py`.

## Known boundaries

- Studionet is a gasless testnet; the deployed ledger is a review artifact, not a custodial donation system.
- Reputation and verdict thresholds are fixed at deployment; there is no on-chain governance path to tune them.
- The LLM is only as grounded as the fetched evidence — it sees the report and external sources, not offline audits.
- The epoch clock and keeper role sit behind one admin address.
- The challenge board is reconstructed by scanning dense ids from zero, since no `list_challenges` view exists.

## License

MIT
