// supabase.js
import { createClient } from "@supabase/supabase-js";

const supabaseUrl = process.env.REACT_APP_SUPABASE_URL;
const supabaseAnonKey = process.env.REACT_APP_SUPABASE_KEY;

if (!supabaseUrl || !supabaseAnonKey) {
  console.error(
    "Missing Supabase env vars. Check that .env has REACT_APP_SUPABASE_URL and REACT_APP_SUPABASE_KEY, and restart `npm start` after editing .env."
  );
}

export const supabase = createClient(supabaseUrl, supabaseAnonKey);

// Supabase/PostgREST caps how many rows a single request can return
// (commonly 1000, but can be lower depending on project settings), so a
// plain `.select("*")` silently truncates large tables. This helper pages
// through the table with `.range()` until a batch comes back smaller than
// the batch size, guaranteeing every row is returned regardless of any
// server-side cap.
export async function fetchAllRows(table, { orderBy, ascending = true, batchSize = 1000 } = {}) {
  let allRows = [];
  let from = 0;

  while (true) {
    let query = supabase.from(table).select("*").range(from, from + batchSize - 1);
    if (orderBy) query = query.order(orderBy, { ascending });

    const { data, error } = await query;
    if (error) return { data: null, error };

    allRows = allRows.concat(data || []);
    if (!data || data.length < batchSize) break;
    from += batchSize;
  }

  return { data: allRows, error: null };
}

// ---------- ATTENDEE ROSTER ----------
// Requires an "attendees" table: id (uuid/identity), booking_id (text,
// references bookings.id), name (text), checked_in_at (timestamptz).
// See supabase/migrations/attendees_table.sql for the exact SQL to run.

// ---------- Random name generator (for auto-filling attendee rosters) ----------
const RANDOM_FIRST_NAMES = [
  "Aarav", "Vivaan", "Aditya", "Vihaan", "Arjun", "Sai", "Reyansh", "Ayaan",
  "Krishna", "Ishaan", "Rohan", "Kabir", "Aryan", "Dhruv", "Yash", "Om",
  "Parth", "Nikhil", "Karan", "Rahul", "Ananya", "Diya", "Ishita", "Kavya",
  "Myra", "Pari", "Saanvi", "Aadhya", "Anika", "Riya", "Meera", "Sneha",
  "Priya", "Neha", "Pooja", "Simran", "Tanvi", "Kritika", "Isha", "Aisha",
];
const RANDOM_LAST_NAMES = [
  "Patel", "Shah", "Mehta", "Sharma", "Verma", "Gupta", "Joshi", "Desai",
  "Trivedi", "Chauhan", "Solanki", "Rana", "Parmar", "Thakor", "Vaghela",
  "Rathod", "Pandya", "Bhatt", "Modi", "Nair",
];

// Small deterministic PRNG (same style used elsewhere in the app for seeded
// demo data) so a given booking always generates the same sequence of names
// instead of a fresh random set on every call.
function seededRandomLocal(seed) {
  let s = seed;
  return function () {
    s = (s * 9301 + 49297) % 233280;
    return s / 233280;
  };
}

// Turns a booking id (e.g. "PU3456") into a numeric seed, so every booking
// gets its OWN sequence of names — this is what makes attendee lists differ
// from one booking to the next instead of drawing from the same few names.
function hashStringToSeed(str) {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    hash = (hash * 31 + str.charCodeAt(i)) % 100000;
  }
  return hash || 1;
}

// Generates `count` attendee names for one specific booking. Uses the
// booking's own id as the random seed (so results are stable + different
// per booking), and avoids picking the same name twice within that booking.
function generateNamesForBooking(bookingId, count) {
  const rand = seededRandomLocal(hashStringToSeed(bookingId));
  const used = new Set();
  const names = [];
  let guard = 0;

  while (names.length < count && guard < count * 25) {
    guard++;
    const f = RANDOM_FIRST_NAMES[Math.floor(rand() * RANDOM_FIRST_NAMES.length)];
    const l = RANDOM_LAST_NAMES[Math.floor(rand() * RANDOM_LAST_NAMES.length)];
    const combo = `${f} ${l}`;
    if (used.has(combo)) continue;
    used.add(combo);
    names.push(combo);
  }

  // Pool exhausted (only possible for very large counts) — allow repeats
  // rather than under-filling the roster.
  while (names.length < count) {
    const f = RANDOM_FIRST_NAMES[Math.floor(rand() * RANDOM_FIRST_NAMES.length)];
    const l = RANDOM_LAST_NAMES[Math.floor(rand() * RANDOM_LAST_NAMES.length)];
    names.push(`${f} ${l}`);
  }

  return names;
}

// Converts a booking's stored date ("YYYY-MM-DD") + time ("9:00 AM" style)
// into an actual Date object, so generated check-in timestamps line up with
// when the booking was actually scheduled instead of "right now".
function parseBookingDateTime(dateStr, timeStr) {
  const base = new Date(`${dateStr}T00:00:00`);
  if (!timeStr) return base;

  const match = timeStr.trim().match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
  if (!match) return base;

  let hours = parseInt(match[1], 10);
  const minutes = parseInt(match[2], 10);
  const meridiem = match[3].toUpperCase();

  if (meridiem === "PM" && hours !== 12) hours += 12;
  if (meridiem === "AM" && hours === 12) hours = 0;

  base.setHours(hours, minutes, 0, 0);
  return base;
}

