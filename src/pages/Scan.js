// Scan.js — staff-facing check-in page.
//
// Camera-based QR scanning has been removed entirely (by request). Staff
// check in an attendee by typing their Booking ID, and can look up a
// booking's QR code (to print/display/re-share it) the same way.
import { useState, useCallback } from "react";
import { theme } from "./theme";
import { supabase, fetchBookingWithRoster, addAttendee } from "./supabase";

export default function ScanPage() {
  const [manualId, setManualId] = useState("");
  const [log, setLog] = useState([]);

  // "View QR" lookup — enter a booking ID and pull up its QR code.
  const [qrBooking, setQrBooking] = useState(null);
  const [qrLoading, setQrLoading] = useState(false);
  const [qrError, setQrError] = useState(null);

  // "View Attendees" lookup — enter a booking ID and see who has actually
  // checked in (names + timestamps), vs. how many were planned.
  const [roster, setRoster] = useState(null); // { booking, roster, totalPlanned, totalAttended }
  const [rosterLoading, setRosterLoading] = useState(false);
  const [rosterError, setRosterError] = useState(null);

  const fetchRoster = useCallback(async (rawValue) => {
    const id = String(rawValue).trim();
    if (!id) return;
    setRosterError(null);
    setRosterLoading(true);
    try {
      const result = await fetchBookingWithRoster(id);
      if (result.error) {
        setRosterError(result.error.message || "Lookup failed");
        return;
      }
      setRoster(result);
    } catch (err) {
      setRosterError(err.message || "unknown error");
    } finally {
      setRosterLoading(false);
    }
  }, []);

  const addLog = (entry) => setLog((l) => [entry, ...l].slice(0, 8));

  const checkInBookingId = useCallback(async (rawValue) => {
    const id = String(rawValue).trim().toUpperCase(); // booking IDs are like PU3456
    if (!id) return;

    try {
      const { data: existing, error: fetchErr } = await supabase
        .from("bookings")
        .select("*")
        .eq("id", id)
        .maybeSingle();

      if (fetchErr) {
        console.error("Scan lookup error:", fetchErr);
        addLog({ ok: false, msg: `Booking #${id} lookup failed: ${fetchErr.message}` });
        return;
      }
      if (!existing) {
        addLog({ ok: false, msg: `Booking #${id} not found` });
        return;
      }
      if (existing.checked_in) {
        addLog({ ok: true, msg: `${existing.room} — already checked in` });
        return;
      }

      const { data, error } = await supabase
        .from("bookings")
        .update({ checked_in: true, checked_in_at: new Date().toISOString() })
        .eq("id", id)
        .select()
        .maybeSingle();

      if (error) {
        console.error("Scan update error:", error);
        // Most common cause when the row was just found by select() above but
        // the update returns nothing: a Supabase Row Level Security policy on
        // the bookings table is blocking UPDATE for the current logged-in user.
        addLog({ ok: false, msg: `Booking #${id} check-in failed: ${error.message}` });
        return;
      }
      if (!data) {
        addLog({
          ok: false,
          msg: `Booking #${id} check-in failed: update was blocked (likely a Row Level Security policy on "bookings" doesn't allow UPDATE for this user).`,
        });
        return;
      }

      addLog({ ok: true, msg: `${data.room} — ${data.date} ${data.time} ✓ checked in` });
    } catch (err) {
      console.error("Scan check-in error:", err);
      addLog({ ok: false, msg: `Booking #${id} check-in failed: ${err.message || "unknown error"}` });
    }
  }, []);

  const fetchBookingForQr = useCallback(async (rawValue) => {
    const id = String(rawValue).trim().toUpperCase();
    if (!id) return;
    setQrError(null);
    setQrLoading(true);
    try {
      const { data, error } = await supabase
        .from("bookings")
        .select("*")
        .eq("id", id)
        .maybeSingle();

      if (error) {
        setQrError(`Lookup failed: ${error.message}`);
        return;
      }
      if (!data) {
        setQrError(`Booking #${id} not found.`);
        return;
      }
      setQrBooking(data);
    } catch (err) {
      setQrError(`Lookup failed: ${err.message || "unknown error"}`);
    } finally {
      setQrLoading(false);
    }
  }, []);

  const handleManualSubmit = (e) => {
    e.preventDefault();
    if (manualId.trim()) {
      checkInBookingId(manualId.trim());
      setManualId("");
    }
  };

  return (
    <div style={{ fontFamily: theme.font.body, color: theme.colors.textDark }}>
      <h1 style={{ fontFamily: theme.font.display, fontSize: "32px", marginBottom: "6px" }}>
        Booking Check-in
      </h1>
      <p style={{ color: theme.colors.textMuted, marginBottom: "24px" }}>
        Enter a Booking ID to check the attendee in, or look up a booking's QR code.
      </p>

      <div style={{ maxWidth: "420px" }}>
        <div style={{
          background: theme.colors.white, border: `1px solid ${theme.colors.border}`,
          borderRadius: theme.radius, padding: "20px", boxShadow: theme.shadow,
        }}>
          <form onSubmit={handleManualSubmit} style={{ marginBottom: "8px" }}>
            <label style={{ fontSize: "12px", color: theme.colors.textMuted, marginBottom: "6px", display: "block" }}>
              Booking ID
            </label>
            <div style={{ display: "flex", gap: "8px" }}>
              <input
                type="text"
                value={manualId}
                onChange={(e) => setManualId(e.target.value)}
                placeholder="e.g. PU3456"
                style={{
                  flex: 1, padding: "10px 12px", borderRadius: "8px",
                  border: `1px solid ${theme.colors.border}`, fontSize: "13px", boxSizing: "border-box",
                }}
              />
              <button
                type="submit"
                title="Check this booking in"
                style={{
                  background: theme.colors.navy, color: theme.colors.white, border: "none",
                  borderRadius: "8px", padding: "10px 14px", fontSize: "13px", fontWeight: 600, cursor: "pointer",
                }}
              >
                Check In
              </button>
            </div>
          </form>

          <button
            type="button"
            onClick={() => fetchBookingForQr(manualId)}
            disabled={!manualId.trim() || qrLoading}
            style={{
              width: "100%", background: "none", color: theme.colors.goldDark,
              border: `1px solid ${theme.colors.gold}`, borderRadius: "8px", padding: "10px",
              fontSize: "13px", fontWeight: 600, cursor: !manualId.trim() ? "not-allowed" : "pointer",
              marginBottom: "8px",
            }}
          >
            {qrLoading ? "Looking up..." : "View QR for this Booking ID"}
          </button>
          {qrError && (
            <div style={{
              fontSize: "12px", color: theme.colors.danger, background: theme.colors.dangerBg,
              borderRadius: "6px", padding: "8px 10px", marginBottom: "12px",
            }}>
              {qrError}
            </div>
          )}

          <button
            type="button"
            onClick={() => fetchRoster(manualId)}
            disabled={!manualId.trim() || rosterLoading}
            style={{
              width: "100%", background: "none", color: theme.colors.navy,
              border: `1px solid ${theme.colors.border}`, borderRadius: "8px", padding: "10px",
              fontSize: "13px", fontWeight: 600, cursor: !manualId.trim() ? "not-allowed" : "pointer",
              marginBottom: "8px",
            }}
          >
            {rosterLoading ? "Loading..." : "View Attendees for this Booking ID"}
          </button>
          {rosterError && (
            <div style={{
              fontSize: "12px", color: theme.colors.danger, background: theme.colors.dangerBg,
              borderRadius: "6px", padding: "8px 10px", marginBottom: "12px",
            }}>
              {rosterError}
            </div>
          )}

          <div style={{ fontSize: "12px", color: theme.colors.textMuted, margin: "12px 0 8px", fontWeight: 600 }}>
            Recent activity
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: "8px", maxHeight: "260px", overflowY: "auto" }}>
            {log.length === 0 && (
              <div style={{ fontSize: "12px", color: theme.colors.textMuted }}>No activity yet.</div>
            )}
            {log.map((entry, i) => (
              <div
                key={i}
                style={{
                  fontSize: "13px", padding: "8px 10px", borderRadius: "6px",
                  background: entry.ok ? theme.colors.successBg : theme.colors.dangerBg,
                  color: entry.ok ? theme.colors.success : theme.colors.danger,
                }}
              >
                {entry.msg}
              </div>
            ))}
          </div>
        </div>
      </div>

      {qrBooking && (
        <ScanQrModal booking={qrBooking} onClose={() => setQrBooking(null)} />
      )}

      {roster && (
        <RosterModal result={roster} onClose={() => setRoster(null)} />
      )}
    </div>
  );
}

