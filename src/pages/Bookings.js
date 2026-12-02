// Bookings.js
import { useState, useMemo, useEffect, useRef } from "react";
import { theme } from "./theme";
import { supabase, fetchBookingWithRoster, backfillAllRosters } from "./supabase";
import { generateSeedRooms } from "./roomsData";
import { RosterModal } from "./Scan";

// Supabase table name — "bookings" table
const BOOKINGS_COLLECTION = "bookings";

// ---------- SUPER ADMIN CHECK ----------
// Super admins see ALL bookings (upcoming + past).
// Everyone else only sees upcoming bookings (today and later).
//
// A user counts as super admin if ANY of these is true:
//   1) app_metadata.role / user_metadata.role is super_admin / superadmin / admin
//   2) their email is in SUPER_ADMIN_EMAILS below
//   3) their row in the "profiles" table has role = super_admin / superadmin / admin
const SUPER_ADMIN_EMAILS = [
  // "youradmin@email.com",   // <-- put your super admin's login email here
];

const ADMIN_ROLES = ["super_admin", "superadmin", "super-admin", "admin"];

const isAdminRole = (role) =>
  typeof role === "string" && ADMIN_ROLES.includes(role.toLowerCase());

async function checkIsSuperAdmin(user) {
  if (!user) return false;

  // 1) Role stored in Supabase auth metadata
  if (isAdminRole(user.app_metadata?.role) || isAdminRole(user.user_metadata?.role)) {
    return true;
  }

  // 2) Email allow-list
  const email = (user.email || "").toLowerCase();
  if (SUPER_ADMIN_EMAILS.map((e) => e.toLowerCase()).includes(email)) {
    return true;
  }

  // 3) "profiles" table with a "role" column (skipped quietly if it doesn't exist)
  try {
    const { data: profile, error } = await supabase
      .from("profiles")
      .select("role")
      .eq("id", user.id)
      .maybeSingle();
    if (!error && profile && isAdminRole(profile.role)) return true;
  } catch (e) {
    // ignore — table may not exist
  }

  return false;
}

function seededRandom(seed) {
  let s = seed;
  return function () {
    s = (s * 9301 + 49297) % 233280;
    return s / 233280;
  };
}

// ---------- BOOKING IDs ----------
// Simple, staff-friendly IDs instead of raw UUIDs: "PU" + 4 digits, e.g. PU3456.
// existingIds is a Set of ids already in use (in the current batch, or in the
// live bookings list) so we never hand out a duplicate.
function generateBookingId(existingIds = new Set()) {
  let id;
  let guard = 0;
  do {
    const digits = String(Math.floor(1000 + Math.random() * 9000)); // 4 digits: 1000-9999
    id = "PU" + digits;
    guard++;
  } while (existingIds.has(id) && guard < 200);
  return id;
}

// ---------- CAPACITIES ----------
// Single source of truth: same generator roomsData.js uses to seed the
// Supabase "rooms" table, so this list can never drift out of sync with
// what's actually in the database.
function buildRoomCapacity() {
  const map = {};
  generateSeedRooms().forEach((r) => {
    map[r.name] = r.capacity;
  });
  return map;
}

const ROOM_CAPACITY = buildRoomCapacity();
const ROOMS = Object.keys(ROOM_CAPACITY);

const TIME_SLOTS = [
  "9:00 AM", "10:00 AM", "11:00 AM", "1:00 PM", "2:00 PM", "4:00 PM",
];