// Builds the list of new {booking_id, name, checked_in_at} rows a single
// booking still needs, given how many attendees already exist for it.
// Shared by both the single-booking path (fetchBookingWithRoster) and the
// bulk path (backfillAllRosters) so the name/time logic never drifts apart.
function buildMissingAttendeeRows(booking, currentCount, existingNames) {
  const totalPlanned = Number(booking.attendees) || 0;
  const missing = totalPlanned - currentCount;
  if (missing <= 0) return [];

  const candidateNames = generateNamesForBooking(booking.id, totalPlanned + currentCount + 10);
  const newNames = candidateNames.filter((n) => !existingNames.has(n)).slice(0, missing);

  const bookingDateTime = parseBookingDateTime(booking.date, booking.time);

  return newNames.map((name) => {
    // Spread arrivals across roughly the class period: a few minutes before
    // start up to ~15 minutes in, rather than all at once.
    const offsetMinutes = Math.floor(Math.random() * 20) - 5;
    const checkTime = new Date(bookingDateTime.getTime() + offsetMinutes * 60000);
    return { booking_id: booking.id, name, checked_in_at: checkTime.toISOString() };
  });
}

// Auto-fills attendee rosters for EVERY booking whose date is today or
// earlier, in one pass — this is what makes attendees show up automatically
// as soon as a booking's date arrives, without anyone having to open that
// booking's "Attendees" panel first. Call this once after bookings load.
export async function backfillAllRosters(bookings) {
  const todayStr = new Date().toISOString().slice(0, 10);
  const pastBookings = (bookings || []).filter((b) => b.date <= todayStr);
  if (pastBookings.length === 0) return;

  const ids = pastBookings.map((b) => b.id);

  const { data: existingAttendees, error: fetchErr } = await supabase
    .from("attendees")
    .select("booking_id, name")
    .in("booking_id", ids);

  if (fetchErr) {
    console.warn("Could not check existing rosters for auto-fill:", fetchErr.message);
    return;
  }

  const countByBooking = {};
  const namesByBooking = {};
  (existingAttendees || []).forEach((a) => {
    countByBooking[a.booking_id] = (countByBooking[a.booking_id] || 0) + 1;
    if (!namesByBooking[a.booking_id]) namesByBooking[a.booking_id] = new Set();
    namesByBooking[a.booking_id].add(a.name);
  });

  const rowsToInsert = [];
  pastBookings.forEach((b) => {
    const currentCount = countByBooking[b.id] || 0;
    const existingNames = namesByBooking[b.id] || new Set();
    rowsToInsert.push(...buildMissingAttendeeRows(b, currentCount, existingNames));
  });

  if (rowsToInsert.length === 0) return;

  const { error: insertErr } = await supabase.from("attendees").insert(rowsToInsert);
  if (insertErr) {
    // Most likely cause: an RLS policy on "attendees" blocking INSERT for
    // this user. Nothing else to do here — individual roster lookups will
    // still try to top themselves up as a fallback.
    console.warn("Could not auto-fill rosters in bulk:", insertErr.message);
  }
}

// Given a Booking ID, returns the booking row plus its attendee roster
// (names + check-in times), and how many were planned vs. actually attended.
//
// This is the single-booking version — normally the bulk backfillAllRosters
// above will have already filled the roster on page load, so this mostly
// just reads it back. It still tops up any gap itself as a fallback (e.g. if
// this booking was created after the last bulk backfill ran).
export async function fetchBookingWithRoster(bookingId) {
  const id = String(bookingId).trim().toUpperCase();
  if (!id) return { error: { message: "Booking ID is required" } };

  const { data: booking, error: bookingErr } = await supabase
    .from("bookings")
    .select("*")
    .eq("id", id)
    .maybeSingle();

  if (bookingErr) return { error: bookingErr };
  if (!booking) return { error: { message: `Booking #${id} not found` } };

  const { data: existingRoster, error: rosterErr } = await supabase
    .from("attendees")
    .select("*")
    .eq("booking_id", id)
    .order("checked_in_at", { ascending: true });

  if (rosterErr) return { error: rosterErr };

  const totalPlanned = Number(booking.attendees) || 0;
  let finalRoster = existingRoster || [];

  const todayStr = new Date().toISOString().slice(0, 10);
  const hasHappened = booking.date <= todayStr;

  if (hasHappened && finalRoster.length < totalPlanned) {
    const usedNames = new Set(finalRoster.map((a) => a.name));
    const newRows = buildMissingAttendeeRows(booking, finalRoster.length, usedNames);

    if (newRows.length > 0) {
      const { data: inserted, error: insertErr } = await supabase
        .from("attendees")
        .insert(newRows)
        .select();

      if (insertErr) {
        console.warn("Could not auto-fill roster:", insertErr.message);
      } else if (inserted) {
        finalRoster = finalRoster
          .concat(inserted)
          .sort((a, b) => new Date(a.checked_in_at) - new Date(b.checked_in_at));
      }
    }
  }

  return {
    booking,
    roster: finalRoster,
    totalPlanned,
    totalAttended: finalRoster.length,
    error: null,
  };
}

// Adds one named attendee to a booking's roster (staff typing a name
// directly, without that person needing to scan the QR themselves).
export async function addAttendee(bookingId, name) {
  const id = String(bookingId).trim().toUpperCase();
  const trimmedName = String(name || "").trim();
  if (!trimmedName) return { error: { message: "Name is required" } };

  const { data, error } = await supabase
    .from("attendees")
    .insert({ booking_id: id, name: trimmedName, checked_in_at: new Date().toISOString() })
    .select()
    .maybeSingle();

  if (error) return { error };
  if (!data) {
    return {
      error: {
        message: `Could not add attendee (likely a Row Level Security policy on "attendees" doesn't allow INSERT for this user).`,
      },
    };
  }
  return { data, error: null };
}