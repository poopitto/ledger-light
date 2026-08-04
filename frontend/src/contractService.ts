import { createClient, createAccount } from "genlayer-js";
import { studionet } from "genlayer-js/chains";
import { TransactionStatus } from "genlayer-js/types";
import type { WalletClient } from "viem";
import { CONTRACT_ADDRESS } from "./chain";

type Hex = `0x${string}`;
type ConnectedWallet = WalletClient & {
  account: { address: Hex };
  transport: {
    request: (args: { method: string; params?: unknown[] }) => Promise<unknown>;
  };
};
const TIMEOUT_MS = 240_000;

// ── Domain vocabulary ───────────────────────────────────────────────────────
export type Ruling =
  | "EFFICIENT"
  | "AVERAGE"
  | "WASTEFUL"
  | "OVERTURNED"
  | "";

// Dossier lifecycle (matches contract u8 status codes).
export const STATUS_LABEL = [
  "FUNDED",
  "REPORTED",
  "AUDITED",
  "BLENDED",
  "RELEASED",
  "CHALLENGED",
  "OVERTURNED",
] as const;

export const STATUS = {
  FUNDED: 0,
  REPORTED: 1,
  AUDITED: 2,
  BLENDED: 3,
  RELEASED: 4,
  CHALLENGED: 5,
  OVERTURNED: 6,
} as const;

// Contract economic constants (mirrored for client-side gating).
export const SCORE_MAX = 1000;
export const CHALLENGE_WINDOW_EPOCHS = 3;
export const CHALLENGE_BOND_BPS_OF_MATCHING = 1000; // 10% of matching
export const WHISTLEBLOWER_BOUNTY_BPS = 1500; // 15% of matching

// ── Types ───────────────────────────────────────────────────────────────────
export interface DossierView {
  dossierId: number;
  charity: string;
  name: string;
  reports: string;
  matching: string; // wei (string to keep bigint precision)
  status: number;
  llmOverheadPct: number;
  llmEfficiencyScore: number;
  attestationTallyScore: number;
  attestationWeightTotal: number;
  efficiencyScore: number;
  ruling: Ruling;
  rationale: string;
  attestationIds: number[];
  auditedEpoch: number;
  blendedEpoch: number;
  releasedEpoch: number;
  overturnedEpoch: number;
  evidenceUrls: string;
  evidenceDigest: string;
  evidenceCorroborated: boolean;
  evidenceSourcesConfirmed: number;
  verificationSummary: string;
}
export interface DossierRow extends DossierView {
  id: number;
}

export interface ProfileView {
  address: string;
  name: string;
  reputationScore: number;
  attestationsGiven: number;
  attestationsReceived: number;
  dossiersSubmitted: number;
  dossiersEfficient: number;
  dossiersOverturned: number;
  registeredEpoch: number;
}
export interface ProfileRow extends ProfileView {
  hex: string;
}

export interface AttestationView {
  attestationId: number;
  attester: string;
  dossierId: number;
  opinionPct: number;
  weightBps: number;
  text: string;
  epoch: number;
  aligned: boolean;
}

export interface ChallengeView {
  challengeId: number;
  challenger: string;
  dossierId: number;
  bond: string; // wei
  openedEpoch: number;
  resolved: boolean;
  succeeded: boolean;
  bountyPaid: string; // wei
  rationale: string;
}
export interface ChallengeRow extends ChallengeView {
  id: number;
}

export interface Counts {
  nextDossierId: number;
  auditedCount: number;
  releasedCount: number;
  overturnedCount: number;
  epoch: number;
  nextAttestationId: number;
}

// ── Clients ──────────────────────────────────────────────────────────────---
function readClient() {
  return createClient({ chain: studionet, account: createAccount() });
}
function requireConnectedWallet(wallet: WalletClient | undefined): ConnectedWallet {
  if (!wallet?.account?.address) {
    throw new Error("Connect a wallet before sending a transaction.");
  }
  if (typeof wallet.transport?.request !== "function") {
    throw new Error("Connected wallet does not expose an EIP-1193 request signer.");
  }
  return wallet as ConnectedWallet;
}
function writeClient(wallet: WalletClient | undefined) {
  const signer = requireConnectedWallet(wallet);
  return createClient({
    chain: studionet,
    account: signer.account.address,
    provider: {
      request: (args: { method: string; params?: unknown[] }) =>
        signer.transport.request(args),
    },
  });
}

