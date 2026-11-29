import { useEffect, useRef } from "react";

/**
 * Animated irregular AI neural mesh & asymmetric geometric frame background.
 * Nodes are distributed organically across varying cluster densities and connected
 * through multi-angle irregular synapses with flowing data pulses and hub ripples.
 */
export default function NeuralNetworkBackground({ className = "", contained = false }) {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const ctx = canvas.getContext("2d");
    if (!ctx) return undefined;

    const reduceMotion =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

    let animId = 0;
    let width = 0;
    let height = 0;
    let nodes = [];
    let edges = [];
    let pulses = [];
    let polygons = [];

    // Deterministic seeded PRNG so the irregular layout stays cohesive across frames
    const createRng = (seedVal) => {
      let s = seedVal >>> 0;
      return () => {
        s = (s * 1664525 + 1013904223) >>> 0;
        return s / 4294967296;
      };
    };

    const buildNetwork = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const container = contained ? canvas.parentElement : null;
      width = container ? Math.max(320, container.clientWidth) : window.innerWidth;
      height = container ? Math.max(320, container.clientHeight) : window.innerHeight;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const rand = createRng(Math.floor(width * 13 + height * 7));
      const area = width * height;
      // Moderate node count with wider spacing for a calm, uncluttered canvas
      const targetNodes = Math.min(44, Math.max(22, Math.floor(area / 42000)));
      const minSpacing = width < 768 ? 88 : 118;

      nodes = [];
      edges = [];
      pulses = [];
      polygons = [];

      // Distribute asymmetric neural hubs + outer-skewed organic nodes (avoiding uniform columns)
      const clusterCenters = [
        { x: width * 0.15, y: height * 0.24 },
        { x: width * 0.26, y: height * 0.76 },
        { x: width * 0.78, y: height * 0.22 },
        { x: width * 0.85, y: height * 0.72 },
        { x: width * 0.5, y: height * 0.16 },
        { x: width * 0.52, y: height * 0.84 },
      ];

      let attempts = 0;
      while (nodes.length < targetNodes && attempts < targetNodes * 20) {
        attempts += 1;
        const useCluster = rand() < 0.58;
        let x;
        let y;
        if (useCluster) {
          const c = clusterCenters[Math.floor(rand() * clusterCenters.length)];
          const angle = rand() * Math.PI * 2;
          const dist = (0.28 + rand() * 0.95) * Math.min(width, height) * 0.28;
          x = c.x + Math.cos(angle) * dist;
          y = c.y + Math.sin(angle) * dist;
        } else {
          x = rand() * (width - 60) + 30;
          y = rand() * (height - 60) + 30;
        }

        if (x < 24 || x > width - 24 || y < 24 || y > height - 24) continue;
        const tooClose = nodes.some(
          (existing) => Math.hypot(existing.baseX - x, existing.baseY - y) < minSpacing
        );
        if (tooClose) continue;

        const isHub = rand() < 0.25;
        nodes.push({
          x,
          y,
          baseX: x,
          baseY: y,
          vx: (rand() - 0.5) * 0.3,
          vy: (rand() - 0.5) * 0.3,
          driftAmpX: 8 + rand() * 14,
          driftAmpY: 8 + rand() * 14,
          driftSpeed: 0.28 + rand() * 0.42,
          phase: rand() * Math.PI * 2,
          radius: isHub ? 4.8 + rand() * 1.8 : 2.3 + rand() * 1.3,
          isHub,
          ripple: 0,
        });
      }

      // Connect nodes over wider spans for larger structural wireframe geometry
      const edgeKeys = new Set();
      const maxNeighborDist = width < 768 ? 260 : 370;

      nodes.forEach((src, i) => {
        const neighbors = nodes
          .map((dst, j) => ({
            dst,
            j,
            dist: i === j ? Infinity : Math.hypot(dst.baseX - src.baseX, dst.baseY - src.baseY),
          }))
          .filter((item) => item.dist < maxNeighborDist)
          .sort((a, b) => a.dist - b.dist);

        const linkCount = src.isHub ? 4 : 2 + (i % 2);
        neighbors.slice(0, linkCount).forEach(({ dst, j, dist }) => {
          const key = i < j ? `${i}-${j}` : `${j}-${i}`;
          if (edgeKeys.has(key)) return;
          edgeKeys.add(key);

          // Curve offset breaks straight-grid symmetry
          const curveBias = (rand() - 0.5) * 44;
          edges.push({
            src,
            dst,
            curveBias,
            weight: Math.max(0.18, 1 - dist / maxNeighborDist),
          });
        });

        // Sparse long-range irregular bridge connections across clusters
        if (src.isHub && rand() < 0.75) {
          const farCandidates = neighbors.filter((n) => n.dist > maxNeighborDist * 0.55);
          const pick = farCandidates[Math.floor(rand() * Math.max(1, farCandidates.length))];
          if (pick) {
            const key = i < pick.j ? `${i}-${pick.j}` : `${pick.j}-${i}`;
            if (!edgeKeys.has(key)) {
              edgeKeys.add(key);
              edges.push({
                src,
                dst: pick.dst,
                curveBias: (rand() - 0.5) * 58,
                weight: 0.35,
              });
            }
          }
        }
      });

      // Larger irregular faceted structural frames anchored around major hubs
      const polyBaseScale = width < 768 ? 0.68 : 1.0;
      nodes
        .filter((n) => n.isHub)
        .slice(0, 6)
        .forEach((hub, idx) => {
          const sides = 5 + (idx % 3); // irregular pentagons, hexagons, heptagons
          const pts = [];
          for (let s = 0; s < sides; s += 1) {
            const a = (s / sides) * Math.PI * 2 + (rand() - 0.5) * 0.42;
            const r = (95 + rand() * 135) * polyBaseScale;
            pts.push({ a, r });
          }
          polygons.push({
            hub,
            pts,
            rotSpeed: (rand() - 0.5) * 0.08,
            rotOffset: rand() * Math.PI * 2,
          });
        });

      // Moderate, calm signal pulses along large irregular pathways
      const pulseCount = Math.min(22, Math.max(10, Math.floor(edges.length * 0.24)));
      const palette = ["#38bdf8", "#34d399", "#818cf8", "#2dd4bf"];
      for (let p = 0; p < pulseCount; p += 1) {
        if (edges.length === 0) break;
        const edge = edges[Math.floor(rand() * edges.length)];
        pulses.push({
          edge,
          reverse: rand() < 0.5,
          t: rand(),
          speed: 0.0022 + rand() * 0.0032,
          color: palette[p % palette.length],
        });
      }
    };

    const getQuadPoint = (edge, t) => {
      const { src, dst, curveBias } = edge;
      const mx = (src.x + dst.x) * 0.5;
      const my = (src.y + dst.y) * 0.5;
      const dx = dst.x - src.x;
      const dy = dst.y - src.y;
      const len = Math.max(1, Math.hypot(dx, dy));
      const cx = mx + (-dy / len) * curveBias;
      const cy = my + (dx / len) * curveBias;
      const u = 1 - t;
      return {
        x: u * u * src.x + 2 * u * t * cx + t * t * dst.x,
        y: u * u * src.y + 2 * u * t * cy + t * t * dst.y,
        cx,
        cy,
      };
    };

    buildNetwork();
    window.addEventListener("resize", buildNetwork);

    let tick = 0;
    const render = () => {
      tick += 0.012;

      const bgGrad = ctx.createLinearGradient(0, 0, width, height);
      bgGrad.addColorStop(0, "#040812");
      bgGrad.addColorStop(0.55, "#0a1324");
      bgGrad.addColorStop(1, "#06111c");
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, width, height);

      // Asymmetric ambient light fields
      const glowA = ctx.createRadialGradient(
        width * 0.18,
        height * 0.22,
        8,
        width * 0.18,
        height * 0.22,
        Math.max(width, height) * 0.44
      );
      glowA.addColorStop(0, "rgba(56, 189, 248, 0.14)");
      glowA.addColorStop(1, "rgba(56, 189, 248, 0)");
      ctx.fillStyle = glowA;
      ctx.fillRect(0, 0, width, height);

      const glowB = ctx.createRadialGradient(
        width * 0.82,
        height * 0.76,
        8,
        width * 0.82,
        height * 0.76,
        Math.max(width, height) * 0.46
      );
      glowB.addColorStop(0, "rgba(45, 212, 191, 0.12)");
      glowB.addColorStop(1, "rgba(45, 212, 191, 0)");
      ctx.fillStyle = glowB;
      ctx.fillRect(0, 0, width, height);

      if (!reduceMotion) {
        nodes.forEach((n) => {
          n.x = n.baseX + Math.sin(tick * n.driftSpeed + n.phase) * n.driftAmpX;
          n.y = n.baseY + Math.cos(tick * n.driftSpeed * 0.9 + n.phase) * n.driftAmpY;
          if (n.ripple > 0) n.ripple = Math.max(0, n.ripple - 0.025);
        });
      }

      // Draw larger irregular structural polygonal frames with subtle corner accents
      polygons.forEach((poly, pIdx) => {
        const rot = poly.rotOffset + (reduceMotion ? 0 : tick * poly.rotSpeed);
        ctx.strokeStyle =
          pIdx % 2 === 0
            ? "rgba(56, 189, 248, 0.16)"
            : "rgba(148, 163, 184, 0.15)";
        ctx.fillStyle =
          pIdx % 2 === 0
            ? "rgba(56, 189, 248, 0.024)"
            : "rgba(45, 212, 191, 0.018)";
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        const vertices = [];
        poly.pts.forEach((pt, idx) => {
          const px = poly.hub.x + Math.cos(pt.a + rot) * pt.r;
          const py = poly.hub.y + Math.sin(pt.a + rot) * pt.r;
          vertices.push({ x: px, y: py });
          if (idx === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        });
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Crisp subtle vertex pins on frame corners
        ctx.fillStyle = "rgba(148, 163, 184, 0.28)";
        vertices.forEach((v) => {
          ctx.beginPath();
          ctx.arc(v.x, v.y, 1.8, 0, Math.PI * 2);
          ctx.fill();
        });
      });

      // Draw curved irregular neural edges
      ctx.lineWidth = 1;
      edges.forEach((edge) => {
        const pt = getQuadPoint(edge, 0.5);
        ctx.strokeStyle = `rgba(148, 163, 184, ${0.09 + edge.weight * 0.12})`;
        ctx.beginPath();
        ctx.moveTo(edge.src.x, edge.src.y);
        ctx.quadraticCurveTo(pt.cx, pt.cy, edge.dst.x, edge.dst.y);
        ctx.stroke();
      });

      // Draw bidirectional signal pulses along curved irregular paths
      if (!reduceMotion) {
        pulses.forEach((pulse) => {
          pulse.t += pulse.speed;
          if (pulse.t >= 1) {
            const arrivedNode = pulse.reverse ? pulse.edge.src : pulse.edge.dst;
            arrivedNode.ripple = 1;
            pulse.t = 0;
            if (edges.length > 0) {
              pulse.edge = edges[Math.floor(Math.random() * edges.length)];
              pulse.reverse = Math.random() < 0.5;
            }
          }

          const progress = pulse.reverse ? 1 - pulse.t : pulse.t;
          const tailProgress = pulse.reverse
            ? Math.min(1, progress + 0.12)
            : Math.max(0, progress - 0.12);

          const head = getQuadPoint(pulse.edge, progress);
          const tail = getQuadPoint(pulse.edge, tailProgress);

          const grad = ctx.createLinearGradient(tail.x, tail.y, head.x, head.y);
          grad.addColorStop(0, "rgba(56, 189, 248, 0)");
          grad.addColorStop(1, pulse.color);

          ctx.strokeStyle = grad;
          ctx.lineWidth = 1.7;
          ctx.beginPath();
          ctx.moveTo(tail.x, tail.y);
          ctx.lineTo(head.x, head.y);
          ctx.stroke();

          ctx.fillStyle = pulse.color;
          ctx.beginPath();
          ctx.arc(head.x, head.y, 2.2, 0, Math.PI * 2);
          ctx.fill();
        });
      }

      // Draw neurons + arrival ripples on hubs
      nodes.forEach((n) => {
        const pulseGlow = 0.45 + 0.35 * Math.sin(tick * 1.4 + n.phase);
        if (n.ripple > 0.05) {
          ctx.strokeStyle = `rgba(56, 189, 248, ${n.ripple * 0.45})`;
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.arc(n.x, n.y, n.radius + (1 - n.ripple) * 16, 0, Math.PI * 2);
          ctx.stroke();
        }

        ctx.fillStyle = n.isHub
          ? `rgba(45, 212, 191, ${0.16 * pulseGlow})`
          : `rgba(56, 189, 248, ${0.13 * pulseGlow})`;
        ctx.beginPath();
        ctx.arc(n.x, n.y, n.radius * 3.0, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = n.isHub
          ? `rgba(241, 245, 249, ${0.65 + pulseGlow * 0.3})`
          : `rgba(203, 213, 225, ${0.4 + pulseGlow * 0.35})`;
        ctx.beginPath();
        ctx.arc(n.x, n.y, n.radius, 0, Math.PI * 2);
        ctx.fill();
      });

      if (!reduceMotion) {
        animId = window.requestAnimationFrame(render);
      }
    };

    render();

    return () => {
      window.removeEventListener("resize", buildNetwork);
      if (animId) window.cancelAnimationFrame(animId);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className={`pointer-events-none ${contained ? "absolute" : "fixed"} inset-0 h-full w-full ${className}`}
    />
  );
}
