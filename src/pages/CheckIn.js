// CheckIn.js — public page, opens when someone scans a booking's QR code
// with their own phone camera. No login required.
//
// Each visitor types their name and taps "I am attending this session" —
// this adds THEM (by name) to the attendees roster, instead of just
// flipping one shared checked_in flag for the whole booking. That's why
// re-opening the same QR still works and lets more people check in: the
// booking-level flag only records that at least one person has arrived,
// while the real attendance count comes from the attendees table.
import { useState, useEffect, useCallback } from "react";
import { useParams, Link } from "react-router-dom";
import { theme } from "./theme";
import { supabase, fetchBookingWithRoster, addAttendee } from "./supabase";

export default function CheckInPage() {
  const { id } = useParams();
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [booking, setBooking] = useState(null);
  const [totalPlanned, setTotalPlanned] = useState(0);
  const [totalAttended, setTotalAttended] = useState(0);

  const [name, setName] = useState("");
  const [status, setStatus] = useState(null); // null | "submitting" | "done" | "error"
  const [error, setError] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    const result = await fetchBookingWithRoster(id);
    setLoading(false);
    if (result.error || !result.booking) {
      setNotFound(true);
      return;
    }
    setBooking(result.booking);
    setTotalPlanned(result.totalPlanned);
    setTotalAttended(result.totalAttended);
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  const submit = async (e) => {
    e.preventDefault();
    if (!name.trim()) return;
    setStatus("submitting");
    setError(null);

    const { error: addErr } = await addAttendee(id, name);
    if (addErr) {
      setError(addErr.message || "Check-in fail thayu. Try again.");
      setStatus("error");
      return;
    }

    // Mark the booking itself as "someone has arrived" too, for the
    // simple ✓/✗ views (Bookings list, Scan log) that don't show a roster.
    // Best-effort only — the attendee row above is what actually counts.
    if (!booking?.checked_in) {
      await supabase
        .from("bookings")
        .update({ checked_in: true, checked_in_at: new Date().toISOString() })
        .eq("id", id);
    }

    setTotalAttended((n) => n + 1);
    setStatus("done");
  };

  const checkInAnother = () => {
    setName("");
    setStatus(null);
    setError(null);
  };

  return (
    <div style={{
      minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center",
      background: theme.colors.cream, fontFamily: theme.font.body, padding: "20px", boxSizing: "border-box",
    }}>
      <div style={{
        background: theme.colors.white, borderRadius: theme.radius, boxShadow: theme.shadow,
        padding: "32px", width: "100%", maxWidth: "380px", textAlign: "center", boxSizing: "border-box",
      }}>
        <div style={{
          background: theme.colors.gold, color: theme.colors.navy, fontWeight: 700,
          width: "44px", height: "44px", borderRadius: "10px", display: "flex",
          alignItems: "center", justifyContent: "center", fontSize: "16px", margin: "0 auto 16px",
        }}>
          SC
        </div>

        {loading ? (
          <div style={{ color: theme.colors.textMuted }}>Loading booking...</div>
        ) : notFound ? (
          <>
            <h2 style={{ fontFamily: theme.font.display, fontSize: "20px", marginBottom: "8px" }}>
              Booking na malyu
            </h2>
            <p style={{ color: theme.colors.textMuted, fontSize: "14px" }}>
              Aa QR code invalid che ke booking delete thai gayu che.
            </p>
          </>
        ) : (
          <>
            <h2 style={{ fontFamily: theme.font.display, fontSize: "20px", marginBottom: "4px" }}>
              {booking.room}
            </h2>
            <div style={{ color: theme.colors.textMuted, fontSize: "14px", marginBottom: "4px" }}>
              {booking.date} • {booking.time}
            </div>
            <div style={{ fontSize: "14px", marginBottom: "14px" }}>{booking.purpose}</div>

            <div style={{
              display: "inline-block", background: theme.colors.cream, color: theme.colors.textDark,
              fontSize: "13px", fontWeight: 600, borderRadius: "999px", padding: "6px 14px",
              marginBottom: "20px",
            }}>
              {totalAttended} of {totalPlanned} attending
            </div>

            {status === "done" ? (
              <>
                <div style={{
                  background: theme.colors.successBg, color: theme.colors.success,
                  borderRadius: "8px", padding: "14px", fontSize: "14px", fontWeight: 600, marginBottom: "14px",
                }}>
                  ✓ Thanks, {name.trim()} — you're marked as attending!
                </div>
                <button
                  onClick={checkInAnother}
                  style={{
                    width: "100%", background: "none", color: theme.colors.navy,
                    border: `1px solid ${theme.colors.border}`, borderRadius: "8px", padding: "10px",
                    fontSize: "13px", fontWeight: 600, cursor: "pointer",
                  }}
                >
                  Check in someone else on this phone
                </button>
              </>
            ) : (
              <form onSubmit={submit}>
                <label style={{
                  display: "block", textAlign: "left", fontSize: "12px",
                  color: theme.colors.textMuted, marginBottom: "6px", fontWeight: 600,
                }}>
                  Your name
                </label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Priya Patel"
                  autoFocus
                  style={{
                    width: "100%", padding: "12px", borderRadius: "8px",
                    border: `1px solid ${theme.colors.border}`, fontSize: "14px",
                    boxSizing: "border-box", marginBottom: "12px",
                  }}
                />
                <button
                  type="submit"
                  disabled={!name.trim() || status === "submitting"}
                  style={{
                    width: "100%", background: theme.colors.navy, color: theme.colors.white,
                    border: "none", borderRadius: "8px", padding: "14px", fontSize: "15px",
                    fontWeight: 700, cursor: !name.trim() || status === "submitting" ? "default" : "pointer",
                    opacity: !name.trim() ? 0.6 : 1,
                  }}
                >
                  {status === "submitting" ? "Checking in..." : "I am attending this session"}
                </button>
                {status === "error" && (
                  <div style={{ color: theme.colors.danger, fontSize: "13px", marginTop: "10px" }}>
                    {error}
                  </div>
                )}
              </form>
            )}
          </>
        )}

        <div style={{ marginTop: "24px" }}>
          <Link to="/" style={{ color: theme.colors.textMuted, fontSize: "12px" }}>
            Smart Campus
          </Link>
        </div>
      </div>
    </div>
  );
}