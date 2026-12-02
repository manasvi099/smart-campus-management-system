// NotFound.js
import { Link } from "react-router-dom";
import { theme } from "./theme";

export default function NotFoundPage() {
  return (
    <div style={{
      fontFamily: theme.font.body,
      color: theme.colors.textDark,
      textAlign: "center",
      padding: "100px 20px",
    }}>
      <div style={{
        fontFamily: theme.font.display,
        fontSize: "80px",
        fontWeight: 700,
        color: theme.colors.gold,
        marginBottom: "8px",
      }}>
        404
      </div>
      <h1 style={{ fontFamily: theme.font.display, fontSize: "28px", marginBottom: "12px" }}>
        Page not found
      </h1>
      <p style={{ color: theme.colors.textMuted, marginBottom: "28px" }}>
        The page you're looking for doesn't exist or may have moved.
      </p>
      <Link
        to="/"
        style={{
          display: "inline-block",
          background: theme.colors.gold,
          color: theme.colors.navy,
          padding: "12px 28px",
          borderRadius: "8px",
          fontWeight: 700,
          textDecoration: "none",
          fontSize: "14px",
        }}
      >
        Back to Dashboard
      </Link>
    </div>
  );
}