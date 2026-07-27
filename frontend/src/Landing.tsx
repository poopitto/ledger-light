import { useState } from "react";
import { ConnectButton } from "@rainbow-me/rainbowkit";
import {
  HandHeartIcon,
  CertificateIcon,
  GraphIcon,
  CoinsIcon,
  GavelIcon,
  CaretDownIcon,
  ArrowRightIcon,
  SealIcon,
  ShieldCheckIcon,
} from "@phosphor-icons/react";

/**
 * The landing page — a modern civic-giving entry screen that precedes the
 * dashboard. It explains the mechanic (peer-attestation reputation graph for
 * charities, with matching funds and a challenge/bounty) and answers the
 * questions a first-time visitor brings. The primary CTA opens the dashboard.
 *
 * This screen is purely presentational: it performs no contract calls and
 * leaves every existing on-chain action untouched in the dashboard behind it.
 */

type Step = {
  numeral: string;
  icon: React.ReactNode;
  title: string;
  body: string;
};

const STEPS: Step[] = [
  {
    numeral: "01",
    icon: <HandHeartIcon weight="fill" />,
    title: "Register a cause",
    body:
      "A charity creates a profile and opens a dossier, posting a matching " +
      "bond in GEN. Every new house begins with a reputation of 500 / 1000 — " +
      "neither trusted nor doubted, waiting to be proven on the ledger.",
  },
  {
    numeral: "02",
    icon: <CertificateIcon weight="fill" />,
    title: "Peers attest with weighted signals",
    body:
      "Once a financial report is filed and the objective LLM audit returns an " +
      "overhead figure, other registered charities attest for or against it. " +
      "Each attestation carries a weight equal to the attester's own reputation, " +
      "frozen the moment it is signed.",
  },
  {
    numeral: "03",
    icon: <GraphIcon weight="fill" />,
    title: "Attestations blend into a score",
    body:
      "The final efficiency score is a blend: 60% the LLM's objective reading " +
      "and 40% the reputation-weighted average of the peer attestations. No " +
      "machine decides alone. Attesters who align gain reputation; those who " +
      "misjudge lose some.",
  },
  {
    numeral: "04",
    icon: <CoinsIcon weight="fill" />,
    title: "Matching funds & challenge bounty",
    body:
      "An efficient verdict releases the matching bond after a 3-epoch challenge " +
      "window. Within it, any whistleblower may stake 10% of the matching to " +
      "force a re-audit; if the ruling overturns, they reclaim the bond plus a " +
      "15% bounty and the charity's reputation falls.",
  },
];

type Faq = { q: string; a: string };

const FAQS: Faq[] = [
  {
    q: "Is the bond real money?",
    a:
      "No. Almsledger runs on the GenLayer Studionet testnet. The GEN you post " +
      "as a matching bond or a challenge stake is testnet currency with no " +
      "monetary value — it exists only to demonstrate the economic mechanics of " +
      "matching funds, bonds and bounties.",
  },
  {
    q: "What does peer attestation mean here?",
    a:
      "After a charity files its report and the objective audit runs, other " +
      "registered charities record an attestation: their own opinion of the " +
      "overhead percentage plus a short note. It is a signed, on-chain second " +
      "opinion. A house may never attest to its own dossier, and an attester " +
      "must hold at least the reputation floor to be heard.",
  },
  {
    q: "How is the reputation score blended?",
    a:
      "Each attestation's weight equals the attester's reputation (0–1000 bps) " +
      "at signing time. The contract takes the reputation-weighted average of " +
      "all attestation opinions, then fuses it with the LLM's objective reading " +
      "at 60% machine / 40% peers. The result is the dossier's final efficiency " +
      "score, which sets the ruling: Efficient, Average or Wasteful.",
  },
  {
    q: "What does a challenge or bounty do?",
    a:
      "A blended dossier is open to challenge for three epochs. A whistleblower " +
      "stakes a bond of at least 10% of the matching pool and forces a re-audit. " +
      "If the new ruling materially overturns the old, the challenger gets the " +
      "bond back plus a 15% whistleblower bounty, and the charity's reputation " +
      "drops by 250 bps. If the challenge fails, the bond is slashed into the pool.",
  },
  {
    q: "How does reputation rise and fall?",
    a:
      "Attesters who aligned with the eventual verdict gain +25 bps; misaligned " +
      "attesters lose −25. A charity gains +40 on an efficient ruling and loses " +
      "−60 on a wasteful one, and a successful challenge costs it a further −250. " +
      "Over time the ledger becomes a self-correcting web of trust on top of the " +
      "financial audit.",
  },
  {
    q: "Who can advance the epoch?",
    a:
      "Only the ledger's admin (keeper) may advance the epoch, and only the admin " +
      "may rotate the admin role. Epochs are the clock that opens and closes " +
      "challenge windows. Everything else — registering, funding, auditing, " +
      "attesting, blending, releasing, challenging and resolving — is open to any " +
      "connected wallet, with the contract enforcing the real rules.",
  },
];

