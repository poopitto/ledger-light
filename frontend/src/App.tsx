import { useCallback, useEffect, useMemo, useState } from "react";
import { ConnectButton } from "@rainbow-me/rainbowkit";
import { useAccount, useWalletClient } from "wagmi";
import {
  SealIcon,
  GavelIcon,
  HandHeartIcon,
  CertificateIcon,
  GraphIcon,
  WarningOctagonIcon,
  CoinsIcon,
  ArrowsClockwiseIcon,
  ScrollIcon,
  BuildingsIcon,
  StackIcon,
  ArrowLeftIcon,
  ShieldCheckIcon,
  GaugeIcon,
} from "@phosphor-icons/react";
import { TrustGraph } from "./TrustGraph";
import { Landing } from "./Landing";
import * as svc from "./contractService";
import {
  STATUS,
  STATUS_LABEL,
  type AttestationView,
  type ChallengeRow,
  type DossierRow,
  type ProfileRow,
  type Ruling,
} from "./contractService";

type Hex = `0x${string}`;

const rulingClass = (r: Ruling): string => {
  switch (r) {
    case "EFFICIENT":
      return "tag tag-efficient";
    case "AVERAGE":
      return "tag tag-average";
    case "WASTEFUL":
    case "OVERTURNED":
      return "tag tag-wasteful";
    default:
      return "tag tag-neutral";
  }
};

const short = (h: string) => (h ? `${h.slice(0, 6)}…${h.slice(-4)}` : "—");

