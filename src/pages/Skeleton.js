// Skeleton.js
import { theme } from "./theme";

// Reusable shimmering placeholder card — use while data is "loading"
export function SkeletonCard({ height = 90 }) {
  return (
    <div
      style={{
        background: theme.colors.white,
        border: `1px solid ${theme.colors.border}`,
        borderRadius: theme.radius,
        padding: "20px 24px",
        height: `${height}px`,
        boxShadow: theme.shadow,
        overflow: "hidden",
        position: "relative",
      }}
    >
      <div className="sc-shimmer" style={shimmerBar(60, "70%")} />
      <div className="sc-shimmer" style={shimmerBar(40, "45%")} />
      <div className="sc-shimmer" style={shimmerBar(40, "30%")} />

      <style>{`
        .sc-shimmer {
          background: linear-gradient(90deg, #ece9df 25%, #f5f2ea 50%, #ece9df 75%);
          background-size: 200% 100%;
          animation: sc-shimmer-move 1.4s infinite;
          border-radius: 4px;
        }
        @keyframes sc-shimmer-move {
          0% { background-position: 200% 0; }
          100% { background-position: -200% 0; }
        }
        @media (prefers-reduced-motion: reduce) {
          .sc-shimmer { animation: none; }
        }
      `}</style>
    </div>
  );
}

function shimmerBar(topOffset, width) {
  return {
    position: "absolute",
    top: `${topOffset}%`,
    left: "24px",
    width,
    height: "12px",
  };
}

// Renders N skeleton cards stacked, matching your existing card lists
export function SkeletonList({ count = 4 }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
      {Array.from({ length: count }).map((_, i) => (
        <SkeletonCard key={i} />
      ))}
    </div>
  );
}