export function Landing({ onEnter }: { onEnter: () => void }) {
  const [open, setOpen] = useState<number | null>(0);

  return (
    <div className="landing">
      {/* ── Top bar ───────────────────────────────────────────────────── */}
      <header className="landing-bar">
        <div className="landing-bar-inner">
          <div className="brand">
            <span className="brand-mark">
              <HandHeartIcon weight="fill" size={20} />
            </span>
            <span>
              <span className="brand-name">Almsledger</span>
              <span className="brand-sub">Civic Giving Ledger</span>
            </span>
          </div>
          <div className="appbar-spacer" />
          <div className="appbar-actions">
            <button className="btn" onClick={onEnter}>
              Open the ledger <ArrowRightIcon size={15} weight="bold" />
            </button>
            <ConnectButton showBalance={false} chainStatus="icon" />
          </div>
        </div>
      </header>

      {/* ── Hero ──────────────────────────────────────────────────────── */}
      <section className="hero">
        <div>
          <span className="hero-kicker">
            <SealIcon weight="fill" size={14} /> Atlas dApp №3 · Reputation-Graph Audit
          </span>
          <h1 className="hero-title">
            A trust web for charitable giving, where{" "}
            <em>no machine decides alone.</em>
          </h1>
          <p className="hero-body">
            Almsledger weighs a charity's overhead against an objective audit,
            then tempers that reading with the signed opinions of its peers —
            each weighted by the attester's own hard-earned reputation. Matching
            funds reward the efficient; a whistleblower's bond and bounty keep
            the wasteful honest.
          </p>
          <div className="hero-actions">
            <button className="btn btn-lg" onClick={onEnter}>
              <HandHeartIcon weight="fill" size={18} /> Register a cause
            </button>
            <span className="hero-note">
              Register, attest to a peer, or audit a dossier within.
            </span>
          </div>
        </div>

        <div className="hero-panel">
          <div className="hero-panel-head">
            <GraphIcon weight="fill" size={18} /> How a verdict is built
          </div>
          <div className="hero-stat-row">
            <span className="hero-stat-label">Objective LLM audit</span>
            <span className="hero-bar">
              <i style={{ width: "60%", background: "var(--primary)" }} />
            </span>
            <span className="hero-stat-value">60%</span>
          </div>
          <div className="hero-stat-row">
            <span className="hero-stat-label">Peer attestations</span>
            <span className="hero-bar">
              <i style={{ width: "40%", background: "var(--gold)" }} />
            </span>
            <span className="hero-stat-value">40%</span>
          </div>
          <div className="hero-stat-row">
            <span className="hero-stat-label">Starting reputation</span>
            <span className="hero-stat-value">500 / 1000</span>
          </div>
          <div className="hero-stat-row">
            <span className="hero-stat-label">Challenge window</span>
            <span className="hero-stat-value">3 epochs</span>
          </div>
          <div className="hero-stat-row">
            <span className="hero-stat-label">Whistleblower bounty</span>
            <span className="hero-stat-value">+15%</span>
          </div>
        </div>
      </section>

      {/* ── How it works ──────────────────────────────────────────────── */}
      <section className="landing-section">
        <p className="section-eyebrow">
          <GraphIcon weight="fill" size={14} /> How the ledger works
        </p>
        <h3 className="block-title">Four steps from cause to verdict</h3>
        <ol className="steps">
          {STEPS.map((s) => (
            <li className="step" key={s.numeral}>
              <span className="step-num">{s.numeral}</span>
              <span className="step-icon">{s.icon}</span>
              <div className="step-title">{s.title}</div>
              <p className="step-text">{s.body}</p>
            </li>
          ))}
        </ol>
      </section>

      {/* ── FAQ accordion ─────────────────────────────────────────────── */}
      <section className="landing-section">
        <p className="section-eyebrow">
          <GavelIcon weight="fill" size={14} /> Questions answered
        </p>
        <h3 className="block-title">Before you open the ledger</h3>
        <ul className="faq">
          {FAQS.map((f, i) => {
            const isOpen = open === i;
            return (
              <li className={`faq-item${isOpen ? " is-open" : ""}`} key={i}>
                <button
                  className="faq-q"
                  aria-expanded={isOpen}
                  onClick={() => setOpen(isOpen ? null : i)}
                >
                  <span className="faq-q-text">{f.q}</span>
                  <CaretDownIcon
                    weight="bold"
                    className="faq-caret"
                    aria-hidden="true"
                  />
                </button>
                {isOpen && <p className="faq-a">{f.a}</p>}
              </li>
            );
          })}
        </ul>
      </section>

      {/* ── Closing CTA ───────────────────────────────────────────────── */}
      <section className="landing-cta">
        <div className="landing-cta-inner">
          <h3>Put trust on the ledger.</h3>
          <p>
            Register a cause, gather reputation-weighted peer attestations, and
            let matching funds reward the efficient — all on the GenLayer
            testnet.
          </p>
          <button className="btn btn-lg btn-on-dark" onClick={onEnter}>
            <ShieldCheckIcon weight="fill" size={18} /> Open the ledger
          </button>
        </div>
      </section>

      <footer className="foot">
        <HandHeartIcon weight="fill" size={15} />
        <span>Almsledger</span>
        <span className="dot-sep">·</span>
        <span>
          a <span className="mono">3-epoch</span> challenge window
        </span>
        <span className="dot-sep">·</span>
        <span>reputation-weighted peer attestation · testnet only</span>
      </footer>
    </div>
  );
}
