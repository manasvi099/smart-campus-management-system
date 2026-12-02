// Topbar.js
import { useState } from "react";
import { theme } from "./theme";
import { useAuth } from "./AuthContext";

// A "name" that's just the email's ID part (e.g. a university roll number
// like "2505112070009") isn't a real name — treat it as unset so we never
// display it to the person as if it were one.
function isPlaceholderName(name, email) {
  const trimmed = (name || "").trim();
  if (!trimmed) return true;
  if (/^\d+$/.test(trimmed)) return true;
  const emailPrefix = (email || "").split("@")[0]?.toLowerCase();
  if (emailPrefix && trimmed.toLowerCase() === emailPrefix) return true;
  return false;
}

export default function Topbar() {
  const { session, profile, profileLoading, updateName } = useAuth();
  const [editing, setEditing] = useState(false);
  const [nameInput, setNameInput] = useState("");
  const [saving, setSaving] = useState(false);

  const email = session?.user?.email;
  const hasRealName = !isPlaceholderName(profile?.full_name, email);
  const displayName = profileLoading ? "..." : hasRealName ? profile.full_name : null;

  const startEdit = () => {
    setNameInput(hasRealName ? profile?.full_name || "" : "");
    setEditing(true);
  };

  const save = async () => {
    if (!nameInput.trim()) return;
    setSaving(true);
    await updateName(nameInput.trim());
    setSaving(false);
    setEditing(false);
  };

  return (
    <div
      className="sc-topbar"
      style={{
        display: "flex",
        justifyContent: "flex-end",
        alignItems: "center",
        padding: "14px 32px",
        background: theme.colors.white,
        borderBottom: `1px solid ${theme.colors.border}`,
      }}
    >
      {editing ? (
        <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
          <input
            autoFocus
            value={nameInput}
            onChange={(e) => setNameInput(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && save()}
            placeholder="Your name"
            style={{
              padding: "6px 10px",
              borderRadius: "6px",
              border: `1px solid ${theme.colors.border}`,
              fontSize: "13px",
              fontFamily: theme.font.body,
            }}
          />
          <button
            onClick={save}
            disabled={saving}
            style={{
              padding: "6px 12px", borderRadius: "6px", border: "none",
              background: theme.colors.gold, color: theme.colors.navy,
              fontWeight: 700, fontSize: "12px", cursor: "pointer",
            }}
          >
            {saving ? "..." : "Save"}
          </button>
          <button
            onClick={() => setEditing(false)}
            style={{
              padding: "6px 10px", borderRadius: "6px", border: "none",
              background: "transparent", color: theme.colors.textMuted,
              fontSize: "12px", cursor: "pointer",
            }}
          >
            Cancel
          </button>
        </div>
      ) : !profileLoading && !hasRealName ? (
        // No real name on file yet (blank, or an old account where a
        // roll-number/email got saved as the "name") — prompt to set one
        // instead of ever showing that number/email as if it were a name.
        <button
          onClick={startEdit}
          style={{
            display: "flex", alignItems: "center", gap: "8px",
            background: theme.colors.cream, border: `1px dashed ${theme.colors.gold}`,
            borderRadius: "999px", padding: "6px 14px", cursor: "pointer",
            fontFamily: theme.font.body, fontSize: "13px", color: theme.colors.navy, fontWeight: 600,
          }}
        >
          ✎ Add your name
        </button>
      ) : (
        <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
          <div
            style={{
              width: "34px",
              height: "34px",
              borderRadius: "50%",
              background: theme.colors.gold,
              color: theme.colors.navy,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontWeight: 700,
              fontSize: "14px",
            }}
          >
            {displayName ? displayName.charAt(0).toUpperCase() : "?"}
          </div>
          <span style={{ fontFamily: theme.font.body, fontSize: "14px", color: theme.colors.textDark }}>
            Hi! <strong>{displayName || "..."}</strong>
            {profile?.role === "super_admin" && (
              <span
                style={{
                  marginLeft: "8px",
                  fontSize: "10px",
                  fontWeight: 700,
                  color: theme.colors.gold,
                  border: `1px solid ${theme.colors.gold}`,
                  borderRadius: "6px",
                  padding: "2px 6px",
                }}
              >
                SUPER ADMIN
              </span>
            )}
          </span>
          <button
            onClick={startEdit}
            title="Edit name"
            style={{
              background: "none", border: "none", cursor: "pointer",
              color: theme.colors.textMuted, fontSize: "13px", padding: "2px",
            }}
          >
            ✎
          </button>
        </div>
      )}

      <style>{`
        @media (max-width: 768px) {
          .sc-topbar { padding: 14px 16px 14px 64px !important; }
        }
      `}</style>
    </div>
  );
}