function generateBookings(count = 50) {
  const rand = seededRandom(99);
  const purposes = [
    "Data Structures Lecture", "Guest Speaker Session", "Lab Practical",
    "Department Meeting", "Workshop", "Seminar", "Exam", "Club Activity",
    "Orientation", "Project Review",
  ];
  const dates = ["2026-07-20", "2026-07-21", "2026-07-22", "2026-07-23", "2026-07-24", "2026-07-25", "2026-07-27"];

  const bookings = [];
  const used = new Set();
  const idSet = new Set();
  let attempts = 0;

  while (bookings.length < count && attempts < count * 5) {
    attempts++;
    const room = ROOMS[Math.floor(rand() * ROOMS.length)];
    const date = dates[Math.floor(rand() * dates.length)];
    const time = TIME_SLOTS[Math.floor(rand() * TIME_SLOTS.length)];
    const key = `${room}-${date}-${time}`;
    if (used.has(key)) continue;
    used.add(key);

    const capacity = ROOM_CAPACITY[room];
    const attendees = Math.max(5, Math.floor(rand() * capacity) + 1);

    const id = generateBookingId(idSet);
    idSet.add(id);

    bookings.push({
      id,
      faculty: "Faculty " + (1 + Math.floor(rand() * 12)),
      room,
      date,
      time,
      purpose: purposes[Math.floor(rand() * purposes.length)],
      attendees,
    });
  }
  return bookings;
}

function suggestRoom(attendees, date, time, bookings) {
  if (!attendees || !date || !time) return null;

  const takenRooms = new Set(
    bookings
      .filter((b) => b.date === date && b.time === time)
      .map((b) => b.room)
  );

  const candidates = ROOMS
    .filter((room) => !takenRooms.has(room) && ROOM_CAPACITY[room] >= Number(attendees))
    .sort((a, b) => ROOM_CAPACITY[a] - ROOM_CAPACITY[b]);

  return candidates.length ? candidates[0] : null;
}

// ---------- Auto check-in backfill ----------
// Any booking whose date is today or earlier, but that was never actually
// marked checked_in (e.g. seeded/demo data, or a booking nobody scanned in
// for), gets marked checked_in = true here. This runs once every time the
// bookings list loads, so "past" bookings always show the green ✓ Checked in
// state instead of staying stuck on "Not checked in" forever.
async function backfillPastCheckIns(list) {
  const today = new Date().toISOString().slice(0, 10);
  const idsToUpdate = list.filter((b) => b.date <= today && !b.checked_in).map((b) => b.id);

  if (idsToUpdate.length === 0) return list;

  const { data: updated, error } = await supabase
    .from(BOOKINGS_COLLECTION)
    .update({ checked_in: true, checked_in_at: new Date().toISOString() })
    .in("id", idsToUpdate)
    .select();

  if (error) {
    // Most likely cause: a Row Level Security policy on "bookings" blocking
    // UPDATE for this user. The list still renders — just not backfilled.
    console.warn("Could not backfill past check-ins:", error.message);
    return list;
  }

  const updatedMap = new Map((updated || []).map((u) => [u.id, u]));
  return list.map((b) => updatedMap.get(b.id) || b);
}

// ---------- Main page ----------