// Shows, for one Booking ID: how many attendees were planned, how many have
// actually checked in, and the name + time of each. Staff can also type a
// name here to add an attendee directly, without needing them to self-scan.
export function RosterModal({ result, onClose }) {
  const [current, setCurrent] = useState(result);
  const [newName, setNewName] = useState("");
  const [adding, setAdding] = useState(false);
  const [addError, setAddError] = useState(null);
  const { booking, roster, totalPlanned, totalAttended } = current;

  const handleAdd = async () => {
    if (!newName.trim()) return;
    setAdding(true);
    setAddError(null);
    const { error } = await addAttendee(booking.id, newName);
    if (error) {
      setAddError(error.message || "Could not add attendee");
      setAdding(false);
      return;
    }
    const refreshed = await fetchBookingWithRoster(booking.id);
    setAdding(false);
    if (!refreshed.error) {
      setCurrent(refreshed);
      setNewName("");
    }
  };

  return (
    <div
      onClick={onClose}
      style={{
        position: "fixed", inset: 0, background: "rgba(15,27,61,0.55)",
        display: "flex", alignItems: "center", justifyContent: "center", zIndex: 100,
        padding: "20px",
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          background: theme.colors.white, borderRadius: theme.radius, padding: "28px",
          width: "380px", maxWidth: "100%", boxShadow: theme.shadow,
        }}
      >
        <div style={{ fontFamily: theme.font.display, fontSize: "18px", fontWeight: 700, marginBottom: "4px" }}>
          {booking.room}
          <span style={{
            fontSize: "11px", fontWeight: 400, color: theme.colors.textMuted,
            fontFamily: "monospace", marginLeft: "8px",
          }}>
            #{booking.id}
          </span>
        </div>
        <div style={{ color: theme.colors.textMuted, fontSize: "13px", marginBottom: "16px" }}>
          {booking.date} • {booking.time}{booking.purpose ? ` • ${booking.purpose}` : ""}
        </div>

        <div style={{ display: "flex", gap: "10px", marginBottom: "18px" }}>
          <div style={{
            flex: 1, background: theme.colors.cream, borderRadius: "8px",
            padding: "10px", textAlign: "center",
          }}>
            <div style={{ fontSize: "20px", fontWeight: 700, color: theme.colors.navy }}>{totalPlanned}</div>
            <div style={{ fontSize: "11px", color: theme.colors.textMuted }}>Planned</div>
          </div>
          <div style={{
            flex: 1, background: theme.colors.successBg, borderRadius: "8px",
            padding: "10px", textAlign: "center",
          }}>
            <div style={{ fontSize: "20px", fontWeight: 700, color: theme.colors.success }}>{totalAttended}</div>
            <div style={{ fontSize: "11px", color: theme.colors.textMuted }}>Attended</div>
          </div>
        </div>

        <div style={{ fontSize: "12px", color: theme.colors.textMuted, fontWeight: 600, marginBottom: "8px" }}>
          Add attendee
        </div>
        <div style={{ display: "flex", gap: "8px", marginBottom: "14px" }}>
          <input
            type="text"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); handleAdd(); } }}
            placeholder="Student name"
            style={{
              flex: 1, padding: "8px 10px", borderRadius: "8px",
              border: `1px solid ${theme.colors.border}`, fontSize: "13px", boxSizing: "border-box",
            }}
          />
          <button
            type="button"
            onClick={handleAdd}
            disabled={!newName.trim() || adding}
            style={{
              background: theme.colors.gold, color: theme.colors.navy, border: "none",
              borderRadius: "8px", padding: "8px 14px", fontSize: "13px", fontWeight: 700,
              cursor: !newName.trim() || adding ? "default" : "pointer",
              opacity: !newName.trim() ? 0.6 : 1,
            }}
          >
            {adding ? "..." : "Add"}
          </button>
        </div>
        {addError && (
          <div style={{
            fontSize: "12px", color: theme.colors.danger, background: theme.colors.dangerBg,
            borderRadius: "6px", padding: "8px 10px", marginBottom: "12px",
          }}>
            {addError}
          </div>
        )}

        <div style={{ fontSize: "12px", color: theme.colors.textMuted, fontWeight: 600, marginBottom: "8px" }}>
          Attendee list
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: "6px", maxHeight: "260px", overflowY: "auto" }}>
          {roster.length === 0 && (
            <div style={{ fontSize: "13px", color: theme.colors.textMuted }}>
              No one has checked in yet.
            </div>
          )}
          {roster.map((a) => (
            <div
              key={a.id}
              style={{
                display: "flex", justifyContent: "space-between", alignItems: "center",
                fontSize: "13px", padding: "8px 10px", borderRadius: "6px",
                background: theme.colors.cream,
              }}
            >
              <span style={{ fontWeight: 600 }}>{a.name}</span>
              <span style={{ fontSize: "11px", color: theme.colors.textMuted }}>
                {new Date(a.checked_in_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
              </span>
            </div>
          ))}
        </div>

        <button
          onClick={onClose}
          style={{
            marginTop: "18px", width: "100%",
            background: theme.colors.navy, color: theme.colors.white, border: "none",
            borderRadius: "6px", padding: "10px", fontSize: "13px", fontWeight: 600, cursor: "pointer",
          }}
        >
          Close
        </button>
      </div>
    </div>
  );
}

