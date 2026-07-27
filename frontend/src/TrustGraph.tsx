import { useEffect, useMemo, useRef, useState } from "react";
import type { AttestationView, DossierRow, ProfileRow } from "./contractService";
import { STATUS } from "./contractService";

// A compact, dependency-free force-directed layout (well under 200 lines).
// Nodes = charities, sized by reputation. Edges = attestations drawn from the
// attester charity to the audited dossier's charity. Edge colour encodes
// alignment: indigo (aligned), oxblood (misaligned), sepia-gray (unblended).

interface Node {
  id: string; // charity hex
  label: string;
  rep: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
}
interface Edge {
  source: string;
  target: string;
  weight: number;
  color: "aligned" | "misaligned" | "pending";
}

const EDGE_COLOR: Record<Edge["color"], string> = {
  aligned: "#0F7A63",
  misaligned: "#B23A3A",
  pending: "#AAB2BD",
};

export function TrustGraph(props: {
  profiles: ProfileRow[];
  dossiers: DossierRow[];
  attestations: AttestationView[];
  focusHex?: string | null;
  onlyMine: boolean;
}) {
  const { profiles, dossiers, attestations, focusHex, onlyMine } = props;
  const W = 640;
  const H = 460;

  const { nodes, edges } = useMemo(() => {
    const dossierById = new Map<number, DossierRow>();
    dossiers.forEach((d) => dossierById.set(d.id, d));

    // Only the 10 most recent dossiers (already sorted desc by id), or the
    // connected user's network.
    let visibleDossiers = dossiers.slice(0, 10);
    if (onlyMine && focusHex) {
      const mine = new Set<number>();
      dossiers.forEach((d) => {
        if (d.charity.toLowerCase() === focusHex.toLowerCase()) mine.add(d.id);
      });
      attestations.forEach((a) => {
        if (a.attester.toLowerCase() === focusHex.toLowerCase()) mine.add(a.dossierId);
      });
      visibleDossiers = dossiers.filter((d) => mine.has(d.id));
    }
    const visibleIds = new Set(visibleDossiers.map((d) => d.id));

    const rel = attestations.filter((a) => visibleIds.has(a.dossierId));
    const nodeHexes = new Set<string>();
    rel.forEach((a) => {
      nodeHexes.add(a.attester.toLowerCase());
      const d = dossierById.get(a.dossierId);
      if (d) nodeHexes.add(d.charity.toLowerCase());
    });
    // Include charities of visible dossiers even with no attestations.
    visibleDossiers.forEach((d) => nodeHexes.add(d.charity.toLowerCase()));

    const repByHex = new Map<string, ProfileRow>();
    profiles.forEach((p) => repByHex.set(p.hex.toLowerCase(), p));

    const ns: Node[] = Array.from(nodeHexes).map((hex, i) => {
      const p = repByHex.get(hex);
      const angle = (i / Math.max(1, nodeHexes.size)) * Math.PI * 2;
      return {
        id: hex,
        label: p?.name || hex.slice(0, 6),
        rep: p?.reputationScore ?? 500,
        x: W / 2 + Math.cos(angle) * 150,
        y: H / 2 + Math.sin(angle) * 150,
        vx: 0,
        vy: 0,
      };
    });

    const es: Edge[] = rel.map((a) => {
      const d = dossierById.get(a.dossierId);
      const target = d ? d.charity.toLowerCase() : a.attester.toLowerCase();
      const blended =
        d != null &&
        d.status !== STATUS.FUNDED &&
        d.status !== STATUS.REPORTED &&
        d.status !== STATUS.AUDITED;
      const color: Edge["color"] = !blended
        ? "pending"
        : a.aligned
        ? "aligned"
        : "misaligned";
      return { source: a.attester.toLowerCase(), target, weight: a.weightBps, color };
    });

    return { nodes: ns, edges: es };
  }, [profiles, dossiers, attestations, focusHex, onlyMine]);

  const [, force] = useState(0);
  const nodesRef = useRef<Node[]>([]);
  nodesRef.current = nodes;

  useEffect(() => {
    if (nodes.length === 0) return;
    let frame = 0;
    let raf = 0;
    const idx = new Map(nodes.map((n, i) => [n.id, i]));
    const tick = () => {
      const ns = nodesRef.current;
      // Repulsion
      for (let i = 0; i < ns.length; i++) {
        for (let j = i + 1; j < ns.length; j++) {
          let dx = ns[i].x - ns[j].x;
          let dy = ns[i].y - ns[j].y;
          let dist2 = dx * dx + dy * dy || 1;
          const repF = 2600 / dist2;
          const dist = Math.sqrt(dist2);
          const ux = dx / dist;
          const uy = dy / dist;
          ns[i].vx += ux * repF;
          ns[i].vy += uy * repF;
          ns[j].vx -= ux * repF;
          ns[j].vy -= uy * repF;
        }
      }
      // Spring along edges
      edges.forEach((e) => {
        const a = ns[idx.get(e.source) ?? 0];
        const b = ns[idx.get(e.target) ?? 0];
        if (!a || !b || a === b) return;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dist = Math.sqrt(dx * dx + dy * dy) || 1;
        const k = (dist - 130) * 0.01;
        const ux = dx / dist;
        const uy = dy / dist;
        a.vx += ux * k;
        a.vy += uy * k;
        b.vx -= ux * k;
        b.vy -= uy * k;
      });
      // Centering + integrate
      ns.forEach((n) => {
        n.vx += (W / 2 - n.x) * 0.008;
        n.vy += (H / 2 - n.y) * 0.008;
        n.vx *= 0.82;
        n.vy *= 0.82;
        n.x += n.vx;
        n.y += n.vy;
        n.x = Math.max(30, Math.min(W - 30, n.x));
        n.y = Math.max(30, Math.min(H - 30, n.y));
      });
      force((f) => f + 1);
      frame++;
      if (frame < 220) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nodes.length, edges.length]);

  const nmap = new Map(nodes.map((n) => [n.id, n]));

  if (nodes.length === 0) {
    return (
      <div className="graph-empty">
        No attestation network yet. Fund a dossier and gather peer attestations
        to weave the trust web.
      </div>
    );
  }

  return (
    <svg className="trust-graph" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Trust graph">
      <defs>
        <radialGradient id="medallion" cx="35%" cy="30%">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="70%" stopColor="#F6ECD7" />
          <stop offset="100%" stopColor="#E7D6AF" />
        </radialGradient>
      </defs>
      {edges.map((e, i) => {
        const a = nmap.get(e.source);
        const b = nmap.get(e.target);
        if (!a || !b) return null;
        const sw = Math.max(0.6, Math.min(3, e.weight / 400));
        return (
          <line
            key={i}
            x1={a.x}
            y1={a.y}
            x2={b.x}
            y2={b.y}
            stroke={EDGE_COLOR[e.color]}
            strokeWidth={sw}
            strokeDasharray="2 4"
            strokeLinecap="round"
            opacity={0.8}
          />
        );
      })}
      {nodes.map((n) => {
        const r = 12 + (n.rep / 1000) * 18;
        const isFocus = focusHex && n.id === focusHex.toLowerCase();
        return (
          <g key={n.id}>
            <circle
              cx={n.x}
              cy={n.y}
              r={r}
              fill="url(#medallion)"
              stroke={isFocus ? "#0F7A63" : "#C28A2C"}
              strokeWidth={isFocus ? 2.6 : 1.3}
            />
            <text
              x={n.x}
              y={n.y + 3}
              textAnchor="middle"
              fontSize="9.5"
              fontWeight="600"
              fill="#1B2330"
              fontFamily="'IBM Plex Mono', ui-monospace, monospace"
            >
              {Math.round(n.rep)}
            </text>
            <text
              x={n.x}
              y={n.y + r + 12}
              textAnchor="middle"
              fontSize="9.5"
              fontWeight="600"
              fill="#56606f"
              fontFamily="'Manrope', system-ui, sans-serif"
            >
              {n.label.slice(0, 16)}
            </text>
          </g>
        );
      })}
    </svg>
  );
}
