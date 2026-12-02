// RoomGenie.js
// Single global AI chat widget shown on every page.
// The launcher button and chat window are FLOATING: drag them anywhere on the screen.
// Handles booking-specific intents itself (checks availability, creates
// and cancels bookings, predictions, etc.) via Supabase, and falls back to
// a real general-purpose AI (through the "chat-ai" Supabase Edge Function)
// for any other question the user asks.
import { useState, useEffect, useRef } from "react";
import { theme } from "./theme";
import { supabase, fetchAllRows } from "./supabase";
import { generateSeedRooms } from "./roomsData";


// Supabase table name — "bookings" table (SQL Editor ma banavyu hatu)
const BOOKINGS_COLLECTION = "bookings";

// ---------- CAPACITIES ----------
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

const TIME_SLOTS_24H = {
  "9:00 AM": 9,
  "10:00 AM": 10,
  "11:00 AM": 11,
  "1:00 PM": 13,
  "2:00 PM": 14,
  "4:00 PM": 16,
};

const CURRENT_DATE = "2026-07-24";

function addDays(dateStr, n) {
  const d = new Date(dateStr + "T00:00:00");
  d.setDate(d.getDate() + n);
  return d.toISOString().slice(0, 10);
}
const TOMORROW_DATE = addDays(CURRENT_DATE, 1);

function getRoomType(roomName) {
  if (roomName.startsWith("Bhagat Singh")) return "classroom";
  if (roomName.startsWith("CV Raman Lab")) return "lab";
  if (roomName.startsWith("Seminar Hall")) return "seminar";
  if (roomName.includes("Auditorium")) return "auditorium";
  return "other";
}

function getFacilities(roomName) {
  const type = getRoomType(roomName);
  const capacity = ROOM_CAPACITY[roomName];
  let facilities = [];

  if (type === "classroom") facilities = ["Whiteboard", "Projector", "Wi-Fi"];
  else if (type === "lab") facilities = ["Computer systems", "Projector", "Wi-Fi", "Power backup"];
  else if (type === "seminar") facilities = ["Projector", "Mic & speaker system", "Air conditioning", "Wi-Fi", "Stage"];
  else if (type === "auditorium") facilities = ["Mic & speaker system", "Stage lighting", "Air conditioning", "Wi-Fi", "Recording setup"];
  else facilities = ["Projector", "Wi-Fi"];

  if (capacity >= 200 && !facilities.includes("Air conditioning")) facilities.push("Air conditioning");
  return facilities;
}

function dateLabel(date) {
  if (date === CURRENT_DATE) return "today";
  if (date === TOMORROW_DATE) return "tomorrow";
  return date;
}

function facilitiesLine(roomName) {
  return `Facilities: ${getFacilities(roomName).join(", ")}`;
}

function detectGreeting(text) {
  const t = text.trim().toLowerCase();
  const greetingPatterns = [
    "good morning", "good afternoon", "good evening", "good night",
    "hi", "hii", "hiii", "hello", "hey", "namaste", "kem cho",
  ];
  return greetingPatterns.some((g) => t === g || t.startsWith(g + " ") || t.startsWith(g + ","));
}

function buildGreetingReply() {
  const hour = new Date().getHours();
  let timeGreeting = "Hello";
  if (hour < 12) timeGreeting = "Good morning";
  else if (hour < 17) timeGreeting = "Good afternoon";
  else timeGreeting = "Good evening";

  return `${timeGreeting}! I'm RoomGenie, your campus space assistant. I can check live availability, book or cancel rooms right here in chat, show your upcoming bookings, plan room allocations for large events, and more.\n\nTry asking:\n• "Is Seminar Hall 1 available today at 2 PM?"\n• "Book CV Raman Lab - 601 for tomorrow 10 AM"\n• "Show my bookings"\n• "200 students, how many classrooms do I need?"\n\nOr just type "help" to see everything I can do.`;
}

function detectHelpIntent(text) {
  const t = text.trim().toLowerCase().replace(/[?.!]+$/, "");
  const direct = [
    "help", "help me", "what can you do", "what do you do",
    "how can you help", "how can you help me", "what all can you do",
  ];
  return direct.includes(t);
}

function buildHelpReply() {
  return `Here's everything I can help you with:\n\n• Check live room availability — "Is Seminar Hall 1 available today at 2 PM?"\n• Book a room instantly — "Book CV Raman Lab - 601 for tomorrow 10 AM"\n• Cancel a booking — "Cancel my booking for Central Auditorium"\n• Show your upcoming bookings — "Show my bookings"\n• Suggest the single best-fit room — "Suggest a room for 60 students"\n• Split a large batch across multiple rooms — "200 students, which classes are available and how many I need?"\n• Find any room free right now — "Any room available right now?"\n• Suggest the best time to book — "Suggest best time to book a lab"\n• Flag underutilized rooms — "Which rooms are underutilized?"\n• Estimate tomorrow's usage — "Predict tomorrow's room usage"\n• Give energy-saving tips — "How to reduce energy consumption?"\n\nJust ask naturally — I'll figure out what you need.`;
}

function detectTypeFilter(text) {
  const t = text.toLowerCase();
  if (t.includes("seminar")) return "seminar";
  if (t.includes("auditorium") || t.includes("audi")) return "auditorium";
  if (t.includes("computer lab") || t.includes("lab")) return "lab";
  if (t.includes("classroom") || t.includes("class room") || t.includes("bhagat") || t.includes("class")) return "classroom";
  return null;
}

function detectSplitIntent(text) {
  const t = text.toLowerCase();
  return /(divide|split|distribute|allocate|break\s*(them\s*)?into|how many\s*(class(?:es)?|room(?:s)?|classroom(?:s)?|lab(?:s)?|hall(?:s)?)|which\s*(class(?:es)?|room(?:s)?|classroom(?:s)?|lab(?:s)?|hall(?:s)?)\s*(are\s*)?(available|free|needed))/i.test(t);
}

