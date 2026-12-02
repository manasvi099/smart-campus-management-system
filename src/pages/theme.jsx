// theme.js
// Shared design tokens — matches the existing Smart Campus navy/gold design

export const theme = {
  colors: {
    navy: "#0f1b3d",
    navyLight: "#16244f",
    gold: "#d1a94c",
    goldDark: "#b8912f",
    cream: "#f5f2ea",
    white: "#ffffff",
    textDark: "#1a1a1a",
    textMuted: "#6b7280",
    border: "#e5e2d8",
    success: "#1f9d55",
    successBg: "#e6f6ec",
    warning: "#b8912f",
    warningBg: "#faf1de",
    danger: "#c0392b",
    dangerBg: "#fbe9e7",
  },
  font: {
    display: "'Playfair Display', Georgia, serif",
    body: "'Inter', -apple-system, sans-serif",
  },
  radius: "10px",
  shadow: "0 1px 3px rgba(15, 27, 61, 0.08)",
};

// Status → color mapping used across Rooms, Bookings, Predictions
export const statusStyles = {
  Available: { color: theme.colors.success, bg: theme.colors.successBg },
  Occupied: { color: theme.colors.danger, bg: theme.colors.dangerBg },
  Maintenance: { color: theme.colors.warning, bg: theme.colors.warningBg },
};

export const recommendationStyles = {
  "Good fit": { color: theme.colors.success, bg: theme.colors.successBg },
  "Consider a smaller room": { color: theme.colors.warning, bg: theme.colors.warningBg },
  "Consider a larger room": { color: theme.colors.warning, bg: theme.colors.warningBg },
};

export const Badge = ({ label, styleMap, fallback }) => {
  const s = styleMap[label] || fallback || { color: theme.colors.textMuted, bg: theme.colors.cream };
  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        alignSelf: "flex-start",
        width: "fit-content",
        height: "fit-content",
        lineHeight: "1.4",
        color: s.color,
        background: s.bg,
        padding: "4px 12px",
        borderRadius: "999px",
        fontSize: "12px",
        fontWeight: 600,
        letterSpacing: "0.03em",
        textTransform: "uppercase",
        whiteSpace: "nowrap",
      }}
    >
      {label}
    </span>
  );
};