export function App() {
  const { address, isConnected } = useAccount();
  const { data: walletClient } = useWalletClient();
  const acct = address as Hex | undefined;

  const [entered, setEntered] = useState(false);

  const [dossiers, setDossiers] = useState<DossierRow[]>([]);
  const [profiles, setProfiles] = useState<ProfileRow[]>([]);
  const [attestations, setAttestations] = useState<AttestationView[]>([]);
  const [challenges, setChallenges] = useState<ChallengeRow[]>([]);
  const [counts, setCounts] = useState<svc.Counts | null>(null);
  const [pool, setPool] = useState("0");
  const [adminHex, setAdminHex] = useState<string>("");

  const [busy, setBusy] = useState<string>("");
  const [notice, setNotice] = useState<string>("");
  const [err, setErr] = useState<string>("");
  const [onlyMine, setOnlyMine] = useState(false);
  const [selectedId, setSelectedId] = useState<number | null>(null);

  const refresh = useCallback(async () => {
    try {
      const [ds, ps, c, pb, ch] = await Promise.all([
        svc.loadDossiers(),
        svc.loadProfiles(),
        svc.getCounts(),
        svc.getPoolBalance(),
        svc.loadChallenges(),
      ]);
      setDossiers(ds);
      setProfiles(ps);
      setCounts(c);
      setPool(pb);
      setChallenges(ch);
      setAttestations(await svc.loadAttestations(ds));
    } catch (e: any) {
      setErr(e?.message || String(e));
    }
  }, []);

  useEffect(() => {
    refresh();
    const t = setInterval(refresh, 30_000);
    return () => clearInterval(t);
  }, [refresh]);

  const myProfile = useMemo(
    () =>
      profiles.find((p) => acct && p.hex.toLowerCase() === acct.toLowerCase()) ||
      null,
    [profiles, acct]
  );

  const isAdmin = useMemo(
    () => !!acct && !!adminHex && acct.toLowerCase() === adminHex.toLowerCase(),
    [acct, adminHex]
  );

  // No admin view exists on-chain; leave adminHex empty so keeper actions are
  // shown to any connected wallet and the contract enforces the real check.
  useEffect(() => {
    setAdminHex("");
  }, []);

  const run = useCallback(
    async (label: string, fn: () => Promise<void>) => {
      setErr("");
      setNotice("");
      setBusy(label);
      try {
        await fn();
        setNotice(`${label} — accepted`);
        await refresh();
      } catch (e: any) {
        setErr(`${label} failed: ${e?.shortMessage || e?.message || String(e)}`);
      } finally {
        setBusy("");
      }
    },
    [refresh]
  );

  // ── Form state ──────────────────────────────────────────────────────────
  const [regName, setRegName] = useState("");
  const [fundName, setFundName] = useState("");
  const [fundGen, setFundGen] = useState("");
  const [reportDid, setReportDid] = useState("");
  const [reportText, setReportText] = useState("");
  const [evidenceUrls, setEvidenceUrls] = useState("");
  const [attestDid, setAttestDid] = useState("");
  const [attestPct, setAttestPct] = useState(20);
  const [attestText, setAttestText] = useState("");
  const [blendDid, setBlendDid] = useState("");
  const [challDid, setChallDid] = useState("");
  const [challRationale, setChallRationale] = useState("");
  const [challGen, setChallGen] = useState("");
  const [newAdmin, setNewAdmin] = useState("");

  const challMatching = useMemo(() => {
    const d = dossiers.find((x) => x.id === Number(challDid));
    return d ? d.matching : "0";
  }, [dossiers, challDid]);
  const challMinBondWei = useMemo(
    () => svc.requiredChallengeBondWei(challMatching),
    [challMatching]
  );
  const challBondWei = useMemo(() => svc.genToWei(challGen), [challGen]);
  const challBondOk =
    challGen !== "" && challBondWei >= challMinBondWei && challMinBondWei > 0n;

  const need = (msg: string) => {
    if (!isConnected || !acct || !walletClient) {
      setErr(msg);
      return true;
    }
    return false;
  };

  // ── Derived values ────────────────────────────────────────────────────────
  const epoch = counts?.epoch ?? 0;
  const challengeWindowRemaining = (d: DossierRow): number => {
    if (d.status !== STATUS.BLENDED && d.status !== STATUS.CHALLENGED) return 0;
    const close = d.blendedEpoch + svc.CHALLENGE_WINDOW_EPOCHS;
    return Math.max(0, close - epoch);
  };

  const openChallenges = useMemo(
    () => challenges.filter((c) => !c.resolved).length,
    [challenges]
  );
  const avgReputation = useMemo(() => {
    if (profiles.length === 0) return 0;
    const sum = profiles.reduce((a, p) => a + (p.reputationScore || 0), 0);
    return Math.round(sum / profiles.length);
  }, [profiles]);

  const selected = useMemo(
    () => dossiers.find((d) => d.id === selectedId) || null,
    [dossiers, selectedId]
  );
  const selectedProfile = useMemo(
    () =>
      selected
        ? profiles.find(
            (p) => p.hex.toLowerCase() === selected.charity.toLowerCase()
          ) || null
        : null,
    [profiles, selected]
  );
  // The detail rail shows the selected charity's profile, falling back to the
  // connected wallet's own profile.
  const detailProfile = selectedProfile || myProfile;

  if (!entered) {
    return <Landing onEnter={() => setEntered(true)} />;
  }

  return (
    <div className="app">
      {/* ── Sticky top app bar ─────────────────────────────────────────── */}
      <header className="appbar">
        <div className="appbar-inner">
          <div className="brand">
            <span className="brand-mark">
              <HandHeartIcon weight="fill" size={20} />
            </span>
            <span>
              <span className="brand-name">Almsledger</span>
              <span className="brand-sub">Civic Giving Ledger</span>
            </span>
          </div>

          <nav className="nav" aria-label="Sections">
            <a href="#overview">
              <GaugeIcon size={16} /> Overview
            </a>
            <a href="#graph">
              <GraphIcon size={16} /> Trust Graph
            </a>
            <a href="#ledger">
              <ScrollIcon size={16} /> Ledger
            </a>
            <a href="#attestations">
              <CertificateIcon size={16} /> Attestations
            </a>
            <a href="#challenges">
              <GavelIcon size={16} /> Challenges
            </a>
          </nav>

          <div className="appbar-spacer" />

          <div className="appbar-actions">
            <button
              type="button"
              className="btn-back"
              onClick={() => setEntered(false)}
              title="Back to landing"
            >
              <ArrowLeftIcon size={15} weight="bold" /> Home
            </button>
            <ConnectButton showBalance={false} chainStatus="icon" />
          </div>
        </div>
      </header>

      <div className="page" id="overview">
        {(notice || err || busy) && (
          <div
            className={`flash ${
              busy ? "flash-busy" : err ? "flash-err" : "flash-ok"
            }`}
          >
            {busy ? (
              <ArrowsClockwiseIcon size={16} weight="bold" />
            ) : err ? (
              <WarningOctagonIcon size={16} weight="fill" />
            ) : (
              <ShieldCheckIcon size={16} weight="fill" />
            )}
            {busy ? `Working: ${busy}…` : err || notice}
          </div>
        )}

        {/* ── Hero KPI strip ───────────────────────────────────────────── */}
        <div className="kpi-strip">
          <Kpi
            tone=""
            icon={<BuildingsIcon weight="fill" size={16} />}
            label="Total causes"
            value={counts?.nextDossierId ?? 0}
          />
          <Kpi
            tone="kpi-gold"
            icon={<CoinsIcon weight="fill" size={16} />}
            label="Matching pool"
            value={
              <>
                {svc.weiToGen(pool)} <small>GEN</small>
              </>
            }
          />
          <Kpi
            tone="kpi-sage"
            icon={<CertificateIcon weight="fill" size={16} />}
            label="Attestations"
            value={counts?.nextAttestationId ?? 0}
          />
          <Kpi
            tone="kpi-gold"
            icon={<SealIcon weight="fill" size={16} />}
            label="Avg reputation"
            value={
              <>
                {avgReputation} <small>/ 1000</small>
              </>
            }
          />
          <Kpi
            tone="kpi-crimson"
            icon={<GavelIcon weight="fill" size={16} />}
            label="Open challenges"
            value={openChallenges}
          />
        </div>

        {/* ── Toolbar: register + keeper actions ───────────────────────── */}
        <div className="toolbar">
          <div className="toolbar-card">
            <div className="toolbar-head">
              <HandHeartIcon weight="fill" size={18} /> Register a cause
            </div>
            <div className="field-row">
              <input
                className="input"
                placeholder="Charity name"
                value={regName}
                onChange={(e) => setRegName(e.target.value)}
              />
              <button
                className="btn"
                disabled={!!busy || !regName.trim()}
                onClick={() =>
                  need("Connect a wallet first.") ||
                  run("Register charity", () =>
                    svc.registerCharity(walletClient, regName)
                  )
                }
              >
                Register
              </button>
            </div>
            <p className="action-hint" style={{ marginTop: 9 }}>
              Each new house begins at 500 / 1000 reputation — neither trusted
              nor doubted.
            </p>
          </div>

          <div className="toolbar-card">
            <div className="toolbar-head">
              <ArrowsClockwiseIcon weight="fill" size={18} /> Keeper of the ledger
              {isAdmin && (
                <span className="tag tag-efficient" style={{ marginLeft: 8 }}>
                  You are admin
                </span>
              )}
            </div>
            <div className="field-row">
              <button
                className="btn btn-quiet"
                disabled={!!busy || !isConnected}
                onClick={() =>
                  need("Connect a wallet first.") ||
                  run("Advance epoch", () => svc.advanceEpoch(walletClient))
                }
              >
                <ArrowsClockwiseIcon size={15} weight="bold" /> Advance epoch
                <span className="mono" style={{ opacity: 0.7 }}>
                  · {epoch}
                </span>
              </button>
              <input
                className="input mono"
                placeholder="Rotate admin (0x…)"
                value={newAdmin}
                onChange={(e) => setNewAdmin(e.target.value)}
              />
              <button
                className="btn btn-quiet"
                disabled={!!busy || !newAdmin.trim()}
                onClick={() =>
                  need("Connect a wallet first.") ||
                  run("Set admin", () => svc.setAdmin(walletClient, newAdmin.trim()))
                }
              >
                Rotate
              </button>
            </div>
            <p className="action-hint" style={{ marginTop: 9 }}>
              Audited {counts?.auditedCount ?? 0} · Released{" "}
              {counts?.releasedCount ?? 0} · Overturned{" "}
              {counts?.overturnedCount ?? 0}. Only the admin may advance epochs;
              the contract enforces the rule.
            </p>
          </div>
        </div>

        {/* ── Card grid ─────────────────────────────────────────────────── */}
        <div className="grid">
          {/* Featured: Trust Graph */}
          <section className="card col-8" id="graph">
            <div className="card-head">
              <span className="card-head-icon">
                <GraphIcon weight="fill" size={17} />
              </span>
              <span>
                <span className="card-title">Trust Graph</span>
                <span className="card-sub">
                  Reputation-weighted attestation network
                </span>
              </span>
              <span className="card-head-aux">
                <label className="toggle">
                  <input
                    type="checkbox"
                    checked={onlyMine}
                    onChange={(e) => setOnlyMine(e.target.checked)}
                  />
                  My network only
                </label>
              </span>
            </div>
            <div className="card-body">
              <div className="graph-controls">
                <span className="legend">
                  <span>
                    <i className="dot dot-aligned" /> aligned
                  </span>
                  <span>
                    <i className="dot dot-misaligned" /> misaligned
                  </span>
                  <span>
                    <i className="dot dot-pending" /> unblended
                  </span>
                </span>
              </div>
              <figure className="plate">
                <TrustGraph
                  profiles={profiles}
                  dossiers={dossiers}
                  attestations={attestations}
                  focusHex={acct}
                  onlyMine={onlyMine}
                />
                <figcaption>
                  Nodes are sized by reputation (0–1000 bps); hairlines run from
                  each attester to the audited cause, thicker with greater
                  reputation weight.
                </figcaption>
              </figure>
            </div>
          </section>

          {/* Detail rail: selected charity profile + reputation */}
          <section className="card col-4">
            <div className="card-head">
              <span className="card-head-icon">
                <SealIcon weight="fill" size={17} />
              </span>
              <span>
                <span className="card-title">
                  {selectedProfile
                    ? "Selected cause"
                    : myProfile
                    ? "Your profile"
                    : "Reputation"}
                </span>
                <span className="card-sub">
                  {selected
                    ? `Dossier #${selected.id}`
                    : "Connect or pick a row"}
                </span>
              </span>
            </div>
            <div className="card-body">
              {!isConnected && !selected ? (
                <p className="detail-empty">
                  Connect a wallet to reveal your profile, or select a row in the
                  ledger to inspect a cause.
                </p>
              ) : detailProfile ? (
                <>
                  <div className="rep-dial-wrap">
                    <RepDial rep={detailProfile.reputationScore} />
                    <div className="profile-name">{detailProfile.name}</div>
                    <span className="mono muted small">
                      {short(detailProfile.hex)}
                    </span>
                  </div>
                  <dl className="stat-grid">
                    <Stat label="Filed" value={detailProfile.dossiersSubmitted} />
                    <Stat
                      label="Efficient"
                      value={detailProfile.dossiersEfficient}
                    />
                    <Stat
                      label="Overturned"
                      value={detailProfile.dossiersOverturned}
                    />
                    <Stat label="Given" value={detailProfile.attestationsGiven} />
                    <Stat
                      label="Received"
                      value={detailProfile.attestationsReceived}
                    />
                    <Stat
                      label="Joined epoch"
                      value={detailProfile.registeredEpoch}
                    />
                  </dl>
                </>
              ) : (
                <p className="detail-empty">
                  {selected
                    ? "This cause's wallet is not yet enrolled as a profile."
                    : "This wallet is not yet enrolled. Use “Register a cause” above to inscribe a house."}
                </p>
              )}
            </div>
          </section>

          {/* Dossier ledger table */}
          <section className="card col-8" id="ledger">
            <div className="card-head">
              <span className="card-head-icon">
                <ScrollIcon weight="fill" size={17} />
              </span>
              <span>
                <span className="card-title">Dossier Ledger</span>
                <span className="card-sub">
                  Every cause, its audit, blend and matching
                </span>
              </span>
            </div>
            <div className="card-body tight">
              <div className="table-scroll">
                <table className="ledger">
                  <thead>
                    <tr>
                      <th>#</th>
                      <th>Charity</th>
                      <th>Status</th>
                      <th>Evidence</th>
                      <th>LLM ovh%</th>
                      <th>Tally</th>
                      <th>Blended</th>
                      <th>Ruling</th>
                      <th>Matching</th>
                      <th>Challenge</th>
                    </tr>
                  </thead>
                  <tbody>
                    {dossiers.length === 0 && (
                      <tr>
                        <td colSpan={10} className="cell-empty">
                          No dossiers entered in the ledger yet.
                        </td>
                      </tr>
                    )}
                    {dossiers.map((d) => {
                      const rem = challengeWindowRemaining(d);
                      return (
                        <tr
                          key={d.id}
                          className={selectedId === d.id ? "is-selected" : ""}
                          onClick={() =>
                            setSelectedId(selectedId === d.id ? null : d.id)
                          }
                        >
                          <td className="figure">{d.id}</td>
                          <td>
                            <span className="charity-name">{d.name}</span>
                            <br />
                            <span className="muted mono small">
                              {short(d.charity)}
                            </span>
                          </td>
                          <td>
                            <span className="tag tag-neutral">
                              {STATUS_LABEL[d.status] ?? d.status}
                            </span>
                          </td>
                          <td>
                            {d.status >= STATUS.AUDITED ? (
                              <span
                                className={
                                  d.evidenceCorroborated
                                    ? "tag tag-efficient"
                                    : "tag tag-wasteful"
                                }
                                title={d.verificationSummary}
                              >
                                {d.evidenceCorroborated
                                  ? `VERIFIED ${d.evidenceSourcesConfirmed}/3`
                                  : "UNVERIFIED"}
                              </span>
                            ) : (
                              "â€”"
                            )}
                          </td>
                          <td className="figure">
                            {d.status >= STATUS.AUDITED
                              ? `${d.llmOverheadPct}%`
                              : "—"}
                          </td>
                          <td className="figure">
                            {d.status >= STATUS.BLENDED
                              ? d.attestationTallyScore
                              : "—"}
                          </td>
                          <td className="figure">
                            {d.status >= STATUS.BLENDED
                              ? d.efficiencyScore
                              : "—"}
                          </td>
                          <td>
                            {d.ruling ? (
                              <span className={rulingClass(d.ruling)}>
                                {d.ruling}
                              </span>
                            ) : (
                              "—"
                            )}
                          </td>
                          <td className="figure">{svc.weiToGen(d.matching)}</td>
                          <td className="figure">
                            {d.status === STATUS.CHALLENGED
                              ? "DISPUTED"
                              : d.status === STATUS.BLENDED && rem > 0
                              ? `${rem}e left`
                              : "—"}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </section>

          {/* Lifecycle actions */}
          <section className="card col-4">
            <div className="card-head">
              <span className="card-head-icon">
                <StackIcon weight="fill" size={17} />
              </span>
              <span>
                <span className="card-title">Cause Lifecycle</span>
                <span className="card-sub">Fund · report · audit · blend</span>
              </span>
            </div>
            <div className="card-body tight">
              <div className="actions-stack">
                {/* Fund matching → open dossier */}
                <div className="action">
                  <span className="action-icon">
                    <CoinsIcon weight="fill" size={17} />
                  </span>
                  <div className="action-body">
                    <span className="action-label">Open dossier · fund matching</span>
                    <input
                      className="input"
                      placeholder="Campaign name"
                      value={fundName}
                      onChange={(e) => setFundName(e.target.value)}
                    />
                    <div className="field-row">
                      <input
                        className="input narrow mono"
                        placeholder="Matching (GEN)"
                        inputMode="decimal"
                        value={fundGen}
                        onChange={(e) => setFundGen(e.target.value)}
                      />
                      <button
                        className="btn"
                        disabled={
                          !!busy ||
                          !fundName.trim() ||
                          svc.genToWei(fundGen) <= 0n
                        }
                        onClick={() =>
                          need("Connect a wallet first.") ||
                          run("Fund matching", async () => {
                            await svc.fundMatching(
                              walletClient,
                              fundName,
                              svc.genToWei(fundGen)
                            );
                          })
                        }
                      >
                        Open
                      </button>
                    </div>
                  </div>
                </div>

                {/* Submit reports + audit */}
                <div className="action">
                  <span className="action-icon">
                    <ScrollIcon weight="fill" size={17} />
                  </span>
                  <div className="action-body">
                    <span className="action-label">Report &amp; audit</span>
                    <textarea
                      className="input"
                      placeholder="Financial report text (≥30 chars)"
                      rows={3}
                      value={reportText}
                      onChange={(e) => setReportText(e.target.value)}
                    />
                    <textarea
                      className="input mono"
                      placeholder={"Two or three independent HTTPS evidence URLs\n(one URL per line)"}
                      rows={3}
                      value={evidenceUrls}
                      onChange={(e) => setEvidenceUrls(e.target.value)}
                    />
                    <div className="field-row">
                      <input
                        className="input narrow mono"
                        placeholder="Dossier id"
                        inputMode="numeric"
                        value={reportDid}
                        onChange={(e) => setReportDid(e.target.value)}
                      />
                      <button
                        className="btn btn-quiet"
                        disabled={
                          !!busy ||
                          reportDid === "" ||
                          reportText.trim().length < 30 ||
                          evidenceUrls
                            .split(/\r?\n/)
                            .filter((url) => url.trim().startsWith("https://"))
                            .length < 2
                        }
                        onClick={() =>
                          need("Connect a wallet first.") ||
                          run("Submit reports", () =>
                            svc.submitReports(
                              walletClient,
                              Number(reportDid),
                              reportText,
                              evidenceUrls
                            )
                          )
                        }
                      >
                        Attach
                      </button>
                      <button
                        className="btn"
                        disabled={!!busy || reportDid === ""}
                        onClick={() =>
                          need("Connect a wallet first.") ||
                          run("Audit", () =>
                            svc.audit(walletClient, Number(reportDid))
                          )
                        }
                      >
                        Run audit
                      </button>
                    </div>
                    <span className="action-hint">
                      Validators fetch every source and must independently agree
                      that the report is corroborated before funds can be released.
                    </span>
                  </div>
                </div>

                {/* Attest peer */}
                <div className="action">
                  <span className="action-icon">
                    <CertificateIcon weight="fill" size={17} />
                  </span>
                  <div className="action-body">
                    <span className="action-label">Attest to a peer</span>
                    <label className="slider-label">
                      Opinion of overhead: <strong>{attestPct}%</strong>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={attestPct}
                        onChange={(e) => setAttestPct(Number(e.target.value))}
                      />
                    </label>
                    <textarea
                      className="input"
                      placeholder="Short attestation note"
                      rows={2}
                      value={attestText}
                      onChange={(e) => setAttestText(e.target.value)}
                    />
                    <div className="field-row">
                      <input
                        className="input narrow mono"
                        placeholder="Dossier id"
                        inputMode="numeric"
                        value={attestDid}
                        onChange={(e) => setAttestDid(e.target.value)}
                      />
                      <button
                        className="btn"
                        disabled={
                          !!busy || attestDid === "" || !attestText.trim()
                        }
                        onClick={() =>
                          need("Connect a wallet first.") ||
                          run("Attest", async () => {
                            await svc.attestPeer(
                              walletClient,
                              Number(attestDid),
                              attestPct,
                              attestText
                            );
                          })
                        }
                      >
                        Stake reputation
                      </button>
                    </div>
                  </div>
                </div>

                {/* Blend + release */}
                <div className="action">
                  <span className="action-icon">
                    <GraphIcon weight="fill" size={17} />
                  </span>
                  <div className="action-body">
                    <span className="action-label">Blend &amp; release verdict</span>
                    <div className="field-row">
                      <input
                        className="input narrow mono"
                        placeholder="Dossier id"
                        inputMode="numeric"
                        value={blendDid}
                        onChange={(e) => setBlendDid(e.target.value)}
                      />
                      <button
                        className="btn btn-quiet"
                        disabled={!!busy || blendDid === ""}
                        onClick={() =>
                          need("Connect a wallet first.") ||
                          run("Blend", () =>
                            svc.blendAttestations(walletClient, Number(blendDid))
                          )
                        }
                      >
                        Blend
                      </button>
                      <button
                        className="btn"
                        disabled={!!busy || blendDid === ""}
                        onClick={() =>
                          need("Connect a wallet first.") ||
                          run("Release", () =>
                            svc.release(walletClient, Number(blendDid))
                          )
                        }
                      >
                        Release
                      </button>
                    </div>
                    <span className="action-hint">
                      Score = 60% objective LLM reading + 40% reputation-weighted
                      peer attestations.
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* Attestation feed */}
          <section className="card col-7" id="attestations">
            <div className="card-head">
              <span className="card-head-icon">
                <CertificateIcon weight="fill" size={17} />
              </span>
              <span>
                <span className="card-title">Attestation Feed</span>
                <span className="card-sub">Signed peer second-opinions</span>
              </span>
            </div>
            <div className="card-body tight">
              {attestations.length === 0 ? (
                <p className="detail-empty">
                  No attestations recorded yet. Fund a dossier and gather peer
                  attestations to weave the trust web.
                </p>
              ) : (
                <ol className="feed">
                  {attestations
                    .slice()
                    .sort((a, b) => b.attestationId - a.attestationId)
                    .map((a) => (
                      <li key={a.attestationId} className="feed-item">
                        <span className="feed-no">№{a.attestationId}</span>
                        <div className="feed-body">
                          <div className="feed-line">
                            <span className="mono">{short(a.attester)}</span>{" "}
                            attests dossier <strong>#{a.dossierId}</strong> at{" "}
                            <strong>{a.opinionPct}%</strong> overhead
                          </div>
                          <div className="feed-meta">
                            weight {a.weightBps} bps · epoch {a.epoch}
                          </div>
                          {a.text && (
                            <span className="feed-quote">“{a.text}”</span>
                          )}
                        </div>
                        <span
                          className={`feed-tag tag ${
                            a.aligned ? "tag-aligned" : "tag-misaligned"
                          }`}
                        >
                          {a.aligned ? "ALIGNED" : "MISALIGNED"}
                        </span>
                      </li>
                    ))}
                </ol>
              )}
            </div>
          </section>

          {/* Challenge board */}
          <section className="card col-5" id="challenges">
            <div className="card-head">
              <span className="card-head-icon">
                <GavelIcon weight="fill" size={17} />
              </span>
              <span>
                <span className="card-title">Challenge Board</span>
                <span className="card-sub">Disputes &amp; whistleblower bounties</span>
              </span>
            </div>
            <div className="card-body">
              {challenges.length === 0 ? (
                <p className="detail-empty">
                  No challenges posted against the ledger.
                </p>
              ) : (
                <ul className="challenges">
                  {challenges.map((c) => (
                    <li key={c.id} className="challenge">
                      <div className="challenge-top">
                        <span className="challenge-id">Challenge №{c.id}</span>
                        <span className="challenge-meta">
                          dossier #{c.dossierId} · {svc.weiToGen(c.bond)} GEN bond
                          · by {short(c.challenger)} · epoch {c.openedEpoch}
                        </span>
                      </div>
                      <p className="challenge-rationale">“{c.rationale}”</p>
                      <div className="challenge-foot">
                        {c.resolved ? (
                          <span
                            className={`tag ${
                              c.succeeded ? "tag-wasteful" : "tag-average"
                            }`}
                          >
                            {c.succeeded
                              ? `OVERTURNED · bounty ${svc.weiToGen(
                                  c.bountyPaid
                                )} GEN`
                              : "UPHELD · bond slashed"}
                          </span>
                        ) : (
                          <>
                            <span className="tag tag-open">OPEN</span>
                            <button
                              className="btn-ghost"
                              disabled={!!busy}
                              onClick={() =>
                                need("Connect a wallet to resolve.") ||
                                run("Resolve challenge", () =>
                                  svc.resolveChallenge(walletClient, c.id)
                                )
                              }
                            >
                              Resolve
                            </button>
                          </>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              )}

              {/* Lodge a challenge */}
              <div style={{ marginTop: challenges.length ? 16 : 0 }}>
                <div className="toolbar-head" style={{ marginBottom: 10 }}>
                  <GavelIcon weight="fill" size={16} /> Lodge a challenge
                </div>
                <div className="field-row">
                  <input
                    className="input narrow mono"
                    placeholder="Dossier id"
                    inputMode="numeric"
                    value={challDid}
                    onChange={(e) => setChallDid(e.target.value)}
                  />
                  <input
                    className="input narrow mono"
                    placeholder="Bond (GEN)"
                    inputMode="decimal"
                    value={challGen}
                    onChange={(e) => setChallGen(e.target.value)}
                  />
                </div>
                <textarea
                  className="input"
                  style={{ marginTop: 9 }}
                  placeholder="Whistleblower rationale"
                  rows={2}
                  value={challRationale}
                  onChange={(e) => setChallRationale(e.target.value)}
                />
                <p className="action-hint" style={{ margin: "8px 0" }}>
                  Minimum bond (10% of matching):{" "}
                  <span className="mono">
                    {svc.weiToGen(challMinBondWei.toString())} GEN
                  </span>
                  {challDid !== "" && !challBondOk && (
                    <span className="warn"> — bond below minimum</span>
                  )}
                </p>
                <button
                  className="btn btn-block"
                  disabled={
                    !!busy ||
                    challDid === "" ||
                    !challRationale.trim() ||
                    !challBondOk
                  }
                  onClick={() =>
                    need("Connect a wallet first.") ||
                    run("Challenge", async () => {
                      await svc.challengeDossier(
                        walletClient,
                        Number(challDid),
                        challRationale,
                        challBondWei
                      );
                    })
                  }
                >
                  Post challenge bond
                </button>
              </div>
            </div>
          </section>

          {/* How it works gloss */}
          <section className="card col-12">
            <div className="card-body">
              <p className="section-eyebrow">
                <ShieldCheckIcon weight="fill" size={14} /> How the ledger settles
              </p>
              <p className="gloss">
                The Trust Graph weaves attesters to audited causes; thicker
                hairlines carry greater reputation weight. The ledger inscribes
                each cause's life — funded, reported, audited, blended, released
                — and any dispute lodged against a verdict opens a{" "}
                <strong>{svc.CHALLENGE_WINDOW_EPOCHS}-epoch</strong> challenge
                window. A successful challenge returns the bond plus a bounty and
                drops the charity's reputation; a failed one is slashed into the
                pool.
              </p>
            </div>
          </section>
        </div>
      </div>

      <footer className="foot">
        <HandHeartIcon weight="fill" size={15} />
        <span>Almsledger · Atlas dApp #3</span>
        <span className="dot-sep">·</span>
        <span>
          a <span className="mono">{svc.CHALLENGE_WINDOW_EPOCHS}-epoch</span>{" "}
          challenge window
        </span>
        <span className="dot-sep">·</span>
        <span>reputation-weighted peer attestation · testnet only</span>
      </footer>
    </div>
  );
}

function Kpi(props: {
  tone: string;
  icon: React.ReactNode;
  label: string;
  value: React.ReactNode;
}) {
  return (
    <div className={`kpi ${props.tone}`}>
      <div className="kpi-top">
        <span className="kpi-icon">{props.icon}</span>
        <span className="kpi-label">{props.label}</span>
      </div>
      <div className="kpi-value">{props.value}</div>
    </div>
  );
}

function Stat(props: { label: string; value: React.ReactNode }) {
  return (
    <div className="stat">
      <dt>{props.label}</dt>
      <dd>{props.value}</dd>
    </div>
  );
}

function RepDial(props: { rep: number }) {
  const pct = Math.max(0, Math.min(1000, props.rep)) / 1000;
  const deg = Math.round(pct * 360);
  return (
    <div
      className="rep-dial"
      style={{
        background: `conic-gradient(var(--gold) ${deg}deg, var(--surface-sunken) ${deg}deg)`,
      }}
    >
      <div className="rep-dial-inner">
        <span className="rep-value">{props.rep}</span>
        <span className="rep-of">/ 1000</span>
        <span className="rep-cap">Reputation</span>
      </div>
    </div>
  );
}
