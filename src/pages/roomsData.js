// roomsData.js
// Shared "get rooms, seeding the table the first time it's empty" logic.
// Used by Rooms.js, Home.js, and Insights.js so that whichever page the
// user opens first is the one that seeds the rooms table.
import { supabase } from "./supabase";

const ROOMS_TABLE = "rooms";

function seededRandom(seed) {
  let s = seed;
  return function () {
    s = (s * 9301 + 49297) % 233280;
    return s / 233280;
  };
}

// Bhagat Singh: random 70-75 | CV Raman Lab: flat 30
export function generateSeedRooms() {
  const rand = seededRandom(42);
  const amenityPool = ["Whiteboard", "Smart Board", "Workstations", "AC", "Sound System", "Wi-Fi", "Projector", "CCTV"];
  const statuses = ["Available", "Occupied", "Maintenance"];

  const bhagatSinghRooms = [301, 302, 303, 501, 502, 503, 504, 505, 506, 507, 508, 509, 510, 511, 512, 601, 602, 603, 604, 605, 606, 607, 608, 609, 610, 611, 612];
  const cvRamanRooms = [601, 602, 603, 604, 605, 606, 607, 608, 609, 610, 611, 702, 703, 704, 705, 706, 707, 708, 709, 710, 711];

  const floorFromNumber = (num) => {
    const floorDigit = Math.floor(num / 100);
    const suffix = floorDigit === 1 ? "st" : floorDigit === 2 ? "nd" : floorDigit === 3 ? "rd" : "th";
    return `${floorDigit}${suffix} Floor`;
  };

  const rooms = [];

  bhagatSinghRooms.forEach((num) => {
    rooms.push({
      name: `Bhagat Singh - ${num}`,
      type: "Classroom",
      block: `Bhagat Singh Building, ${floorFromNumber(num)}`,
      capacity: 70 + Math.floor(rand() * 6),
      status: statuses[Math.floor(rand() * statuses.length)],
      amenities: [...amenityPool].sort(() => rand() - 0.5).slice(0, 3),
    });
  });

  cvRamanRooms.forEach((num) => {
    rooms.push({
      name: `CV Raman Lab - ${num}`,
      type: "Lab",
      block: `CV Raman Lab Building, ${floorFromNumber(num)}`,
      capacity: 30,
      status: statuses[Math.floor(rand() * statuses.length)],
      amenities: [...amenityPool].sort(() => rand() - 0.5).slice(0, 3),
    });
  });

  const extraRooms = [
    { name: "Seminar Hall 1", type: "Seminar Hall", block: "Main Block, Ground Floor", capacity: 150 },
    { name: "Seminar Hall 2", type: "Seminar Hall", block: "Main Block, 1st Floor", capacity: 150 },
    { name: "Seminar Hall 3", type: "Seminar Hall", block: "Main Block, 1st Floor", capacity: 150 },
    { name: "Central Auditorium", type: "Auditorium", block: "Main Block, Ground Floor", capacity: 500 },
    { name: "Medical Auditorium", type: "Auditorium", block: "Medical Block, Ground Floor", capacity: 300 },
  ];

  extraRooms.forEach((room) => {
    rooms.push({
      name: room.name,
      type: room.type,
      block: room.block,
      capacity: room.capacity,
      status: statuses[Math.floor(rand() * statuses.length)],
      amenities: [...amenityPool].sort(() => rand() - 0.5).slice(0, 3),
    });
  });

  return rooms;
}

// Fetches rooms from Supabase. If the table is empty, seeds it first
// (safe even if two pages call this at nearly the same time).
export async function getOrSeedRooms() {
  const { data, error } = await supabase
    .from(ROOMS_TABLE)
    .select("*")
    .order("name", { ascending: true });

  if (error) throw error;

  if (data && data.length > 0) {
    return data;
  }

  // Table looks empty — seed it.
  const seedData = generateSeedRooms();
  const { data: inserted, error: insertError } = await supabase
    .from(ROOMS_TABLE)
    .insert(seedData)
    .select();

  if (insertError) {
    // Someone else may have seeded it in parallel (e.g. two tabs open at once).
    const { data: retryData, error: retryError } = await supabase
      .from(ROOMS_TABLE)
      .select("*")
      .order("name", { ascending: true });
    if (retryError) throw retryError;
    return retryData || [];
  }

  return inserted;
}