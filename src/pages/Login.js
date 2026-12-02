// Login.js
import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { theme } from "./theme";
import { useAuth } from "./AuthContext";
import { supabase } from "./supabase";

const ALLOWED_DOMAIN = "@paruluniversity.ac.in";

function isUniversityEmail(email) {
  return email.trim().toLowerCase().endsWith(ALLOWED_DOMAIN);
}

export default function Login() {
  const { signIn, signUp, resetPassword } = useAuth();
  const navigate = useNavigate();
  const [mode, setMode] = useState("login"); // "login" | "signup" | "forgot"
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [isRecovery, setIsRecovery] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState("");
  const [knownName, setKnownName] = useState(""); // filled in as soon as we recognize the email

  // As soon as a valid university email is typed, look up the matching
  // profile so we can show "Welcome back, <name>" before they even log in.
  useEffect(() => {
    if (mode !== "login" || !isUniversityEmail(email)) {
      setKnownName("");
      return;
    }
    const timer = setTimeout(async () => {
      const { data } = await supabase
        .from("profiles")
        .select("full_name")
        .eq("email", email.trim().toLowerCase())
        .maybeSingle();
      setKnownName(data?.full_name || "");
    }, 400);
    return () => clearTimeout(timer);
  }, [email, mode]);

  // Detects the special link Supabase sends in the password-reset email.
  // When someone arrives here from that email, show the "set new password"
  // screen instead of the normal login form.
  useEffect(() => {
    const hash = window.location.hash;
    if (hash.includes("type=recovery")) {
      setIsRecovery(true);
    }
  }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setNotice("");

    if (!isUniversityEmail(email)) {
      setError(`Only Parul University email addresses (${ALLOWED_DOMAIN}) are allowed.`);
      return;
    }

    setLoading(true);
    try {
      if (mode === "login") {
        const { error } = await signIn(email, password);
        if (error) throw error;
        navigate("/");
      } else if (mode === "signup") {
        if (!name.trim()) {
          setError("Please enter your name.");
          setLoading(false);
          return;
        }
        const { error } = await signUp(email, password, name.trim());
        if (error) throw error;
        setNotice("Account created! You can now log in (check email if confirmation is required).");
        setMode("login");
      } else if (mode === "forgot") {
        const { error } = await resetPassword(email);
        if (error) throw error;
        setNotice("Password reset link sent to your email.");
        setMode("login");
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleSetNewPassword = async (e) => {
    e.preventDefault();
    setError("");
    setNotice("");
    setLoading(true);
    try {
      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) throw error;
      setNotice("Password updated! You can log in with your new password.");
      setIsRecovery(false);
      setMode("login");
      setNewPassword("");
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={{
      minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center",
      background: theme.colors.cream, fontFamily: theme.font.body,
    }}>
      <div style={{
        background: theme.colors.white, borderRadius: theme.radius, padding: "40px",
        width: "380px", maxWidth: "90vw", boxShadow: theme.shadow,
      }}>
        <div style={{ display: "flex", alignItems: "center", gap: "10px", marginBottom: "24px" }}>
          {/* Parul University logo — file lives at public/parul-logo.png */}
          <img
            src="/parul-logo.png"
            alt="Parul University"
            style={{ width: "44px", height: "44px", objectFit: "contain", flexShrink: 0 }}
          />
          <div style={{ display: "flex", flexDirection: "column", lineHeight: 1.2 }}>
            <span style={{ fontFamily: theme.font.display, fontSize: "18px", fontWeight: 700, color: theme.colors.navy }}>
              Parul University
            </span>
            <span style={{ fontSize: "11px", color: theme.colors.textMuted }}>
              Smart Campus
            </span>
          </div>
        </div>

        {error && (
          <div style={{ background: theme.colors.dangerBg, color: theme.colors.danger, padding: "10px 14px", borderRadius: "8px", fontSize: "13px", marginBottom: "16px" }}>
            {error}
          </div>
        )}
        {notice && (
          <div style={{ background: theme.colors.successBg, color: theme.colors.success, padding: "10px 14px", borderRadius: "8px", fontSize: "13px", marginBottom: "16px" }}>
            {notice}
          </div>
        )}

        {isRecovery ? (
          // ---------- SET NEW PASSWORD SCREEN (after clicking email link) ----------
          <>
            <h2 style={{ fontFamily: theme.font.display, fontSize: "22px", marginBottom: "4px", color: theme.colors.navy }}>
              Set new password
            </h2>
            <p style={{ color: theme.colors.textMuted, fontSize: "13px", marginBottom: "20px" }}>
              Enter your new password below.
            </p>

            <form onSubmit={handleSetNewPassword} style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
              <div>
                <label style={{ fontSize: "12px", fontWeight: 600, color: theme.colors.textMuted, display: "block", marginBottom: "6px" }}>
                  New Password
                </label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  style={inputStyle}
                  placeholder="••••••••"
                />
              </div>

              <button
                type="submit"
                disabled={loading}
                style={{
                  padding: "12px", borderRadius: "8px", border: "none",
                  background: theme.colors.gold, color: theme.colors.navy, fontWeight: 700,
                  cursor: loading ? "not-allowed" : "pointer", opacity: loading ? 0.7 : 1, marginTop: "6px",
                }}
              >
                {loading ? "Please wait..." : "Update Password"}
              </button>
            </form>
          </>
        ) : (
          // ---------- LOGIN / SIGNUP / FORGOT PASSWORD SCREEN ----------
          <>
            <h2 style={{ fontFamily: theme.font.display, fontSize: "22px", marginBottom: "4px", color: theme.colors.navy }}>
              {mode === "login" ? "Welcome back" : mode === "signup" ? "Create an account" : "Reset password"}
            </h2>
            <p style={{ color: theme.colors.textMuted, fontSize: "13px", marginBottom: "20px" }}>
              {mode === "login"
                ? "Log in with your Parul University email."
                : mode === "signup"
                ? "Sign up with your @paruluniversity.ac.in email."
                : "Enter your university email to get a reset link."}
            </p>

            <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
              {mode === "signup" && (
                <div>
                  <label style={{ fontSize: "12px", fontWeight: 600, color: theme.colors.textMuted, display: "block", marginBottom: "6px" }}>
                    Full Name
                  </label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    style={inputStyle}
                    placeholder="e.g. Your Name"
                  />
                </div>
              )}

              <div>
                <label style={{ fontSize: "12px", fontWeight: 600, color: theme.colors.textMuted, display: "block", marginBottom: "6px" }}>
                  University Email
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  style={inputStyle}
                  placeholder="yourname@paruluniversity.ac.in"
                />
                {mode === "login" && knownName && (
                  <p style={{ fontSize: "12px", color: theme.colors.success, marginTop: "6px", marginBottom: 0 }}>
                    Welcome back, {knownName} 👋
                  </p>
                )}
              </div>

              {mode !== "forgot" && (
                <div>
                  <label style={{ fontSize: "12px", fontWeight: 600, color: theme.colors.textMuted, display: "block", marginBottom: "6px" }}>
                    Password
                  </label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    style={inputStyle}
                    placeholder="••••••••"
                  />
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                style={{
                  padding: "12px", borderRadius: "8px", border: "none",
                  background: theme.colors.gold, color: theme.colors.navy, fontWeight: 700,
                  cursor: loading ? "not-allowed" : "pointer", opacity: loading ? 0.7 : 1, marginTop: "6px",
                }}
              >
                {loading ? "Please wait..." : mode === "login" ? "Log In" : mode === "signup" ? "Sign Up" : "Send Reset Link"}
              </button>
            </form>

            {mode === "login" && (
              <p style={{ textAlign: "center", fontSize: "12px", marginTop: "12px" }}>
                <button
                  onClick={() => { setMode("forgot"); setError(""); setNotice(""); }}
                  style={{ background: "none", border: "none", color: theme.colors.textMuted, cursor: "pointer", textDecoration: "underline", padding: 0 }}
                >
                  Forgot password?
                </button>
              </p>
            )}

            <p style={{ textAlign: "center", fontSize: "13px", color: theme.colors.textMuted, marginTop: "18px" }}>
              {mode === "login" ? (
                <>
                  Don't have an account?{" "}
                  <button
                    onClick={() => { setMode("signup"); setError(""); setNotice(""); }}
                    style={{ background: "none", border: "none", color: theme.colors.navy, fontWeight: 700, cursor: "pointer", textDecoration: "underline", padding: 0 }}
                  >
                    Sign up
                  </button>
                </>
              ) : (
                <button
                  onClick={() => { setMode("login"); setError(""); setNotice(""); }}
                  style={{ background: "none", border: "none", color: theme.colors.navy, fontWeight: 700, cursor: "pointer", textDecoration: "underline", padding: 0 }}
                >
                  Back to log in
                </button>
              )}
            </p>
          </>
        )}
      </div>
    </div>
  );
}

const inputStyle = {
  width: "100%",
  padding: "10px 12px",
  borderRadius: "8px",
  border: `1px solid ${theme.colors.border}`,
  fontSize: "14px",
  boxSizing: "border-box",
  fontFamily: theme.font.body,
};