async function waitAccepted(client: any, hash: Hex) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("Transaction timed out")), TIMEOUT_MS);
  });
  try {
    await Promise.race([
      client.waitForTransactionReceipt({
        hash: hash as never,
        status: TransactionStatus.ACCEPTED,
        interval: 5000,
        retries: 64,
      }),
      timeout,
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

// Defensive accessor: contract returns may arrive as dicts (objects) or as
// positional lists depending on serialisation. pick() handles both.
function pick(obj: any, key: string, idx: number): any {
  if (obj == null) return undefined;
  if (Array.isArray(obj)) return obj[idx];
  if (typeof obj === "object" && key in obj) return obj[key];
  return undefined;
}
function numArr(v: any): number[] {
  if (!Array.isArray(v)) return [];
  return v.map((x) => Number(x) || 0);
}
function strArr(v: any): string[] {
  if (!Array.isArray(v)) return [];
  return v.map((x) => String(x));
}

// ── Bond / GEN helpers ───────────────────────────────────────────────────---
export const WEI_PER_GEN = 1_000_000_000_000_000_000n;

export function genToWei(gen: string): bigint {
  const t = (gen || "").trim();
  if (!t) return 0n;
  const neg = t.startsWith("-");
  const body = neg ? t.slice(1) : t;
  const [whole, frac = ""] = body.split(".");
  const fracPadded = (frac + "0".repeat(18)).slice(0, 18);
  const value =
    BigInt(whole || "0") * WEI_PER_GEN + BigInt(fracPadded || "0");
  return neg ? -value : value;
}

export function weiToGen(wei: string | bigint, dp = 4): string {
  let v: bigint;
  try {
    v = typeof wei === "bigint" ? wei : BigInt(wei || "0");
  } catch {
    return "0";
  }
  const whole = v / WEI_PER_GEN;
  const frac = v % WEI_PER_GEN;
  const fracStr = frac.toString().padStart(18, "0").slice(0, dp).replace(/0+$/, "");
  return fracStr ? `${whole}.${fracStr}` : `${whole}`;
}

// Minimum challenge bond = 10% of the dossier matching pool (in wei).
export function requiredChallengeBondWei(matchingWei: string | bigint): bigint {
  let m: bigint;
  try {
    m = typeof matchingWei === "bigint" ? matchingWei : BigInt(matchingWei || "0");
  } catch {
    return 0n;
  }
  return (m * BigInt(CHALLENGE_BOND_BPS_OF_MATCHING)) / 10_000n;
}

// ── WRITES ───────────────────────────────────────────────────────────────---
export async function registerCharity(wallet: WalletClient | undefined, name: string): Promise<void> {
  const wc = writeClient(wallet);
  const h = (await wc.writeContract({
    address: CONTRACT_ADDRESS as Hex,
    functionName: "register_charity",
    args: [name.trim()],
    value: 0n,
  })) as Hex;
  await waitAccepted(wc, h);
}

export async function fundMatching(
  wallet: WalletClient | undefined,
  name: string,
  matchingWei: bigint
): Promise<number> {
  const wc = writeClient(wallet);
  const h = (await wc.writeContract({
    address: CONTRACT_ADDRESS as Hex,
    functionName: "fund_matching",
    args: [name.trim()],
    value: matchingWei,
  })) as Hex;
  await waitAccepted(wc, h);
  const c = await getCounts();
  return c.nextDossierId - 1;
}

export async function submitReports(
  wallet: WalletClient | undefined,
  dossierId: number,
  reportsText: string,
  evidenceUrls: string
): Promise<void> {
  const wc = writeClient(wallet);
  const h = (await wc.writeContract({
    address: CONTRACT_ADDRESS as Hex,
    functionName: "submit_reports",
    args: [dossierId, reportsText, evidenceUrls],
    value: 0n,
  })) as Hex;
  await waitAccepted(wc, h);
}

export async function audit(wallet: WalletClient | undefined, dossierId: number): Promise<void> {
  const wc = writeClient(wallet);
  const h = (await wc.writeContract({
    address: CONTRACT_ADDRESS as Hex,
    functionName: "audit",
    args: [dossierId],
    value: 0n,
  })) as Hex;
  await waitAccepted(wc, h);
}

export async function attestPeer(
  wallet: WalletClient | undefined,
  dossierId: number,
  opinionPct: number,
  text: string
): Promise<number> {
  const wc = writeClient(wallet);
  const h = (await wc.writeContract({
    address: CONTRACT_ADDRESS as Hex,
    functionName: "attest_peer",
    args: [dossierId, Math.round(opinionPct), text],
    value: 0n,
  })) as Hex;
  await waitAccepted(wc, h);
  const c = await getCounts();
  return c.nextAttestationId - 1;
}

export async function blendAttestations(wallet: WalletClient | undefined, dossierId: number): Promise<void> {
  const wc = writeClient(wallet);
  const h = (await wc.writeContract({
    address: CONTRACT_ADDRESS as Hex,
    functionName: "blend_attestations",
    args: [dossierId],
    value: 0n,
  })) as Hex;
  await waitAccepted(wc, h);
}

export async function release(wallet: WalletClient | undefined, dossierId: number): Promise<void> {
  const wc = writeClient(wallet);
  const h = (await wc.writeContract({
    address: CONTRACT_ADDRESS as Hex,
    functionName: "release",
    args: [dossierId],
    value: 0n,
  })) as Hex;
  await waitAccepted(wc, h);
}

export async function challengeDossier(
  wallet: WalletClient | undefined,
  dossierId: number,
  rationale: string,
  bondWei: bigint
): Promise<number> {
  const wc = writeClient(wallet);
  const h = (await wc.writeContract({
    address: CONTRACT_ADDRESS as Hex,
    functionName: "challenge_dossier",
    args: [dossierId, rationale],
    value: bondWei,
  })) as Hex;
  await waitAccepted(wc, h);
  const c = await getCounts();
  // next_challenge_id is not in get_counts; caller can refresh challenge list.
  return c.nextDossierId; // best-effort; UI refreshes via lists
}

export async function resolveChallenge(wallet: WalletClient | undefined, challengeId: number): Promise<void> {
  const wc = writeClient(wallet);
  const h = (await wc.writeContract({
    address: CONTRACT_ADDRESS as Hex,
    functionName: "resolve_challenge",
    args: [challengeId],
    value: 0n,
  })) as Hex;
  await waitAccepted(wc, h);
}

export async function advanceEpoch(wallet: WalletClient | undefined): Promise<void> {
  const wc = writeClient(wallet);
  const h = (await wc.writeContract({
    address: CONTRACT_ADDRESS as Hex,
    functionName: "advance_epoch",
    args: [],
    value: 0n,
  })) as Hex;
  await waitAccepted(wc, h);
}

export async function setAdmin(wallet: WalletClient | undefined, newAdmin: string): Promise<void> {
  const wc = writeClient(wallet);
  const h = (await wc.writeContract({
    address: CONTRACT_ADDRESS as Hex,
    functionName: "set_admin",
    args: [newAdmin],
    value: 0n,
  })) as Hex;
  await waitAccepted(wc, h);
}

// ── VIEWS ────────────────────────────────────────────────────────────────---
export async function getDossier(dossierId: number): Promise<DossierView> {
  const r: any = await readClient().readContract({
    address: CONTRACT_ADDRESS as Hex,
    functionName: "get_dossier",
    args: [dossierId],
  });
  return {
    dossierId: Number(pick(r, "dossier_id", 0) ?? dossierId),
    charity: String(pick(r, "charity", 1) ?? ""),
    name: String(pick(r, "name", 2) ?? ""),
    reports: String(pick(r, "reports", 3) ?? ""),
    matching: String(pick(r, "matching", 4) ?? "0"),
    status: Number(pick(r, "status", 5) ?? 0),
    llmOverheadPct: Number(pick(r, "llm_overhead_pct", 6) ?? 0),
    llmEfficiencyScore: Number(pick(r, "llm_efficiency_score", 7) ?? 0),
    attestationTallyScore: Number(pick(r, "attestation_tally_score", 8) ?? 0),
    attestationWeightTotal: Number(pick(r, "attestation_weight_total", 9) ?? 0),
    efficiencyScore: Number(pick(r, "efficiency_score", 10) ?? 0),
    ruling: String(pick(r, "ruling", 11) ?? "") as Ruling,
    rationale: String(pick(r, "rationale", 12) ?? ""),
    attestationIds: numArr(pick(r, "attestation_ids", 13)),
    auditedEpoch: Number(pick(r, "audited_epoch", 14) ?? 0),
    blendedEpoch: Number(pick(r, "blended_epoch", 15) ?? 0),
    releasedEpoch: Number(pick(r, "released_epoch", 16) ?? 0),
    overturnedEpoch: Number(pick(r, "overturned_epoch", 17) ?? 0),
    evidenceUrls: String(pick(r, "evidence_urls", 18) ?? ""),
    evidenceDigest: String(pick(r, "evidence_digest", 19) ?? ""),
    evidenceCorroborated: Boolean(pick(r, "evidence_corroborated", 20) ?? false),
    evidenceSourcesConfirmed: Number(
      pick(r, "evidence_sources_confirmed", 21) ?? 0
    ),
    verificationSummary: String(pick(r, "verification_summary", 22) ?? ""),
  };
}

export async function getProfile(addrHex: string): Promise<ProfileView | null> {
  try {
    const r: any = await readClient().readContract({
      address: CONTRACT_ADDRESS as Hex,
      functionName: "get_profile",
      args: [addrHex],
    });
    return {
      address: String(pick(r, "address", 0) ?? addrHex),
      name: String(pick(r, "name", 1) ?? ""),
      reputationScore: Number(pick(r, "reputation_score", 2) ?? 0),
      attestationsGiven: Number(pick(r, "attestations_given", 3) ?? 0),
      attestationsReceived: Number(pick(r, "attestations_received", 4) ?? 0),
      dossiersSubmitted: Number(pick(r, "dossiers_submitted", 5) ?? 0),
      dossiersEfficient: Number(pick(r, "dossiers_efficient", 6) ?? 0),
      dossiersOverturned: Number(pick(r, "dossiers_overturned", 7) ?? 0),
      registeredEpoch: Number(pick(r, "registered_epoch", 8) ?? 0),
    };
  } catch {
    return null; // unregistered address
  }
}

export async function getAttestation(attestationId: number): Promise<AttestationView> {
  const r: any = await readClient().readContract({
    address: CONTRACT_ADDRESS as Hex,
    functionName: "get_attestation",
    args: [attestationId],
  });
  return {
    attestationId: Number(pick(r, "attestation_id", 0) ?? attestationId),
    attester: String(pick(r, "attester", 1) ?? ""),
    dossierId: Number(pick(r, "dossier_id", 2) ?? 0),
    opinionPct: Number(pick(r, "opinion_pct", 3) ?? 0),
    weightBps: Number(pick(r, "weight_bps", 4) ?? 0),
    text: String(pick(r, "text", 5) ?? ""),
    epoch: Number(pick(r, "epoch", 6) ?? 0),
    aligned: Boolean(pick(r, "aligned", 7) ?? false),
  };
}

export async function getChallenge(challengeId: number): Promise<ChallengeView> {
  const r: any = await readClient().readContract({
    address: CONTRACT_ADDRESS as Hex,
    functionName: "get_challenge",
    args: [challengeId],
  });
  return {
    challengeId: Number(pick(r, "challenge_id", 0) ?? challengeId),
    challenger: String(pick(r, "challenger", 1) ?? ""),
    dossierId: Number(pick(r, "dossier_id", 2) ?? 0),
    bond: String(pick(r, "bond", 3) ?? "0"),
    openedEpoch: Number(pick(r, "opened_epoch", 4) ?? 0),
    resolved: Boolean(pick(r, "resolved", 5) ?? false),
    succeeded: Boolean(pick(r, "succeeded", 6) ?? false),
    bountyPaid: String(pick(r, "bounty_paid", 7) ?? "0"),
    rationale: String(pick(r, "rationale", 8) ?? ""),
  };
}

export async function getPoolBalance(): Promise<string> {
  const r: any = await readClient().readContract({
    address: CONTRACT_ADDRESS as Hex,
    functionName: "get_pool_balance",
    args: [],
  });
  return String(r ?? "0");
}

export async function listDossiers(): Promise<number[]> {
  const r: any = await readClient().readContract({
    address: CONTRACT_ADDRESS as Hex,
    functionName: "list_dossiers",
    args: [],
  });
  return numArr(r);
}

export async function listProfiles(): Promise<string[]> {
  const r: any = await readClient().readContract({
    address: CONTRACT_ADDRESS as Hex,
    functionName: "list_profiles",
    args: [],
  });
  return strArr(r);
}

export async function listDossiersOf(addrHex: string): Promise<number[]> {
  const r: any = await readClient().readContract({
    address: CONTRACT_ADDRESS as Hex,
    functionName: "list_dossiers_of",
    args: [addrHex],
  });
  return numArr(r);
}

export async function getCounts(): Promise<Counts> {
  const r: any = await readClient().readContract({
    address: CONTRACT_ADDRESS as Hex,
    functionName: "get_counts",
    args: [],
  });
  const p = String(r).split("||").map((x) => Number(x) || 0);
  return {
    nextDossierId: p[0] || 0,
    auditedCount: p[1] || 0,
    releasedCount: p[2] || 0,
    overturnedCount: p[3] || 0,
    epoch: p[4] || 0,
    nextAttestationId: p[5] || 0,
  };
}

// ── AGGREGATE LOADERS ──────────────────────────────────────────────────────-
export async function loadDossiers(maxRows = 200): Promise<DossierRow[]> {
  const ids = await listDossiers();
  if (ids.length === 0) return [];
  const slice = ids.slice(-maxRows);
  const rows = await Promise.all(
    slice.map(async (id) => {
      try {
        const d = await getDossier(id);
        return { id, ...d };
      } catch {
        return null;
      }
    })
  );
  return rows.filter((r): r is DossierRow => r !== null).sort((a, b) => b.id - a.id);
}

export async function loadProfiles(): Promise<ProfileRow[]> {
  const hexes = await listProfiles();
  if (hexes.length === 0) return [];
  const rows = await Promise.all(
    hexes.map(async (hex) => {
      try {
        const p = await getProfile(hex);
        return p ? { hex, ...p } : null;
      } catch {
        return null;
      }
    })
  );
  return rows.filter((r): r is ProfileRow => r !== null);
}

export async function loadAttestations(dossiers: DossierRow[]): Promise<AttestationView[]> {
  const ids = Array.from(new Set(dossiers.flatMap((d) => d.attestationIds)));
  if (ids.length === 0) return [];
  const rows = await Promise.all(
    ids.map(async (id) => {
      try {
        return await getAttestation(id);
      } catch {
        return null;
      }
    })
  );
  return rows.filter((r): r is AttestationView => r !== null);
}

// Challenges have no list view; walk dossier_to_challenge indirectly by
// scanning challenge ids 0..max. We derive an upper bound from challenged /
// overturned dossiers count, but scan generously to be safe.
export async function loadChallenges(maxScan = 64): Promise<ChallengeRow[]> {
  const rows: ChallengeRow[] = [];
  for (let id = 0; id < maxScan; id++) {
    try {
      const c = await getChallenge(id);
      rows.push({ id, ...c });
    } catch {
      // First miss after at least one hit means we've passed the end; but ids
      // are dense from 0, so a miss at id===rows.length means stop.
      if (id >= rows.length) break;
    }
  }
  return rows.sort((a, b) => b.id - a.id);
}