function detectBookIntent(text) {
  return /\b(book|reserve|schedule)\b/i.test(text) && !/available|free|status|is it/i.test(text.split("book")[0] || "");
}

function detectCancelIntent(text) {
  return /\bcancel\b/i.test(text);
}

function detectShowBookingsIntent(text) {
  return /(show|list|view)\s*(my\s*)?(upcoming\s*)?bookings|my bookings|upcoming bookings/i.test(text);
}

function detectAffirmative(text) {
  return /^\s*(yes|yeah|yup|sure|ok|okay|y|please book|book it|confirm|go ahead|do it)\b/i.test(text);
}

function detectAttendees(text, roomMention) {
  const keywordMatch = text.match(/(\d+)\s*(students?|attendees?|people|persons?|strength)/i);
  if (keywordMatch) return Number(keywordMatch[1]);
  if (roomMention) return null;
  const bare = text.match(/\b(\d{2,4})\b/);
  return bare ? Number(bare[1]) : null;
}

const MONTHS = {
  january: "01", february: "02", march: "03", april: "04", may: "05", june: "06",
  july: "07", august: "08", september: "09", october: "10", november: "11", december: "12",
};

function detectDate(text) {
  const t = text.toLowerCase();
  if (/\btoday\b/.test(t)) return CURRENT_DATE;
  if (/\btomorrow\b/.test(t)) return TOMORROW_DATE;

  const isoMatch = text.match(/\d{4}-\d{2}-\d{2}/);
  if (isoMatch) return isoMatch[0];

  for (const [name, num] of Object.entries(MONTHS)) {
    const dayThenMonth = t.match(new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s*${name}\\b`));
    if (dayThenMonth) return `2026-${num}-${dayThenMonth[1].padStart(2, "0")}`;
    const monthThenDay = t.match(new RegExp(`\\b${name}\\s*(\\d{1,2})(?:st|nd|rd|th)?\\b`));
    if (monthThenDay) return `2026-${num}-${monthThenDay[1].padStart(2, "0")}`;
  }

  const dayWithDateWord = t.match(/\b(\d{1,2})(?:st|nd|rd|th)?\s*date\b/) || t.match(/\bdate\s*(\d{1,2})(?:st|nd|rd|th)?\b/);
  if (dayWithDateWord) return `2026-07-${dayWithDateWord[1].padStart(2, "0")}`;

  const onDay = t.match(/\bon\s*(?:the\s*)?(\d{1,2})(?:st|nd|rd|th)?\b/);
  if (onDay) return `2026-07-${onDay[1].padStart(2, "0")}`;

  return null;
}

function normalizeTimeToken(hour, meridiem) {
  return `${parseInt(hour, 10)}:00 ${meridiem.toUpperCase()}`;
}

function detectTimeSlot(text) {
  const t = text.toLowerCase();
  const exact = TIME_SLOTS.find((slot) => t.includes(slot.toLowerCase()));
  if (exact) return exact;

  const bare = text.match(/\b(\d{1,2})\s*(am|pm)\b/i);
  if (bare) {
    const normalized = normalizeTimeToken(bare[1], bare[2]);
    if (TIME_SLOTS.includes(normalized)) return normalized;
    return { unsupported: normalized };
  }
  return null;
}

function detectTimeRange(text) {
  const rangeMatch = text.match(/(\d{1,2})(?::\d{2})?\s*(am|pm)?\s*(?:to|-|–|until)\s*(\d{1,2})(?::\d{2})?\s*(am|pm)/i);
  if (!rangeMatch) return null;
  const [, startH, startM, endH, endM] = rangeMatch;
  const startMeridiem = startM || endM;
  return {
    startLabel: normalizeTimeToken(startH, startMeridiem),
    endLabel: normalizeTimeToken(endH, endM),
  };
}

function detectRoomMention(text) {
  const t = text.toLowerCase();
  const exact = ROOMS.find((r) => t.includes(r.toLowerCase()));
  if (exact) return exact;

  const numMatch = text.match(/\b(\d{3})\b/);
  if (numMatch) {
    const num = numMatch[1];
    if (t.includes("raman") || t.includes("cv ") || t.includes("cv-")) {
      const candidate = `CV Raman Lab - ${num}`;
      if (ROOM_CAPACITY[candidate] !== undefined) return candidate;
    }
    if (t.includes("bhagat") || t.includes("singh")) {
      const candidate = `Bhagat Singh - ${num}`;
      if (ROOM_CAPACITY[candidate] !== undefined) return candidate;
    }
  }
  return null;
}

function fuzzyRoomSuggestions(text) {
  const t = text.toLowerCase();
  if (/seminar/.test(t)) return ROOMS.filter((r) => getRoomType(r) === "seminar");
  if (/auditorium|audi/.test(t)) return ROOMS.filter((r) => getRoomType(r) === "auditorium");
  if (/computer lab|\blab\b/.test(t)) return ROOMS.filter((r) => getRoomType(r) === "lab").slice(0, 6);
  if (/classroom|class room|bhagat/.test(t)) return ROOMS.filter((r) => getRoomType(r) === "classroom").slice(0, 6);
  return null;
}

function clarifyRoomReply(text) {
  const options = fuzzyRoomSuggestions(text);
  if (!options || options.length === 0) {
    return "I couldn't find that room. Could you tell me the exact room name — e.g. \"Seminar Hall 1\", \"CV Raman Lab - 601\", \"Bhagat Singh - 301\", or \"Central Auditorium\"?";
  }
  const list = options.map((r) => `• ${r} (capacity ${ROOM_CAPACITY[r]})`).join("\n");
  return `I couldn't find an exact match for that room number. Did you mean one of these?\n\n${list}`;
}

function planRoomSplit(totalStudents, date, time, typeFilter, bookings) {
  let pool = ROOMS;
  if (typeFilter) pool = pool.filter((r) => getRoomType(r) === typeFilter);

  if (date && time) {
    const takenRooms = new Set(bookings.filter((b) => b.date === date && b.time === time).map((b) => b.room));
    pool = pool.filter((r) => !takenRooms.has(r));
  }

  pool = [...pool].sort((a, b) => ROOM_CAPACITY[b] - ROOM_CAPACITY[a]);

  let remaining = totalStudents;
  const allocation = [];
  for (const room of pool) {
    if (remaining <= 0) break;
    const capacity = ROOM_CAPACITY[room];
    const assign = Math.min(capacity, remaining);
    allocation.push({ room, capacity, assign });
    remaining -= assign;
  }

  return { allocation, remaining };
}

function buildSplitReply(totalStudents, date, time, typeFilter, bookings) {
  let availablePool = ROOMS;
  if (typeFilter) availablePool = availablePool.filter((r) => getRoomType(r) === typeFilter);
  if (date && time) {
    const takenRooms = new Set(bookings.filter((b) => b.date === date && b.time === time).map((b) => b.room));
    availablePool = availablePool.filter((r) => !takenRooms.has(r));
  }
  const scopeLabel = typeFilter ? `${typeFilter}s` : "classrooms, labs, seminar halls and auditoriums";
  const availabilityLine = `${availablePool.length} room${availablePool.length === 1 ? "" : "s"} ${date || time ? "are currently free" : "exist"} across ${scopeLabel}${date ? ` on ${dateLabel(date)}` : ""}${time ? ` at ${time}` : ""}.\n\n`;

  const { allocation, remaining } = planRoomSplit(totalStudents, date, time, typeFilter, bookings);

  if (allocation.length === 0) {
    return `${availabilityLine}I couldn't find any ${typeFilter ? typeFilter + "s" : "rooms"} to allocate for ${totalStudents} students${date ? ` on ${dateLabel(date)}` : ""}${time ? ` at ${time}` : ""}. Try a different date, time, or room type.`;
  }

  const scope = `${date ? ` on ${dateLabel(date)}` : ""}${time ? ` at ${time}` : ""}`;
  const header = `To accommodate ${totalStudents} students${typeFilter ? ` across ${typeFilter}s` : " across campus"}${scope}, you'll need ${allocation.length} room${allocation.length > 1 ? "s" : ""}:\n\n`;
  const lines = allocation
    .map((a, i) => `${i + 1}. ${a.room} — capacity ${a.capacity} → assign ${a.assign} student${a.assign > 1 ? "s" : ""}`)
    .join("\n");

  let footer;
  if (remaining > 0) {
    footer = `\n\n⚠ ${remaining} student${remaining > 1 ? "s" : ""} still need seating — no more ${typeFilter ? typeFilter + "s are" : "rooms are"} free for this slot. Try another time slot or widen the room types.`;
  } else {
    const spare = allocation.reduce((s, a) => s + (a.capacity - a.assign), 0);
    footer = `\n\nAll ${totalStudents} students are seated, with ${spare} spare seat${spare === 1 ? "" : "s"} across these rooms.`;
  }

  return availabilityLine + header + lines + footer;
}

function detectUrgentIntent(text) {
  return /\b(right now|urgent(ly)?|immediately|asap|available now)\b/i.test(text);
}

function getNextSlotToday() {
  const now = new Date();
  const nowHour = now.getHours() + now.getMinutes() / 60;
  const upcoming = TIME_SLOTS.filter((slot) => TIME_SLOTS_24H[slot] >= Math.floor(nowHour));
  return upcoming.length ? upcoming[0] : null;
}

function detectBestTimeIntent(text) {
  return /best time|when should i book|when to book|suggest.*time/i.test(text);
}

function buildBestTimeReply(typeFilter, date, bookings) {
  const targetDate = date || TOMORROW_DATE;
  let pool = ROOMS;
  if (typeFilter) pool = pool.filter((r) => getRoomType(r) === typeFilter);

  const scored = TIME_SLOTS.map((slot) => {
    const takenRooms = new Set(bookings.filter((b) => b.date === targetDate && b.time === slot).map((b) => b.room));
    const freeCount = pool.filter((r) => !takenRooms.has(r)).length;
    return { slot, freeCount };
  }).sort((a, b) => b.freeCount - a.freeCount);

  const best = scored[0];
  const scopeLabel = typeFilter ? `${typeFilter}s` : "rooms";
  const ranking = scored.map((s) => `• ${s.slot} — ${s.freeCount} of ${pool.length} ${scopeLabel} free`).join("\n");

  return `For ${scopeLabel} on ${dateLabel(targetDate)}, ${best.slot} has the most availability (${best.freeCount} of ${pool.length} free).\n\nFull breakdown:\n${ranking}`;
}

function detectUnderutilizedIntent(text) {
  return /underutili[sz]ed|under-utili[sz]ed|least used|low usage|rarely (used|booked)|most free/i.test(text);
}

function buildUnderutilizedReply(bookings, typeFilter) {
  let pool = ROOMS;
  if (typeFilter) pool = pool.filter((r) => getRoomType(r) === typeFilter);

  const usageCount = {};
  pool.forEach((r) => (usageCount[r] = 0));
  bookings.forEach((b) => {
    if (usageCount[b.room] !== undefined) usageCount[b.room]++;
  });

  const sorted = pool.slice().sort((a, b) => usageCount[a] - usageCount[b]);
  const lowest = sorted.slice(0, 5);
  const list = lowest
    .map((r) => `• ${r} — booked ${usageCount[r]} time${usageCount[r] === 1 ? "" : "s"} (capacity ${ROOM_CAPACITY[r]})`)
    .join("\n");

  return `Based on current booking records, these ${typeFilter ? typeFilter + "s" : "rooms"} are the most underutilized:\n\n${list}\n\nThese could be good candidates to prioritize for new bookings, or to power down equipment in when not scheduled.`;
}

function detectPredictIntent(text) {
  return /predict|forecast|expected usage|usage tomorrow|how busy/i.test(text);
}

function buildPredictReply(bookings) {
  const tomorrowBookings = bookings.filter((b) => b.date === TOMORROW_DATE);
  const totalRoomSlots = ROOMS.length * TIME_SLOTS.length;
  const bookedSlots = tomorrowBookings.length;
  const pctBusy = totalRoomSlots ? Math.round((bookedSlots / totalRoomSlots) * 100) : 0;

  const byType = {};
  tomorrowBookings.forEach((b) => {
    const type = getRoomType(b.room);
    byType[type] = (byType[type] || 0) + 1;
  });
  const typeLines =
    Object.entries(byType)
      .sort((a, b) => b[1] - a[1])
      .map(([type, count]) => `• ${type}s: ${count} booking${count > 1 ? "s" : ""}`)
      .join("\n") || "No bookings recorded yet for tomorrow.";

  const busiestSlot = TIME_SLOTS.map((slot) => ({
    slot,
    count: tomorrowBookings.filter((b) => b.time === slot).length,
  })).sort((a, b) => b.count - a.count)[0];

  return `Based on confirmed bookings so far, ${dateLabel(TOMORROW_DATE)} is running at roughly ${pctBusy}% of total slot capacity (${bookedSlots} of ${totalRoomSlots} room-slots booked).\n\nBy room type:\n${typeLines}\n\nBusiest time slot so far: ${busiestSlot.slot} (${busiestSlot.count} booking${busiestSlot.count === 1 ? "" : "s"}).\n\nNote: this is a simple estimate from existing bookings, not a statistical forecast — more bookings may still come in before tomorrow.`;
}

function detectEnergyIntent(text) {
  return /energy|power consumption|electricity|save power|reduce.*consumption/i.test(text);
}

function buildEnergyReply(bookings) {
  const usageCount = {};
  ROOMS.forEach((r) => (usageCount[r] = 0));
  bookings.forEach((b) => {
    if (usageCount[b.room] !== undefined) usageCount[b.room]++;
  });
  const underused = ROOMS.filter((r) => usageCount[r] <= 1).slice(0, 3);

  const tips = [
    "Consolidate small bookings (under 30 students) into fewer classrooms instead of spreading them across many rooms — fewer rooms means fewer lights, projectors, and AC units running.",
    "Auditoriums and seminar halls draw the most power (AC + sound + lighting) — reserve them only when the attendee count actually needs the space, not by default.",
    "Group back-to-back bookings into the same room where possible, so equipment isn't repeatedly switched on and off.",
    "Favor daylight slots (9 AM–2 PM) for smaller classes to cut down on lighting load.",
  ];
  const underusedLine = underused.length
    ? `\n\nRight now, rooms like ${underused.join(", ")} are barely used — consider consolidating bookings there or powering down their AC/systems when nothing is scheduled.`
    : "";

  return `A few ways to cut energy use across campus rooms:\n\n${tips.map((t) => `• ${t}`).join("\n")}${underusedLine}`;
}

async function handleUserMessage(text, { bookings, pendingBooking, onBookRoom, onCancelRoom, history = [] }) {
  if (detectGreeting(text)) {
    return { reply: buildGreetingReply(), pendingBooking: null };
  }

  if (detectHelpIntent(text)) {
    return { reply: buildHelpReply(), pendingBooking: null };
  }

  if (detectShowBookingsIntent(text)) {
    const upcoming = bookings
      .filter((b) => b.date >= CURRENT_DATE)
      .sort((a, b) => a.date.localeCompare(b.date));

    if (upcoming.length === 0) {
      return { reply: "You don't have any upcoming bookings right now. Ask me to book a room whenever you're ready.", pendingBooking: null };
    }
    const shown = upcoming.slice(0, 5);
    const list = shown.map((b) => `${b.room} at ${b.time} ${dateLabel(b.date)}`).join(", ");
    const more = upcoming.length > 5 ? ` (+${upcoming.length - 5} more)` : "";
    return { reply: `You have ${upcoming.length} upcoming booking${upcoming.length > 1 ? "s" : ""}: ${list}${more}.`, pendingBooking: null };
  }

  if (detectCancelIntent(text)) {
    const room = detectRoomMention(text);
    if (!room) {
      return { reply: clarifyRoomReply(text), pendingBooking: null };
    }
    const candidates = bookings
      .filter((b) => b.room === room && b.date >= CURRENT_DATE)
      .sort((a, b) => a.date.localeCompare(b.date));

    if (candidates.length === 0) {
      return { reply: `I don't see any upcoming booking for ${room} to cancel.`, pendingBooking: null };
    }
    const target = candidates[0];
    const result = await onCancelRoom(target.id);
    if (!result.success) {
      return { reply: `I couldn't cancel that booking right now — please try again in a moment.`, pendingBooking: null };
    }
    return { reply: `Your booking for ${room} has been cancelled successfully.`, pendingBooking: null };
  }

  const roomMention = detectRoomMention(text);
  const urgent = detectUrgentIntent(text);
  let date = detectDate(text);
  let timeSlotResult = detectTimeSlot(text);
  if (urgent) {
    if (!date) date = CURRENT_DATE;
    if (!timeSlotResult) timeSlotResult = getNextSlotToday();
  }
  const timeRange = detectTimeRange(text);
  const attendees = detectAttendees(text, roomMention);
  const typeFilter = detectTypeFilter(text);
  const asksAvailability = /available|free|open|vacant|status|is it/i.test(text);
  const splitIntent = detectSplitIntent(text);

  if (detectUnderutilizedIntent(text)) {
    return { reply: buildUnderutilizedReply(bookings, typeFilter), pendingBooking: null };
  }

  if (detectPredictIntent(text)) {
    return { reply: buildPredictReply(bookings), pendingBooking: null };
  }

  if (detectEnergyIntent(text)) {
    return { reply: buildEnergyReply(bookings), pendingBooking: null };
  }

  if (detectBestTimeIntent(text)) {
    return { reply: buildBestTimeReply(typeFilter, date, bookings), pendingBooking: null };
  }

  if (urgent && !roomMention && !timeSlotResult) {
    return {
      reply: `There are no more scheduled slots left today (last slot is ${TIME_SLOTS[TIME_SLOTS.length - 1]}). Want me to check availability for tomorrow instead?`,
      pendingBooking: null,
    };
  }

  const bookIntent = detectBookIntent(text);

  if (bookIntent) {
    if (!roomMention) {
      return { reply: clarifyRoomReply(text), pendingBooking: null };
    }
    if (!date) {
      return { reply: `Sure — what date would you like to book ${roomMention} for? (e.g. "today", "tomorrow", or "2026-07-29")`, pendingBooking: null };
    }
    const startLabel = timeRange ? timeRange.startLabel : (typeof timeSlotResult === "string" ? timeSlotResult : null);
    if (!startLabel || !TIME_SLOTS.includes(startLabel)) {
      const unsupported = timeRange?.startLabel || (timeSlotResult && timeSlotResult.unsupported);
      return {
        reply: unsupported
          ? `I can only book fixed slots: ${TIME_SLOTS.join(", ")}. "${unsupported}" isn't one of them — which slot works instead?`
          : `What time would you like ${roomMention} on ${dateLabel(date)}? Available slots: ${TIME_SLOTS.join(", ")}.`,
        pendingBooking: null,
      };
    }

    const taken = bookings.find((b) => b.room === roomMention && b.date === date && b.time === startLabel);
    if (taken) {
      return { reply: `${roomMention} is already booked at ${startLabel} ${dateLabel(date)} for "${taken.purpose}". Would you like a different time or room?`, pendingBooking: null };
    }

    const bookingData = {
      faculty: "Chat Booking (RoomGenie)",
      room: roomMention,
      date,
      time: startLabel,
      purpose: "Booked via RoomGenie assistant",
      attendees: attendees || 1,
    };
    const result = await onBookRoom(bookingData);
    if (!result.success) {
      return { reply: `Something went wrong saving that booking — please try again.`, pendingBooking: null };
    }
    const endPart = timeRange ? ` to ${timeRange.endLabel}` : "";
    return {
      reply: `Your booking for ${roomMention} from ${startLabel}${endPart} ${dateLabel(date)} has been successfully confirmed.`,
      pendingBooking: null,
    };
  }

  if (detectAffirmative(text) && pendingBooking && pendingBooking.available) {
    const { room, date: pDate, time: pTime } = pendingBooking;
    const stillTaken = bookings.find((b) => b.room === room && b.date === pDate && b.time === pTime);
    if (stillTaken) {
      return { reply: `Sorry — ${room} just got booked at ${pTime} ${dateLabel(pDate)}. Would you like a different time or room?`, pendingBooking: null };
    }
    const bookingData = {
      faculty: "Chat Booking (RoomGenie)",
      room,
      date: pDate,
      time: pTime,
      purpose: "Booked via RoomGenie assistant",
      attendees: 1,
    };
    const result = await onBookRoom(bookingData);
    if (!result.success) {
      return { reply: `Something went wrong saving that booking — please try again.`, pendingBooking: null };
    }
    return { reply: `Your booking for ${room} at ${pTime} ${dateLabel(pDate)} has been successfully confirmed.`, pendingBooking: null };
  }

  if (roomMention && (asksAvailability || (date && (timeSlotResult || timeRange)))) {
    const capacity = ROOM_CAPACITY[roomMention];
    const time = timeRange ? timeRange.startLabel : (typeof timeSlotResult === "string" ? timeSlotResult : null);

    if (date && time && TIME_SLOTS.includes(time)) {
      const taken = bookings.find((b) => b.room === roomMention && b.date === date && b.time === time);
      if (taken) {
        return {
          reply: `Let me check… No, ${roomMention} is already booked at ${time} ${dateLabel(date)} for "${taken.purpose}" (${taken.attendees} attendees). Would you like a different time or room?`,
          pendingBooking: null,
        };
      }
      return {
        reply: `Let me check… Yes, ${roomMention} is available at ${time} ${dateLabel(date)}. Would you like to book it?`,
        pendingBooking: { room: roomMention, date, time, available: true },
      };
    }

    if (date) {
      const takenSlots = bookings.filter((b) => b.room === roomMention && b.date === date).map((b) => b.time);
      const freeSlots = TIME_SLOTS.filter((t) => !takenSlots.includes(t));
      return {
        reply: `${roomMention} — capacity ${capacity}, on ${dateLabel(date)}:\nFree slots: ${freeSlots.length ? freeSlots.join(", ") : "None"}\nBooked slots: ${takenSlots.length ? takenSlots.join(", ") : "None"}\n${facilitiesLine(roomMention)}`,
        pendingBooking: null,
      };
    }

    return {
      reply: `${roomMention} — capacity ${capacity}.\n${facilitiesLine(roomMention)}\nAsk me with a date and time (e.g. "Is ${roomMention} free tomorrow at 2 PM?") to check live availability.`,
      pendingBooking: null,
    };
  }

  if (roomMention) {
    const capacity = ROOM_CAPACITY[roomMention];
    return {
      reply: `${roomMention} — capacity ${capacity}.\n${facilitiesLine(roomMention)}\nAsk me with a date and time to check live availability, or say "book ${roomMention} for tomorrow 10 AM" to reserve it.`,
      pendingBooking: null,
    };
  }

  const singleTime = typeof timeSlotResult === "string" ? timeSlotResult : null;
  if (attendees && splitIntent) {
    return { reply: buildSplitReply(attendees, date, singleTime, typeFilter, bookings), pendingBooking: null };
  }

  if (asksAvailability && date) {
    let pool = ROOMS;
    if (typeFilter) pool = pool.filter((r) => getRoomType(r) === typeFilter);

    if (singleTime) {
      const takenRooms = new Set(bookings.filter((b) => b.date === date && b.time === singleTime).map((b) => b.room));
      const free = pool.filter((r) => !takenRooms.has(r)).sort((a, b) => ROOM_CAPACITY[b] - ROOM_CAPACITY[a]);
      const urgencyPrefix = urgent ? "Since you need this right now — here's the nearest slot. " : "";
      if (free.length === 0) {
        return { reply: `${urgencyPrefix}No ${typeFilter || "rooms"} are free on ${dateLabel(date)} at ${singleTime}. Try another time slot.`, pendingBooking: null };
      }
      const list = free.slice(0, 6).map((r) => `• ${r} — capacity ${ROOM_CAPACITY[r]} — ${getFacilities(r).join(", ")}`).join("\n");
      const more = free.length > 6 ? `\n...and ${free.length - 6} more.` : "";
      return { reply: `${urgencyPrefix}Rooms free on ${dateLabel(date)} at ${singleTime}${typeFilter ? ` (${typeFilter})` : ""}:\n\n${list}${more}`, pendingBooking: null };
    }

    const lines = TIME_SLOTS.map((t) => {
      const takenRooms = new Set(bookings.filter((b) => b.date === date && b.time === t).map((b) => b.room));
      const freeCount = pool.filter((r) => !takenRooms.has(r)).length;
      return `• ${t} — ${freeCount} of ${pool.length} rooms free`;
    }).join("\n");
    return { reply: `Availability on ${dateLabel(date)}${typeFilter ? ` (${typeFilter})` : ""}:\n\n${lines}\n\nAdd a time (e.g. "at 2 PM") to see the exact rooms.`, pendingBooking: null };
  }

  if (attendees) {
    let pool = ROOMS.filter((r) => ROOM_CAPACITY[r] >= attendees);
    if (typeFilter) pool = pool.filter((r) => getRoomType(r) === typeFilter);

    if (date && singleTime) {
      const takenRooms = new Set(bookings.filter((b) => b.date === date && b.time === singleTime).map((b) => b.room));
      pool = pool.filter((r) => !takenRooms.has(r));
    }

    pool = pool.sort((a, b) => ROOM_CAPACITY[a] - ROOM_CAPACITY[b]);

    if (pool.length === 0) {
      return {
        reply: `No single ${typeFilter || "room"} fits ${attendees} people${date && singleTime ? ` on ${dateLabel(date)} at ${singleTime}` : ""}. Try asking me to "divide ${attendees} students into rooms" and I'll split them across multiple rooms instead.`,
        pendingBooking: null,
      };
    }

    const best = pool[0];
    const scopeNote = date && singleTime ? ` It is available at ${singleTime} ${dateLabel(date)}.` : " It is available.";
    let reply = `Based on capacity, I suggest ${best} (capacity ${ROOM_CAPACITY[best]}). It is suitable for ${attendees} students.${scopeNote}`;

    if (pool.length > 1) {
      const alternatives = pool.slice(1, 3).map((r) => `${r} (capacity ${ROOM_CAPACITY[r]})`).join(", ");
      reply += `\n\nOther options: ${alternatives}.`;
    }

    return { reply, pendingBooking: null };
  }

  try {
    const { data, error } = await supabase.functions.invoke("chat-ai", {
      body: { messages: [...history, { role: "user", content: text }] },
    });
    if (error) throw error;
    return {
      reply: data?.reply || "Sorry, I didn't get a reply from the AI.",
      pendingBooking: null,
    };
  } catch (err) {
    console.error("chat-ai invoke error:", err);
    return {
      reply: "Sorry, I couldn't reach the AI right now. Please try again in a moment.",
      pendingBooking: null,
    };
  }
}

function MessageIcon({ size = 24, color = "currentColor" }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
      <path
        d="M4 4h16a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H8l-4.7 3.53A.5.5 0 0 1 2.5 20V6a1 1 0 0 1 1-1z"
        stroke={color}
        strokeWidth="1.8"
        strokeLinejoin="round"
        fill="none"
      />
    </svg>
  );
}

// ---------- Floating / drag layout constants ----------
const BTN_SIZE = 56;      // launcher button diameter
const EDGE_MARGIN = 8;    // minimum gap kept between the widget and the screen edge
const PANEL_GAP = 12;     // gap between the launcher button and the chat window
const PANEL_MAX_W = 380;
const PANEL_MAX_H = 480;
const DRAG_THRESHOLD = 5; // pixels of movement before a press counts as a drag (not a tap)

function getViewport() {
  if (typeof window === "undefined") return { w: 1024, h: 768 };
  return { w: window.innerWidth, h: window.innerHeight };
}

// Keep the launcher button fully inside the screen.
function clampButtonPos(x, y) {
  const { w, h } = getViewport();
  return {
    x: Math.min(Math.max(EDGE_MARGIN, x), Math.max(EDGE_MARGIN, w - BTN_SIZE - EDGE_MARGIN)),
    y: Math.min(Math.max(EDGE_MARGIN, y), Math.max(EDGE_MARGIN, h - BTN_SIZE - EDGE_MARGIN)),
  };
}

export default function RoomGenieWidget() {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState([
    {
      id: 1,
      from: "bot",
      text: "Hi, I'm RoomGenie — your campus space assistant. Ask me to check a room's availability, book or cancel a room, show your bookings, plan a multi-room split for a large event, find any room free right now, spot underutilized rooms, estimate tomorrow's usage, get energy-saving tips — or literally anything else. Type \"help\" any time to see the full booking-related list.",
    },
  ]);
  const [input, setInput] = useState("");
  const [pendingBooking, setPendingBooking] = useState(null);
  const [sending, setSending] = useState(false);
  const [bookings, setBookings] = useState([]);
  const [showTooltip, setShowTooltip] = useState(false);
  const endRef = useRef(null);

  // ----- Floating position (top-left corner of the launcher button) -----
  const [viewport, setViewport] = useState(getViewport);
  const [pos, setPos] = useState(() => {
    const { w, h } = getViewport();
    // Start at the bottom-left, like before.
    return clampButtonPos(24, h - 24 - BTN_SIZE + 0 * w);
  });
  const [dragging, setDragging] = useState(false);
  const dragRef = useRef(null);

  // Keep everything on-screen when the window is resized / phone is rotated.
  useEffect(() => {
    const onResize = () => {
      setViewport(getViewport());
      setPos((p) => clampButtonPos(p.x, p.y));
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  // Start dragging from either the launcher button or the chat header.
  // If the pointer barely moves, it counts as a tap and onTap() is called.
  const startDrag = (e, onTap) => {
    if (e.button !== undefined && e.button !== 0) return; // left mouse / touch / pen only
    dragRef.current = { sx: e.clientX, sy: e.clientY, ox: pos.x, oy: pos.y, moved: false };

    const move = (ev) => {
      const d = dragRef.current;
      if (!d) return;
      const dx = ev.clientX - d.sx;
      const dy = ev.clientY - d.sy;
      if (!d.moved && Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
      if (!d.moved) setDragging(true);
      d.moved = true;
      setPos(clampButtonPos(d.ox + dx, d.oy + dy));
    };

    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      const d = dragRef.current;
      dragRef.current = null;
      setDragging(false);
      if (d && !d.moved && onTap) onTap();
    };

    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
  };

  // ----- Chat window geometry: always fully inside the screen -----
  const panelW = Math.min(PANEL_MAX_W, viewport.w - EDGE_MARGIN * 2);
  const panelH = Math.min(PANEL_MAX_H, viewport.h - EDGE_MARGIN * 2);

  const panelLeft = Math.min(
    Math.max(EDGE_MARGIN, pos.x),
    Math.max(EDGE_MARGIN, viewport.w - panelW - EDGE_MARGIN)
  );

  const spaceAbove = pos.y - PANEL_GAP - EDGE_MARGIN;
  const spaceBelow = viewport.h - (pos.y + BTN_SIZE) - PANEL_GAP - EDGE_MARGIN;
  let panelTop;
  if (spaceAbove >= panelH) {
    panelTop = pos.y - PANEL_GAP - panelH;                 // open above the button
  } else if (spaceBelow >= panelH) {
    panelTop = pos.y + BTN_SIZE + PANEL_GAP;               // open below the button
  } else {
    // Not enough room on either side: keep the window fully visible on screen.
    panelTop = Math.min(
      Math.max(EDGE_MARGIN, pos.y - PANEL_GAP - panelH),
      Math.max(EDGE_MARGIN, viewport.h - panelH - EDGE_MARGIN)
    );
  }

  useEffect(() => {
    if (open) {
      setShowTooltip(false);
      return;
    }
    const showTimer = setTimeout(() => setShowTooltip(true), 1500);
    const hideTimer = setTimeout(() => setShowTooltip(false), 8000);
    return () => {
      clearTimeout(showTimer);
      clearTimeout(hideTimer);
    };
  }, [open]);

  useEffect(() => {
    if (open) endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, open]);

  useEffect(() => {
    if (!open || bookings.length > 0) return;
    (async () => {
      try {
        const { data, error } = await fetchAllRows(BOOKINGS_COLLECTION, {
          orderBy: "date",
          ascending: true,
        });
        if (error) throw error;
        setBookings(data || []);
      } catch (err) {
        console.error("RoomGenie: bookings load error:", err);
      }
    })();
  }, [open, bookings.length]);

  const onBookRoom = async (bookingData) => {
    try {
      const { data: { user } } = await supabase.auth.getUser();
      const { data, error } = await supabase
        .from(BOOKINGS_COLLECTION)
        .insert([{ ...bookingData, user_id: user?.id }])
        .select();
      if (error) throw error;
      setBookings((b) => [data[0], ...b]);
      return { success: true, booking: data[0] };
    } catch (err) {
      console.error("RoomGenie: booking save error:", err);
      return { success: false, error: err };
    }
  };

  const onCancelRoom = async (id) => {
    try {
      const { error } = await supabase.from(BOOKINGS_COLLECTION).delete().eq("id", id);
      if (error) throw error;
      setBookings((b) => b.filter((x) => x.id !== id));
      return { success: true };
    } catch (err) {
      console.error("RoomGenie: booking cancel error:", err);
      return { success: false, error: err };
    }
  };

  const handleSend = async (e) => {
    e.preventDefault();
    const text = input.trim();
    if (!text || sending) return;

    const history = messages.map((m) => ({
      role: m.from === "user" ? "user" : "assistant",
      content: m.text,
    }));

    const userMsg = { id: Date.now(), from: "user", text };
    setMessages((m) => [...m, userMsg]);
    setInput("");
    setSending(true);

    try {
      const { reply, pendingBooking: nextPending } = await handleUserMessage(text, {
        bookings,
        pendingBooking,
        onBookRoom,
        onCancelRoom,
        history,
      });
      setPendingBooking(nextPending);
      setMessages((m) => [...m, { id: Date.now() + 1, from: "bot", text: reply }]);
    } catch (err) {
      console.error("RoomGenie error:", err);
      setMessages((m) => [...m, { id: Date.now() + 1, from: "bot", text: "Sorry, something went wrong processing that. Please try again." }]);
    } finally {
      setSending(false);
    }
  };

  // Tooltip bubble sits to the right of the button, or to the left if the
  // button is close to the right edge of the screen.
  const tooltipOnRight = pos.x + BTN_SIZE + 12 + 190 <= viewport.w;

  return (
    <>
      {open && (
        <div
          style={{
            position: "fixed",
            top: `${panelTop}px`,
            left: `${panelLeft}px`,
            width: `${panelW}px`,
            height: `${panelH}px`,
            background: theme.colors.white,
            border: `1px solid ${theme.colors.border}`,
            borderRadius: theme.radius,
            boxShadow: "0 8px 28px rgba(0,0,0,0.18)",
            display: "flex",
            flexDirection: "column",
            padding: "18px 20px",
            zIndex: 1000,
            boxSizing: "border-box",
            userSelect: dragging ? "none" : "auto",
          }}
        >
          {/* Header — drag here to move the whole widget */}
          <div
            onPointerDown={(e) => startDrag(e)}
            title="Drag to move"
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "flex-start",
              marginBottom: "4px",
              cursor: dragging ? "grabbing" : "grab",
              touchAction: "none",
              userSelect: "none",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
              <div style={{
                width: "34px", height: "34px", borderRadius: "50%",
                background: theme.colors.gold, display: "flex", alignItems: "center",
                justifyContent: "center", flexShrink: 0,
              }}>
                <MessageIcon size={18} color={theme.colors.navy} />
              </div>
              <div>
                <h3 style={{ fontFamily: theme.font.display, fontSize: "16px", margin: 0, color: theme.colors.navy }}>
                  RoomGenie
                </h3>
                <div style={{ fontSize: "11px", color: theme.colors.textMuted, marginTop: "2px" }}>
                  AI Campus Space Assistant
                </div>
              </div>
            </div>
            <button
              onPointerDown={(e) => e.stopPropagation()}
              onClick={() => setOpen(false)}
              aria-label="Close chat"
              style={{
                background: "none", border: "none", cursor: "pointer",
                fontSize: "18px", lineHeight: 1, color: theme.colors.textMuted, padding: 0,
              }}
            >
              ×
            </button>
          </div>

          <div style={{
            flex: 1,
            minHeight: 0,
            overflowY: "auto",
            display: "flex",
            flexDirection: "column",
            gap: "10px",
            margin: "12px 0",
          }}>
            {messages.map((m) => (
              <div
                key={m.id}
                style={{
                  alignSelf: m.from === "user" ? "flex-end" : "flex-start",
                  maxWidth: "88%",
                  background: m.from === "user" ? theme.colors.navy : "#F2F2ED",
                  color: m.from === "user" ? theme.colors.white : theme.colors.textDark,
                  borderRadius: "10px",
                  padding: "10px 12px",
                  fontSize: "13px",
                  whiteSpace: "pre-line",
                  lineHeight: 1.5,
                }}
              >
                {m.text}
              </div>
            ))}
            {sending && (
              <div style={{ alignSelf: "flex-start", fontSize: "12px", color: theme.colors.textMuted, fontStyle: "italic" }}>
                RoomGenie is checking…
              </div>
            )}
            <div ref={endRef} />
          </div>

          <form onSubmit={handleSend} style={{ display: "flex", gap: "8px", flexShrink: 0 }}>
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask RoomGenie about rooms or events..."
              style={{ ...inputStyle, flex: 1 }}
            />
            <button
              type="submit"
              disabled={sending}
              style={{
                padding: "0 16px",
                borderRadius: "8px",
                border: "none",
                background: theme.colors.gold,
                color: theme.colors.navy,
                fontWeight: 700,
                fontSize: "13px",
                cursor: sending ? "not-allowed" : "pointer",
                opacity: sending ? 0.7 : 1,
              }}
            >
              Send
            </button>
          </form>
        </div>
      )}

      {showTooltip && !open && !dragging && (
        <div
          onClick={() => setOpen(true)}
          style={{
            position: "fixed",
            top: `${pos.y + 10}px`,
            ...(tooltipOnRight
              ? { left: `${pos.x + BTN_SIZE + 12}px` }
              : { right: `${viewport.w - pos.x + 12}px` }),
            background: theme.colors.white,
            color: theme.colors.navy,
            padding: "10px 16px",
            borderRadius: "18px",
            ...(tooltipOnRight ? { borderBottomLeftRadius: "4px" } : { borderBottomRightRadius: "4px" }),
            boxShadow: "0 6px 18px rgba(0,0,0,0.2)",
            fontSize: "13px",
            fontWeight: 600,
            fontFamily: theme.font.body,
            cursor: "pointer",
            zIndex: 1000,
            whiteSpace: "nowrap",
            animation: "roomgenie-bounce-in 0.3s ease-out",
          }}
        >
          May I help you! 👋
          <button
            onClick={(e) => { e.stopPropagation(); setShowTooltip(false); }}
            aria-label="Dismiss"
            style={{
              background: "none",
              border: "none",
              marginLeft: "8px",
              cursor: "pointer",
              color: theme.colors.textMuted,
              fontSize: "12px",
              lineHeight: 1,
              padding: 0,
            }}
          >
            ×
          </button>
        </div>
      )}

      <style>{`
        @keyframes roomgenie-bounce-in {
          0% { opacity: 0; transform: translateY(6px) scale(0.9); }
          100% { opacity: 1; transform: translateY(0) scale(1); }
        }
      `}</style>

      {/* Floating launcher button — drag it anywhere, tap it to open/close */}
      <button
        onPointerDown={(e) => startDrag(e, () => setOpen((o) => !o))}
        aria-label="Toggle RoomGenie chat"
        title="RoomGenie — AI Campus Space Assistant (drag to move)"
        style={{
          position: "fixed",
          top: `${pos.y}px`,
          left: `${pos.x}px`,
          width: `${BTN_SIZE}px`,
          height: `${BTN_SIZE}px`,
          borderRadius: "50%",
          border: "none",
          background: theme.colors.gold,
          color: theme.colors.navy,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          cursor: dragging ? "grabbing" : "grab",
          touchAction: "none",
          userSelect: "none",
          boxShadow: dragging ? "0 10px 24px rgba(0,0,0,0.35)" : "0 6px 16px rgba(0,0,0,0.25)",
          zIndex: 1001,
        }}
      >
        {open ? <span style={{ fontSize: "22px", lineHeight: 1 }}>×</span> : <MessageIcon size={26} color={theme.colors.navy} />}
      </button>
    </>
  );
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