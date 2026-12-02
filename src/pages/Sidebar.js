// Sidebar.js
import { useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { theme } from "./theme";
import { useAuth } from "./AuthContext";

const NAV_ITEMS = [
  { label: "Overview", path: "/", icon: "▦" },
  { label: "Rooms & Resources", path: "/rooms", icon: "🏛", superAdminOnly: true },
  { label: "Bookings", path: "/bookings", icon: "🗓" },
  { label: "Scan QR", path: "/scan", icon: "📷" },
  { label: "AI Predictions", path: "/predictions", icon: "✦" },
  { label: "Insights", path: "/insights", icon: "📊", superAdminOnly: true },
];

export default function Sidebar() {
  const [open, setOpen] = useState(false);
  const location = useLocation();
  const { session, signOut, profile } = useAuth();
  const isSuperAdmin = profile?.role === "super_admin";
  const visibleItems = NAV_ITEMS.filter((item) => !item.superAdminOnly || isSuperAdmin);

  return (
    <>
      {/* Hamburger button — only visible on mobile via CSS below */}
      <button
        className="sc-hamburger"
        onClick={() => setOpen(true)}
        style={{
          display: "none",
          position: "fixed",
          top: "16px",
          left: "16px",
          zIndex: 50,
          background: theme.colors.navy,
          color: theme.colors.white,
          border: "none",
          borderRadius: "8px",
          width: "40px",
          height: "40px",
          fontSize: "18px",
          cursor: "pointer",
        }}
      >
        ☰
      </button>

      {/* Overlay behind the sidebar on mobile when open */}
      {open && (
        <div
          onClick={() => setOpen(false)}
          className="sc-overlay"
          style={{
            display: "none",
            position: "fixed", inset: 0, background: "rgba(0,0,0,0.4)", zIndex: 40,
          }}
        />
      )}

      <aside
        className={`sc-sidebar ${open ? "sc-sidebar-open" : ""}`}
        style={{
          width: "260px",
          minHeight: "100vh",
          background: theme.colors.navy,
          color: theme.colors.white,
          padding: "24px 20px",
          boxSizing: "border-box",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
        }}
      >
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: "10px", marginBottom: "32px" }}>
            {/* CHANGED: was /logo512.png (default CRA placeholder icon).
                Now points to the real Parul University crest — place the
                image at public/parul-logo.png (no rounded crop/border since
                it's a crest, not a circular badge). */}
            <img
              src="/parul-logo.png"
              alt="Parul University"
              style={{ width: "40px", height: "auto", flexShrink: 0 }}
            />
            <div style={{ display: "flex", flexDirection: "column", lineHeight: 1.2 }}>
              <span style={{ fontFamily: theme.font.display, fontSize: "16px", fontWeight: 700 }}>
                Parul University
              </span>
              <span style={{ fontSize: "11px", opacity: 0.7 }}>
                Smart Campus
              </span>
            </div>
            {/* Close button — mobile only */}
            <button
              className="sc-close"
              onClick={() => setOpen(false)}
              style={{
                display: "none", marginLeft: "auto", background: "none", border: "none",
                color: theme.colors.white, fontSize: "20px", cursor: "pointer",
              }}
            >
              ✕
            </button>
          </div>

          <nav style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
            {visibleItems.map((item) => {
              const active = location.pathname === item.path;
              return (
                <Link
                  key={item.path}
                  to={item.path}
                  onClick={() => setOpen(false)}
                  style={{
                    display: "flex", alignItems: "center", gap: "10px",
                    padding: "12px 14px", borderRadius: "8px",
                    background: active ? theme.colors.gold : "transparent",
                    color: active ? theme.colors.navy : theme.colors.white,
                    fontWeight: active ? 700 : 500,
                    textDecoration: "none", fontSize: "14px",
                  }}
                >
                  <span>{item.icon}</span>
                  {item.label}
                </Link>
              );
            })}
          </nav>
        </div>

        <div>
          <div style={{ fontSize: "11px", opacity: 0.6, marginBottom: "10px", wordBreak: "break-all" }}>
            {session?.user?.email}
          </div>
          <button
            onClick={signOut}
            style={{
              width: "100%", padding: "10px", borderRadius: "8px", border: "1px solid rgba(255,255,255,0.2)",
              background: "transparent", color: theme.colors.white, fontSize: "13px", cursor: "pointer",
            }}
          >
            Log Out
          </button>
        </div>
      </aside>

      {/* Responsive behavior via a plain <style> tag — no extra CSS file needed */}
      <style>{`
        @media (max-width: 768px) {
          .sc-hamburger { display: flex !important; align-items: center; justify-content: center; }
          .sc-overlay { display: block !important; }
          .sc-close { display: block !important; }
          .sc-sidebar {
            position: fixed;
            top: 0;
            left: -280px;
            z-index: 45;
            transition: left 0.25s ease;
          }
          .sc-sidebar-open {
            left: 0;
          }
        }
      `}</style>
    </>
  );
}