export default function BookingsPage() {
  const [bookings, setBookings] = useState([]);
  const [loading, setLoading] = useState(true);

  // Is the logged-in user a super admin? Defaults to false (normal user) until
  // we know, so regular users never briefly see past bookings.
  const [isSuperAdmin, setIsSuperAdmin] = useState(false);
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const { data } = await supabase.auth.getUser();
        const admin = await checkIsSuperAdmin(data?.user);
        if (!cancelled) setIsSuperAdmin(admin);
      } catch (e) {
        if (!cancelled) setIsSuperAdmin(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Track viewport width so the two-column layout (form | bookings list) can
  // collapse into a single stacked column on phones — otherwise the list
  // gets squeezed next to the form instead of moving below it.
  const [isMobile, setIsMobile] = useState(
    typeof window !== "undefined" ? window.innerWidth < 768 : false
  );
  useEffect(() => {
    const handleResize = () => setIsMobile(window.innerWidth < 768);
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  useEffect(() => {
    const loadBookings = async () => {
      try {
        const { data, error } = await supabase
          .from(BOOKINGS_COLLECTION)
          .select("*")
          .order("date", { ascending: true });

        if (error) throw error;

        let finalData;

        if (!data || data.length === 0) {
          // Keep the generated "PU####" ids on insert this time (previously
          // stripped so Supabase would auto-assign a UUID).
          const seedData = generateBookings(50);
          const { data: inserted, error: insertError } = await supabase
            .from(BOOKINGS_COLLECTION)
            .upsert(seedData, { onConflict: "room,date,time", ignoreDuplicates: true })
            .select();

          if (insertError) throw insertError;

          if (inserted && inserted.length > 0) {
            finalData = inserted;
          } else {
            // ignoreDuplicates means rows that already existed aren't returned —
            // re-fetch so the UI still shows the full seeded list.
            const { data: refetched, error: refetchError } = await supabase
              .from(BOOKINGS_COLLECTION)
              .select("*")
              .order("date", { ascending: true });
            if (refetchError) throw refetchError;
            finalData = refetched || [];
          }
        } else {
          finalData = data;
        }

        // Mark every past-or-today booking as checked in, if it isn't already.
        finalData = await backfillPastCheckIns(finalData);
        setBookings(finalData);

        // Auto-generate attendee rosters for every past-or-today booking too,
        // so attendees appear the moment a booking's date arrives — no need
        // to open that booking's "Attendees" panel first.
        backfillAllRosters(finalData);
      } catch (err) {
        console.error("Supabase load error:", err);
        setBookings(generateBookings(50));
      } finally {
        setLoading(false);
      }
    };

    loadBookings();
  }, []);

  const [form, setForm] = useState({
    faculty: "",
    room: "",
    date: "",
    time: TIME_SLOTS[0],
    purpose: "",
    attendees: "",
  });
  const [roomTouched, setRoomTouched] = useState(false);
  const [toast, setToast] = useState(null);

  const suggestedRoom = useMemo(
    () => suggestRoom(form.attendees, form.date, form.time, bookings),
    [form.attendees, form.date, form.time, bookings]
  );

  useEffect(() => {
    if (!roomTouched && suggestedRoom) {
      setForm((f) => ({ ...f, room: suggestedRoom }));
    }
  }, [suggestedRoom, roomTouched]);

  const conflict = useMemo(() => {
    if (!form.date || !form.room) return null;
    return bookings.find(
      (b) => b.room === form.room && b.date === form.date && b.time === form.time
    );
  }, [form.room, form.date, form.time, bookings]);

  const overCapacity = useMemo(() => {
    if (!form.room || !form.attendees) return false;
    const capacity = ROOM_CAPACITY[form.room];
    return capacity && Number(form.attendees) > capacity;
  }, [form.room, form.attendees]);

  const handleChange = (field) => (e) => {
    if (field === "room") setRoomTouched(true);
    setForm((f) => ({ ...f, [field]: e.target.value }));
  };

  // Shared booking creation logic — used by both the form and RoomGenie chat.
  const createBooking = async (bookingData) => {
    try {
      const { data: { user } } = await supabase.auth.getUser();

      // Generate a fresh PU#### id that doesn't collide with any booking
      // currently loaded in the UI.
      const existingIds = new Set(bookings.map((b) => b.id));
      const newId = generateBookingId(existingIds);

      const { data, error } = await supabase
        .from(BOOKINGS_COLLECTION)
        .insert([{ id: newId, ...bookingData, user_id: user?.id }])
        .select();

      if (error) throw error;
      setBookings((b) => [data[0], ...b]);
      setToast({ type: "success", msg: `Booking confirmed & saved to cloud — ${bookingData.room}.` });
      setTimeout(() => setToast(null), 3000);

      // Fire-and-forget booking-confirmation email — never blocks the UI
      // and never surfaces its own errors to the user.
      if (user?.email) {
        supabase.functions
          .invoke("notify-booking", {
            body: {
              email: user.email,
              name: user.user_metadata?.full_name,
              room: bookingData.room,
              date: bookingData.date,
              time: bookingData.time,
              purpose: bookingData.purpose,
            },
          })
          .catch((err) => console.warn("Booking-notification email failed:", err));
      }

      return { success: true, booking: data[0] };
    } catch (err) {
      console.error("Supabase save error:", err);
      setToast({ type: "error", msg: "Could not save to cloud. Check your Supabase config." });
      setTimeout(() => setToast(null), 3000);
      return { success: false, error: err };
    }
  };

  // Shared cancellation logic — used by both the list's Cancel button and chat.
  const removeBooking = async (id) => {
    try {
      const { error } = await supabase
        .from(BOOKINGS_COLLECTION)
        .delete()
        .eq("id", id);

      if (error) throw error;
      setBookings((b) => b.filter((x) => x.id !== id));
      setToast({ type: "success", msg: "Booking cancelled from cloud." });
      setTimeout(() => setToast(null), 3000);
      return { success: true };
    } catch (err) {
      console.error("Supabase delete error:", err);
      setToast({ type: "error", msg: "Could not delete from cloud." });
      setTimeout(() => setToast(null), 3000);
      return { success: false, error: err };
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (conflict) return;
    if (!form.faculty || !form.date || !form.room || !form.purpose || !form.attendees) {
      setToast({ type: "error", msg: "Please fill in all fields." });
      setTimeout(() => setToast(null), 3000);
      return;
    }
    if (overCapacity) {
      setToast({ type: "error", msg: `${form.room} only seats ${ROOM_CAPACITY[form.room]} — reduce attendees or pick a bigger room.` });
      setTimeout(() => setToast(null), 3000);
      return;
    }
    const result = await createBooking({ ...form, attendees: Number(form.attendees) });
    if (result.success) {
      setForm({ faculty: "", room: "", date: "", time: TIME_SLOTS[0], purpose: "", attendees: "" });
      setRoomTouched(false);
    }
  };

  const cancelBooking = async (id) => {
    await removeBooking(id);
  };

  // Update an existing booking's date/time — used when an event is postponed.
  const updateBooking = async (id, updates) => {
    try {
      const { data, error } = await supabase
        .from(BOOKINGS_COLLECTION)
        .update(updates)
        .eq("id", id)
        .select();

      if (error) throw error;
      setBookings((b) => b.map((x) => (x.id === id ? data[0] : x)));
      setToast({ type: "success", msg: "Booking updated." });
      setTimeout(() => setToast(null), 3000);
      return { success: true, booking: data[0] };
    } catch (err) {
      console.error("Supabase update error:", err);
      setToast({ type: "error", msg: "Could not update booking. Try again." });
      setTimeout(() => setToast(null), 3000);
      return { success: false, error: err };
    }
  };

  // ---------- Search by date / time ----------
  const [filterDate, setFilterDate] = useState("");
  const [filterTime, setFilterTime] = useState("");

  // ---------- Pagination (Next / Prev) ----------
  const [page, setPage] = useState(0);
  const PAGE_SIZE = 4; // show only 4 bookings at a time

  // Ref to the top of the bookings list, used to scroll back up on page change.
  const listTopRef = useRef(null);
  const isFirstPageRender = useRef(true);

  const todayStr = new Date().toISOString().slice(0, 10);

  // Super admin: upcoming first (soonest first), then past bookings at the end
  // (most-recent-past first) — i.e. EVERYTHING is visible.
  // Normal users: ONLY upcoming (today + future) bookings, soonest first.
  const sortedBookings = useMemo(() => {
    const byDateTime = (a, b) => a.date.localeCompare(b.date) || (a.time || "").localeCompare(b.time || "");

    const upcoming = bookings.filter((b) => b.date >= todayStr).sort(byDateTime);
    if (!isSuperAdmin) return upcoming;

    const past = bookings.filter((b) => b.date < todayStr).sort((a, b) => byDateTime(b, a));
    return [...upcoming, ...past];
  }, [bookings, isSuperAdmin, todayStr]);

  const filteredBookings = useMemo(() => {
    return sortedBookings.filter((b) => {
      const matchesDate = !filterDate || b.date === filterDate;
      const matchesTime = !filterTime || b.time === filterTime;
      return matchesDate && matchesTime;
    });
  }, [sortedBookings, filterDate, filterTime]);

  // Jump back to page 1 whenever the filters change.
  useEffect(() => {
    setPage(0);
  }, [filterDate, filterTime]);

  // If the role finishes loading and the list size changes, never stay on a
  // page that no longer exists.
  useEffect(() => {
    setPage((p) => Math.min(p, Math.max(0, Math.ceil(filteredBookings.length / PAGE_SIZE) - 1)));
  }, [filteredBookings.length]);

  // Scroll to the top of the list when the page changes (skip the first render
  // so the page doesn't jump on load).
  useEffect(() => {
    if (isFirstPageRender.current) {
      isFirstPageRender.current = false;
      return;
    }
    listTopRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [page]);

  const pageCount = Math.max(1, Math.ceil(filteredBookings.length / PAGE_SIZE));
  const visibleBookings = filteredBookings.slice(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE);

  return (
    <div style={{ fontFamily: theme.font.body, color: theme.colors.textDark }}>
      <h1 style={{ fontFamily: theme.font.display, fontSize: "32px", marginBottom: "6px" }}>
        Bookings
      </h1>
      <p style={{ color: theme.colors.textMuted, marginBottom: "28px" }}>
        Reserve a room and manage upcoming bookings across campus.
      </p>

      <div style={{
        display: "grid",
        gridTemplateColumns: isMobile ? "1fr" : "380px 1fr",
        gap: "28px",
        alignItems: "start",
      }}>
        <form
          onSubmit={handleSubmit}
          style={{
            background: theme.colors.white,
            border: `1px solid ${theme.colors.border}`,
            borderRadius: theme.radius,
            padding: "24px",
            boxShadow: theme.shadow,
          }}
        >
          <h2 style={{ fontFamily: theme.font.display, fontSize: "20px", marginBottom: "16px" }}>
            New Booking
          </h2>

          <Field label="Faculty Name">
            <input
              type="text"
              placeholder="e.g. Prof. R. Patel"
              value={form.faculty}
              onChange={handleChange("faculty")}
              style={inputStyle}
              required
            />
          </Field>

          <Field label="Event Name">
            <input
              type="text"
              placeholder="e.g. AI Workshop"
              value={form.purpose}
              onChange={handleChange("purpose")}
              style={inputStyle}
              required
            />
          </Field>

          <Field label="Date">
            <input type="date" value={form.date} onChange={handleChange("date")} style={inputStyle} required />
          </Field>

          <Field label="Time slot">
            <select value={form.time} onChange={handleChange("time")} style={inputStyle}>
              {TIME_SLOTS.map((t) => (
                <option key={t} value={t}>{t}</option>
              ))}
            </select>
          </Field>

          <Field label="Student Strength">
            <input
              type="number"
              min="1"
              placeholder="e.g. 65"
              value={form.attendees}
              onChange={handleChange("attendees")}
              style={inputStyle}
              required
            />
            {overCapacity && (
              <div style={{ fontSize: "12px", marginTop: "6px", color: theme.colors.danger }}>
                {form.room} seats {ROOM_CAPACITY[form.room]} — that's more than the room can hold.
              </div>
            )}
          </Field>

          <Field label="Room (AI suggested — you can change it)">
            <select value={form.room} onChange={handleChange("room")} style={inputStyle}>
              <option value="" disabled>Select room</option>
              {ROOMS.map((r) => (
                <option key={r} value={r}>
                  {r} (cap {ROOM_CAPACITY[r]})
                </option>
              ))}
            </select>
            {form.attendees && form.date && (
              <div style={{ fontSize: "12px", marginTop: "6px", color: theme.colors.textMuted }}>
                {suggestedRoom
                  ? <>AI suggestion: <strong style={{ color: theme.colors.navy }}>{suggestedRoom}</strong> (smallest free room that fits {form.attendees} students)</>
                  : "No room currently free at this slot fits that many students."}
              </div>
            )}
          </Field>

          {conflict && (
            <div style={{
              background: theme.colors.dangerBg,
              color: theme.colors.danger,
              borderRadius: "8px",
              padding: "10px 14px",
              fontSize: "13px",
              marginBottom: "14px",
            }}>
              {form.room} is already booked at {form.time} on {form.date} for
              "{conflict.purpose}". Choose a different time or room.
            </div>
          )}

          <button
            type="submit"
            disabled={!!conflict || overCapacity}
            style={{
              width: "100%",
              padding: "12px",
              borderRadius: "8px",
              border: "none",
              background: (conflict || overCapacity) ? theme.colors.border : theme.colors.gold,
              color: (conflict || overCapacity) ? theme.colors.textMuted : theme.colors.navy,
              fontWeight: 700,
              cursor: (conflict || overCapacity) ? "not-allowed" : "pointer",
              fontSize: "14px",
            }}
          >
            Confirm Booking
          </button>
        </form>

        <div ref={listTopRef}>
          <h2 style={{ fontFamily: theme.font.display, fontSize: "20px", marginBottom: "4px" }}>
            {isSuperAdmin ? "All Bookings" : "Upcoming Bookings"}
          </h2>
          <p style={{ fontSize: "13px", color: theme.colors.textMuted, marginBottom: "14px" }}>
            {filteredBookings.length} of {sortedBookings.length} total
            {(filterDate || filterTime) ? " (filtered)" : ""}
          </p>

          {/* Search bookings by date & time */}
          <div style={{
            display: "flex", gap: "10px", flexWrap: "wrap", alignItems: "flex-end",
            marginBottom: "18px", background: theme.colors.white, border: `1px solid ${theme.colors.border}`,
            borderRadius: theme.radius, padding: "14px 16px",
          }}>
            <div>
              <label style={{ display: "block", fontSize: "12px", fontWeight: 600, marginBottom: "6px" }}>
                Find by date
              </label>
              <input
                type="date"
                value={filterDate}
                min={isSuperAdmin ? undefined : todayStr}
                onChange={(e) => setFilterDate(e.target.value)}
                style={inputStyle}
              />
            </div>
            <div>
              <label style={{ display: "block", fontSize: "12px", fontWeight: 600, marginBottom: "6px" }}>
                Find by time
              </label>
              <select value={filterTime} onChange={(e) => setFilterTime(e.target.value)} style={inputStyle}>
                <option value="">Any time</option>
                {TIME_SLOTS.map((t) => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </select>
            </div>
            {(filterDate || filterTime) && (
              <button
                onClick={() => { setFilterDate(""); setFilterTime(""); }}
                style={{
                  background: "none", border: `1px solid ${theme.colors.border}`, borderRadius: "8px",
                  padding: "10px 14px", fontSize: "13px", cursor: "pointer", color: theme.colors.textMuted,
                }}
              >
                Clear
              </button>
            )}
          </div>

          {loading ? (
            <div style={{ textAlign: "center", padding: "40px", color: theme.colors.textMuted }}>
              Loading bookings from cloud...
            </div>
          ) : filteredBookings.length === 0 ? (
            <EmptyState
              message={
                sortedBookings.length === 0
                  ? (isSuperAdmin ? undefined : "No upcoming bookings. Create one using the form to get started.")
                  : "No bookings match that date/time. Try clearing the search."
              }
            />
          ) : (
            <>
              <div style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
                {visibleBookings.map((b) => (
                  <BookingCard key={b.id} booking={b} onCancel={cancelBooking} onUpdate={updateBooking} />
                ))}
              </div>

              {pageCount > 1 && (
                <div style={{ display: "flex", justifyContent: "center", alignItems: "center", gap: "12px", marginTop: "20px" }}>
                  <button
                    onClick={() => setPage((p) => Math.max(0, p - 1))}
                    disabled={page === 0}
                    style={pagerBtnStyle(page === 0)}
                  >
                    ← Prev
                  </button>
                  <span style={{ fontSize: "13px", color: theme.colors.textMuted }}>
                    Page {page + 1} of {pageCount}
                  </span>
                  <button
                    onClick={() => setPage((p) => Math.min(pageCount - 1, p + 1))}
                    disabled={page >= pageCount - 1}
                    style={pagerBtnStyle(page >= pageCount - 1)}
                  >
                    Next →
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {toast && (
        <div
          style={{
            position: "fixed",
            bottom: "24px",
            right: "24px",
            background: toast.type === "error" ? theme.colors.danger : theme.colors.navy,
            color: theme.colors.white,
            padding: "12px 20px",
            borderRadius: "8px",
            fontSize: "14px",
            boxShadow: "0 4px 12px rgba(0,0,0,0.2)",
          }}
        >
          {toast.msg}
        </div>
      )}

    </div>
  );
}

function Field({ label, children }) {
  return (
    <div style={{ marginBottom: "14px" }}>
      <label style={{ display: "block", fontSize: "13px", fontWeight: 600, marginBottom: "6px" }}>
        {label}
      </label>
      {children}
    </div>
  );
}

function EmptyState({ message }) {
  return (
    <div
      style={{
        textAlign: "center",
        padding: "60px 20px",
        background: theme.colors.white,
        border: `1px dashed ${theme.colors.border}`,
        borderRadius: theme.radius,
        color: theme.colors.textMuted,
      }}
    >
      {message || "No bookings yet. Create one using the form to get started."}
    </div>
  );
}

// A single booking row. Handles its own "edit date/time" state so a
// postponed event can be rescheduled without leaving the list.
function BookingCard({ booking: b, onCancel, onUpdate }) {
  const [editing, setEditing] = useState(false);
  const [editDate, setEditDate] = useState(b.date);
  const [editTime, setEditTime] = useState(b.time);
  const [saving, setSaving] = useState(false);
  const [showQr, setShowQr] = useState(false);
  const [roster, setRoster] = useState(null);
  const [rosterLoading, setRosterLoading] = useState(false);
  const [rosterError, setRosterError] = useState(null);

  const openRoster = async () => {
    setRosterError(null);
    setRosterLoading(true);
    const result = await fetchBookingWithRoster(b.id);
    setRosterLoading(false);
    if (result.error) {
      setRosterError(result.error.message || "Lookup failed");
      return;
    }
    setRoster(result);
  };

  const startEdit = () => {
    setEditDate(b.date);
    setEditTime(b.time);
    setEditing(true);
  };

  const save = async () => {
    if (!editDate || !editTime) return;
    setSaving(true);
    const result = await onUpdate(b.id, { date: editDate, time: editTime });
    setSaving(false);
    if (result.success) setEditing(false);
  };

  return (
    <div
      style={{
        background: theme.colors.white,
        border: `1px solid ${theme.colors.border}`,
        borderLeft: `4px solid ${theme.colors.gold}`,
        borderRadius: theme.radius,
        padding: "18px 20px",
        display: "flex",
        justifyContent: "space-between",
        alignItems: "flex-start",
        flexWrap: "wrap",
        gap: "12px",
        boxShadow: theme.shadow,
      }}
    >
      <div style={{ flex: "1 1 220px" }}>
        <div style={{ fontWeight: 700, fontSize: "16px", marginBottom: "4px" }}>
          {b.room}
          <span style={{
            fontSize: "11px", fontWeight: 400, color: theme.colors.textMuted,
            fontFamily: "monospace", marginLeft: "8px",
          }}>
            #{b.id}
          </span>
        </div>

        {editing ? (
          <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", margin: "8px 0" }}>
            <input type="date" value={editDate} onChange={(e) => setEditDate(e.target.value)} style={inputStyle} />
            <select value={editTime} onChange={(e) => setEditTime(e.target.value)} style={inputStyle}>
              {TIME_SLOTS.map((t) => (
                <option key={t} value={t}>{t}</option>
              ))}
            </select>
          </div>
        ) : (
          <div style={{ color: theme.colors.textMuted, fontSize: "14px" }}>
            {b.date} • {b.time} • {b.attendees} attendees
            {b.faculty ? ` • ${b.faculty}` : ""}
          </div>
        )}

        <div style={{ fontSize: "14px", marginTop: "6px" }}>{b.purpose}</div>

        <div style={{ fontSize: "12px", marginTop: "8px", fontWeight: 600 }}>
          {b.checked_in ? (
            <span style={{ color: theme.colors.success }}>
              ✓ Checked in{b.checked_in_at ? ` • ${new Date(b.checked_in_at).toLocaleString()}` : ""}
            </span>
          ) : (
            <span style={{ color: theme.colors.textMuted, fontWeight: 400 }}>Not checked in</span>
          )}
        </div>
      </div>

      <div style={{ display: "flex", gap: "8px", flexShrink: 0 }}>
        {editing ? (
          <>
            <button
              onClick={save}
              disabled={saving}
              style={{
                background: theme.colors.gold, border: "none", color: theme.colors.navy,
                borderRadius: "6px", padding: "6px 12px", fontSize: "13px",
                fontWeight: 700, cursor: saving ? "default" : "pointer",
              }}
            >
              {saving ? "Saving..." : "Save"}
            </button>
            <button
              onClick={() => setEditing(false)}
              style={{
                background: "none", border: `1px solid ${theme.colors.border}`, color: theme.colors.textMuted,
                borderRadius: "6px", padding: "6px 12px", fontSize: "13px", cursor: "pointer",
              }}
            >
              Cancel
            </button>
          </>
        ) : (
          <>
            <button
              onClick={() => setShowQr(true)}
              title="Show check-in QR code"
              style={{
                background: "none",
                border: `1px solid ${theme.colors.gold}`,
                color: theme.colors.goldDark,
                borderRadius: "6px",
                padding: "6px 12px",
                fontSize: "13px",
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              QR
            </button>
            <button
              onClick={openRoster}
              disabled={rosterLoading}
              title="See who has actually checked in"
              style={{
                background: "none",
                border: `1px solid ${theme.colors.border}`,
                color: theme.colors.navy,
                borderRadius: "6px",
                padding: "6px 12px",
                fontSize: "13px",
                cursor: rosterLoading ? "default" : "pointer",
              }}
            >
              {rosterLoading ? "..." : "Attendees"}
            </button>
            <button
              onClick={startEdit}
              title="Postpone / reschedule"
              style={{
                background: "none",
                border: `1px solid ${theme.colors.border}`,
                color: theme.colors.navy,
                borderRadius: "6px",
                padding: "6px 12px",
                fontSize: "13px",
                cursor: "pointer",
              }}
            >
              Reschedule
            </button>
            <button
              onClick={() => onCancel(b.id)}
              style={{
                background: "none",
                border: `1px solid ${theme.colors.danger}`,
                color: theme.colors.danger,
                borderRadius: "6px",
                padding: "6px 12px",
                fontSize: "13px",
                cursor: "pointer",
              }}
            >
              Cancel
            </button>
          </>
        )}
      </div>

      {rosterError && (
        <div style={{
          fontSize: "12px", color: theme.colors.danger, background: theme.colors.dangerBg,
          borderRadius: "6px", padding: "8px 10px", flexBasis: "100%",
        }}>
          {rosterError}
        </div>
      )}

      {showQr && <QrModal booking={b} onClose={() => setShowQr(false)} />}
      {roster && <RosterModal result={roster} onClose={() => setRoster(null)} />}
    </div>
  );
}

function QrModal({ booking, onClose }) {
  const checkInUrl = `${window.location.origin}/checkin/${booking.id}`;
  const qrImgSrc = `https://api.qrserver.com/v1/create-qr-code/?size=240x240&data=${encodeURIComponent(checkInUrl)}`;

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

        <div style={{ fontSize: "12px", color: theme.colors.textMuted, marginBottom: "16px", lineHeight: 1.4 }}>
          The attendee scans this QR with their own phone camera — a check-in link opens.
          <br />Staff can also scan in-app from Sidebar → "Scan QR".
        </div>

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

function pagerBtnStyle(disabled) {
  return {
    padding: "8px 16px",
    borderRadius: "8px",
    border: `1px solid ${theme.colors.border}`,
    background: disabled ? theme.colors.cream : theme.colors.white,
    color: disabled ? theme.colors.textMuted : theme.colors.navy,
    fontSize: "13px",
    fontWeight: 600,
    cursor: disabled ? "not-allowed" : "pointer",
  };
}

const inputStyle = {
  width: "100%",
  padding: "10px 12px",
  borderRadius: "8px",
  border: `1px solid ${theme.colors.border}`,
  fontSize: "14px",
  fontFamily: theme.font.body,
  boxSizing: "border-box",
};