// Shows a booking's check-in QR code — reachable by typing a Booking ID and
// clicking "View QR for this Booking ID".
//
// FIX: the QR now encodes the plain Booking ID (e.g. "PU3456") as raw text,
// not a "/checkin/:id" URL. Since in-app camera scanning was removed, a URL
// payload was pointing staff's phone camera/scanner app at a page that
// doesn't exist (nothing listens on that route), so "scanning" it did
// nothing useful. Encoding the raw ID means ANY phone camera or QR scanner
// app will just show/copy the Booking ID text, which staff can then paste
// or type straight into the "Booking ID" field to check the attendee in.
function ScanQrModal({ booking, onClose }) {
  const qrPayload = booking.id;
  const qrImgSrc = `https://api.qrserver.com/v1/create-qr-code/?size=240x240&data=${encodeURIComponent(qrPayload)}`;

  return (
    <div
      onClick={onClose}
      style={{
        position: "fixed", inset: 0, background: "rgba(15,27,61,0.55)",
        display: "flex", alignItems: "center", justifyContent: "center", zIndex: 100,
        padding: "20px",
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          background: theme.colors.white, borderRadius: theme.radius, padding: "28px",
          width: "320px", maxWidth: "100%", textAlign: "center", boxShadow: theme.shadow,
        }}
      >
        <div style={{ fontFamily: theme.font.display, fontSize: "18px", fontWeight: 700, marginBottom: "4px" }}>
          {booking.room}
        </div>
        <div style={{ color: theme.colors.textMuted, fontSize: "13px", marginBottom: "16px" }}>
          {booking.date} • {booking.time}
        </div>

        <div style={{
          display: "inline-block", background: theme.colors.cream, color: theme.colors.textDark,
          fontSize: "12px", fontFamily: "monospace", borderRadius: "6px", padding: "4px 10px",
          marginBottom: "16px",
        }}>
          Booking ID: <strong>{booking.id}</strong>
        </div>

        <img
          src={qrImgSrc}
          alt="Check-in QR code"
          style={{ width: "200px", height: "200px", margin: "0 auto 16px", display: "block" }}
        />

        {booking.checked_in ? (
          <div style={{
            background: theme.colors.successBg, color: theme.colors.success,
            borderRadius: "8px", padding: "10px", fontSize: "13px", fontWeight: 600, marginBottom: "14px",
          }}>
            ✓ Already checked in{booking.checked_in_at ? ` (${new Date(booking.checked_in_at).toLocaleString()})` : ""}
          </div>
        ) : (
          <div style={{
            background: theme.colors.cream, color: theme.colors.textMuted,
            borderRadius: "8px", padding: "10px", fontSize: "13px", marginBottom: "14px",
          }}>
            Not checked in yet
          </div>
        )}

        <button
          onClick={onClose}
          style={{
            background: theme.colors.navy, color: theme.colors.white, border: "none",
            borderRadius: "6px", padding: "8px 20px", fontSize: "13px", fontWeight: 600, cursor: "pointer",
          }}
        >
          Close
        </button>
      </div>
    </div>
  );
}