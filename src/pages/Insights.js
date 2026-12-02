// Insights.js
import { useMemo, useState, useEffect } from "react";
import { theme } from "./theme";
import { fetchAllRows } from "./supabase";
import { getOrSeedRooms } from "./roomsData";
import * as XLSX from "xlsx";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";

const PAGE_SIZE = 3;

function todayStr() {
  return new Date().toISOString().slice(0, 10);
}

function mostBookedRoom(bookings) {
  const counts = {};
  bookings.forEach((b) => { counts[b.room] = (counts[b.room] || 0) + 1; });
  let best = null, bestCount = 0;
  Object.entries(counts).forEach(([room, count]) => {
    if (count > bestCount) { best = room; bestCount = count; }
  });
  return { room: best, count: bestCount };
}

function PieChart({ percentUsed, size = 150 }) {
  const stroke = 20;
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const usedLength = (percentUsed / 100) * circumference;

  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
      <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke={theme.colors.border} strokeWidth={stroke} />
      <circle
        cx={size / 2} cy={size / 2} r={radius}
        fill="none" stroke={theme.colors.warning} strokeWidth={stroke}
        strokeDasharray={`${usedLength} ${circumference - usedLength}`}
        strokeLinecap="round"
        transform={`rotate(-90 ${size / 2} ${size / 2})`}
      />
      <text x="50%" y="47%" textAnchor="middle" dominantBaseline="middle"
        style={{ fontFamily: theme.font.display, fontSize: "26px", fontWeight: 700, fill: theme.colors.navy }}>
        {percentUsed}%
      </text>
      <text x="50%" y="63%" textAnchor="middle" dominantBaseline="middle" style={{ fontSize: "10px", fill: theme.colors.textMuted }}>
        used
      </text>
    </svg>
  );
}

function BarChart({ data }) {
  const max = Math.max(...data.map((d) => d.value), 1);
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
      {data.map((d) => (
        <div key={d.label}>
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: "12px", marginBottom: "4px" }}>
            <span>{d.label}</span>
            <span style={{ fontWeight: 700, color: d.color }}>{d.value}</span>
          </div>
          <div style={{ background: theme.colors.border, borderRadius: "6px", height: "10px", overflow: "hidden" }}>
            <div style={{ width: `${(d.value / max) * 100}%`, height: "100%", background: d.color, borderRadius: "6px", transition: "width 0.3s" }} />
          </div>
        </div>
      ))}
    </div>
  );
}

export default function InsightsPage() {
  const [loading, setLoading] = useState(true);
  const [rooms, setRooms] = useState([]);
  const [bookings, setBookings] = useState([]);

  useEffect(() => {
    const load = async () => {
      try {
        const [roomsData, { data: bookingsData, error: bookingsError }] =
          await Promise.all([
            getOrSeedRooms(),
            fetchAllRows("bookings"),
          ]);

        if (bookingsError) throw bookingsError;

        setRooms(roomsData || []);
        setBookings(bookingsData || []);
      } catch (err) {
        console.error("Insights load error:", err);
      } finally {
        setLoading(false);
      }
    };

    load();
  }, []);

  const roomNames = useMemo(() => rooms.map((r) => r.name), [rooms]);

  const capacityByName = useMemo(() => {
    const map = {};
    rooms.forEach((r) => { map[(r.name || "").trim()] = r.capacity; });
    return map;
  }, [rooms]);

  // Attach real capacity + utilization to every real booking.
  const enrichedBookings = useMemo(() => {
    return bookings
      .map((b) => {
        const capacity = capacityByName[(b.room || "").trim()];
        if (!capacity) return null;
        const utilization = Math.min(100, Math.round((b.attendees / capacity) * 100));
        return { ...b, capacity, utilization };
      })
      .filter((b) => b !== null);
  }, [bookings, capacityByName]);

  const roomUtilization = useMemo(() => {
    const map = {};
    enrichedBookings.forEach((b) => {
      if (!map[b.room]) map[b.room] = [];
      map[b.room].push(b.utilization);
    });
    return roomNames.filter((name) => map[name]).map((name) => ({
      name,
      utilization: Math.round(map[name].reduce((a, b) => a + b, 0) / map[name].length),
    }));
  }, [enrichedBookings, roomNames]);

  const today = todayStr();
  const PAST = useMemo(() => enrichedBookings.filter((b) => b.date < today), [enrichedBookings, today]);
  const TODAY_BOOKINGS = useMemo(() => enrichedBookings.filter((b) => b.date === today), [enrichedBookings, today]);
  const UPCOMING = useMemo(() => enrichedBookings.filter((b) => b.date > today), [enrichedBookings, today]);

  const summary = useMemo(() => {
    const totalRooms = roomNames.length;
    const usedRoomsCount = roomUtilization.length;
    const unusedRoomsCount = totalRooms - usedRoomsCount;
    const percentUsed = totalRooms ? Math.round((usedRoomsCount / totalRooms) * 100) : 0;
    const percentUnused = 100 - percentUsed;
    const avgUtilization = Math.round(
      roomUtilization.reduce((sum, r) => sum + r.utilization, 0) / (roomUtilization.length || 1)
    );
    const top = mostBookedRoom(enrichedBookings);
    return {
      totalRooms, usedRoomsCount, unusedRoomsCount, percentUsed, percentUnused,
      avgUtilization, totalBookings: enrichedBookings.length, mostBooked: top,
    };
  }, [roomNames, roomUtilization, enrichedBookings]);

  // ---------- Export handlers ----------
  const exportToExcel = () => {
    const summarySheet = XLSX.utils.json_to_sheet([
      { Metric: "Total Rooms", Value: summary.totalRooms },
      { Metric: "Rooms Used", Value: `${summary.percentUsed}% (${summary.usedRoomsCount})` },
      { Metric: "Rooms Never Used", Value: `${summary.percentUnused}% (${summary.unusedRoomsCount})` },
      { Metric: "Avg Utilization", Value: `${summary.avgUtilization}%` },
      { Metric: "Total Bookings", Value: summary.totalBookings },
      { Metric: "Most Booked Room", Value: summary.mostBooked.room || "—" },
    ]);

    const utilizationSheet = XLSX.utils.json_to_sheet(
      roomUtilization.map((r) => ({ Room: r.name, "Utilization %": r.utilization }))
    );

    const bookingsSheet = XLSX.utils.json_to_sheet(
      enrichedBookings.map((b) => ({
        Room: b.room,
        Date: b.date,
        Time: b.time,
        Purpose: b.purpose,
        Faculty: b.faculty || "",
        Attendees: b.attendees,
        Capacity: b.capacity,
        "Utilization %": b.utilization,
      }))
    );

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, summarySheet, "Summary");
    XLSX.utils.book_append_sheet(wb, utilizationSheet, "Room Utilization");
    XLSX.utils.book_append_sheet(wb, bookingsSheet, "Bookings");
    XLSX.writeFile(wb, `smart-campus-insights-${todayStr()}.xlsx`);
  };

  const exportToPDF = () => {
    const doc = new jsPDF();
    doc.setFontSize(16);
    doc.text("Smart Campus — Room Usage Insights", 14, 18);
    doc.setFontSize(10);
    doc.text(`Generated: ${todayStr()}`, 14, 25);

    autoTable(doc, {
      startY: 32,
      head: [["Metric", "Value"]],
      body: [
        ["Total Rooms", summary.totalRooms],
        ["Rooms Used", `${summary.percentUsed}% (${summary.usedRoomsCount})`],
        ["Rooms Never Used", `${summary.percentUnused}% (${summary.unusedRoomsCount})`],
        ["Avg Utilization", `${summary.avgUtilization}%`],
        ["Total Bookings", summary.totalBookings],
        ["Most Booked Room", summary.mostBooked.room || "—"],
      ],
      theme: "striped",
      headStyles: { fillColor: [13, 40, 66] },
    });

    autoTable(doc, {
      startY: doc.lastAutoTable.finalY + 10,
      head: [["Room", "Utilization %"]],
      body: roomUtilization.map((r) => [r.name, `${r.utilization}%`]),
      theme: "striped",
      headStyles: { fillColor: [13, 40, 66] },
    });

    doc.save(`smart-campus-insights-${todayStr()}.pdf`);
  };

  // NOTE on order: the grid below uses 3 columns. With 6 cards laid out
  // left-to-right, top-to-bottom, the 6th card lands directly under the 3rd
  // card. So "Total Bookings" is placed 6th here specifically so it sits
  // right underneath "Avg. Utilization" (3rd) — matching the layout you
  // wanted, instead of its old spot next to "Rooms Never Used".
  const statCards = [
    { label: "Rooms Used", value: `${summary.percentUsed}%`, sub: `${summary.usedRoomsCount} of ${summary.totalRooms}` },
    { label: "Rooms Never Used", value: `${summary.percentUnused}%`, sub: `${summary.unusedRoomsCount} of ${summary.totalRooms}` },
    { label: "Avg. Utilization", value: `${summary.avgUtilization}%`, sub: "across used rooms" },
    { label: "Most Booked Room", value: summary.mostBooked.room?.split(" - ")[0] || "—", sub: `${summary.mostBooked.count} bookings` },
    { label: "Upcoming Bookings", value: `${UPCOMING.length}`, sub: "scheduled ahead" },
    { label: "Total Bookings", value: `${summary.totalBookings}`, sub: "logged in cloud" },
  ];

  const leastUsedRooms = useMemo(() => [...roomUtilization].sort((a, b) => a.utilization - b.utilization), [roomUtilization]);
  const [leastUsedPage, setLeastUsedPage] = useState(0);
  const leastUsedPageCount = Math.max(1, Math.ceil(leastUsedRooms.length / PAGE_SIZE));
  const leastUsedPageItems = leastUsedRooms.slice(leastUsedPage * PAGE_SIZE, leastUsedPage * PAGE_SIZE + PAGE_SIZE);

  const [statusTab, setStatusTab] = useState("past");
  const [statusPage, setStatusPage] = useState(0);

  const statusTabs = [
    { key: "past", label: "Past Bookings", data: PAST, color: theme.colors.navy },
    { key: "today", label: "Today", data: TODAY_BOOKINGS, color: theme.colors.warning },
    { key: "upcoming", label: "Upcoming", data: UPCOMING, color: "#0F3D3E" },
  ];
  const activeStatusData = statusTabs.find((t) => t.key === statusTab).data;
  const statusPageCount = Math.max(1, Math.ceil(activeStatusData.length / PAGE_SIZE));
  const statusPageItems = activeStatusData.slice(statusPage * PAGE_SIZE, statusPage * PAGE_SIZE + PAGE_SIZE);

  if (loading) {
    return (
      <div style={{ fontFamily: theme.font.body, color: theme.colors.textMuted }}>
        Loading insights...
      </div>
    );
  }

  return (
    <div style={{ fontFamily: theme.font.body, color: theme.colors.textDark }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: "12px" }}>
        <div>
          <h1 style={{ fontFamily: theme.font.display, fontSize: "32px", marginBottom: "6px" }}>
            Room Usage Insights
          </h1>
          <p style={{ color: theme.colors.textMuted, marginBottom: "24px" }}>
            Out of {summary.totalRooms} total rooms, see what percentage has been used and what percentage has not.
          </p>
        </div>
        <div style={{ display: "flex", gap: "10px" }}>
          <button
            onClick={exportToExcel}
            style={{
              background: theme.colors.white, border: `1px solid ${theme.colors.border}`,
              color: theme.colors.navy, borderRadius: "8px", padding: "10px 16px",
              fontSize: "13px", fontWeight: 600, cursor: "pointer",
            }}
          >
            Export Excel
          </button>
          <button
            onClick={exportToPDF}
            style={{
              background: theme.colors.gold, border: "none",
              color: theme.colors.navy, borderRadius: "8px", padding: "10px 16px",
              fontSize: "13px", fontWeight: 700, cursor: "pointer",
            }}
          >
            Export PDF
          </button>
        </div>
      </div>

      <div className="sc-stat-grid" style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: "14px", marginTop: "28px", marginBottom: "10px" }}>
        {statCards.map((c) => (
          <div key={c.label} className="sc-stat-card" style={{ background: theme.colors.navy, color: theme.colors.white, borderRadius: theme.radius, padding: "16px 18px" }}>
            <div className="sc-stat-value" style={{ fontFamily: theme.font.display, fontSize: "24px", fontWeight: 700, color: theme.colors.warning }}>
              {c.value}
            </div>
            <div className="sc-stat-label" style={{ fontSize: "12px", opacity: 0.9, marginTop: "4px" }}>{c.label}</div>
            <div className="sc-stat-sub" style={{ fontSize: "11px", opacity: 0.65, marginTop: "2px" }}>{c.sub}</div>
          </div>
        ))}
      </div>
      <style>{`
        @media (max-width: 768px) {
          .sc-stat-grid { grid-template-columns: repeat(2, 1fr) !important; gap: 10px !important; }
          .sc-stat-card { padding: 12px 14px !important; }
          .sc-stat-value { font-size: 18px !important; }
          .sc-stat-label { font-size: 11px !important; }
          .sc-stat-sub { font-size: 10px !important; }
        }
        @media (max-width: 420px) {
          .sc-stat-grid { grid-template-columns: repeat(1, 1fr) !important; }
        }
        @media (max-width: 768px) {
          .sc-two-col { grid-template-columns: 1fr !important; }
          .sc-three-col { grid-template-columns: 1fr !important; }
        }
      `}</style>

      <div className="sc-two-col" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "20px", margin: "32px 0 36px" }}>
        <div style={{ background: theme.colors.white, border: `1px solid ${theme.colors.border}`, borderRadius: theme.radius, padding: "20px", boxShadow: theme.shadow, display: "flex", alignItems: "center", gap: "20px" }}>
          <PieChart percentUsed={summary.percentUsed} />
          <div>
            <h3 style={{ fontFamily: theme.font.display, fontSize: "15px", marginBottom: "6px" }}>
              Rooms Used vs Never Used
            </h3>
            <div style={{ fontSize: "12px", color: theme.colors.textMuted, marginBottom: "4px" }}>
              <span style={{ color: theme.colors.warning, fontWeight: 700 }}>■</span> Used — {summary.usedRoomsCount} rooms
            </div>
            <div style={{ fontSize: "12px", color: theme.colors.textMuted }}>
              <span style={{ color: theme.colors.border, fontWeight: 700 }}>■</span> Never used — {summary.unusedRoomsCount} rooms
            </div>
          </div>
        </div>

        <div style={{ background: theme.colors.white, border: `1px solid ${theme.colors.border}`, borderRadius: theme.radius, padding: "20px", boxShadow: theme.shadow }}>
          <h3 style={{ fontFamily: theme.font.display, fontSize: "15px", marginBottom: "14px" }}>
            Booking Timeline Breakdown
          </h3>
          <BarChart data={[
            { label: "Past", value: PAST.length, color: theme.colors.navy },
            { label: "Today", value: TODAY_BOOKINGS.length, color: theme.colors.warning },
            { label: "Upcoming", value: UPCOMING.length, color: "#0F3D3E" },
          ]} />
        </div>
      </div>

      <div style={{ marginBottom: "40px" }}>
        <h2 style={{ fontFamily: theme.font.display, fontSize: "20px", marginBottom: "6px" }}>
          Booking Timeline Overview
        </h2>
        <p style={{ fontSize: "13px", color: theme.colors.textMuted, marginBottom: "18px" }}>
          A university-wide view of which classroom bookings are past, happening today, or upcoming.
        </p>

        <div className="sc-three-col" style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: "16px", marginBottom: "20px" }}>
          {statusTabs.map((tab) => (
            <button
              key={tab.key}
              onClick={() => { setStatusTab(tab.key); setStatusPage(0); }}
              style={{
                cursor: "pointer",
                textAlign: "left",
                border: statusTab === tab.key ? `2px solid ${tab.color}` : `1px solid ${theme.colors.border}`,
                background: statusTab === tab.key ? theme.colors.navy : theme.colors.white,
                color: statusTab === tab.key ? theme.colors.white : theme.colors.textDark,
                borderRadius: theme.radius,
                padding: "16px 18px",
              }}
            >
              <div style={{ fontFamily: theme.font.display, fontSize: "22px", fontWeight: 700, color: statusTab === tab.key ? theme.colors.warning : tab.color }}>
                {tab.data.length}
              </div>
              <div style={{ fontSize: "12px", marginTop: "4px", opacity: 0.9 }}>
                {tab.label}
              </div>
            </button>
          ))}
        </div>

        {statusPageItems.length === 0 ? (
          <div style={{ background: theme.colors.white, border: `1px solid ${theme.colors.border}`, borderRadius: "8px", padding: "18px", fontSize: "14px", color: theme.colors.textMuted }}>
            No classrooms found in this category.
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
            {statusPageItems.map((b) => (
              <div key={b.id} style={{
                display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px",
                background: theme.colors.white, border: `1px solid ${theme.colors.border}`,
                borderLeft: `4px solid ${statusTabs.find((t) => t.key === statusTab).color}`,
                borderRadius: "8px", padding: "12px 16px",
              }}>
                <div>
                  <div style={{ fontWeight: 600, fontSize: "14px" }}>{b.room}</div>
                  <div style={{ fontSize: "12px", color: theme.colors.textMuted }}>
                    {b.date} • {b.time} • {b.purpose}
                  </div>
                </div>
                <div style={{ fontSize: "12px", color: theme.colors.textMuted }}>
                  {b.attendees} / {b.capacity} seats
                </div>
              </div>
            ))}
          </div>
        )}

        {statusPageCount > 1 && (
          <Pager page={statusPage} pageCount={statusPageCount}
            onPrev={() => setStatusPage(Math.max(0, statusPage - 1))}
            onNext={() => setStatusPage(Math.min(statusPageCount - 1, statusPage + 1))}
          />
        )}
      </div>

      <h2 style={{ fontFamily: theme.font.display, fontSize: "20px", marginBottom: "6px" }}>
        Least Used Rooms
      </h2>
      <p style={{ fontSize: "13px", color: theme.colors.textMuted, marginBottom: "18px" }}>
        All rooms across campus, sorted from lowest to highest utilization.
      </p>

      <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
        {leastUsedPageItems.map((r) => (
          <InsightRow key={r.name} name={r.name} value={`${r.utilization}% used`} color={theme.colors.warning} />
        ))}
      </div>

      {leastUsedPageCount > 1 && (
        <Pager page={leastUsedPage} pageCount={leastUsedPageCount}
          onPrev={() => setLeastUsedPage(Math.max(0, leastUsedPage - 1))}
          onNext={() => setLeastUsedPage(Math.min(leastUsedPageCount - 1, leastUsedPage + 1))}
        />
      )}
    </div>
  );
}

function Pager({ page, pageCount, onPrev, onNext }) {
  return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "flex-end", gap: "10px", margin: "10px 0 12px" }}>
      <button onClick={onPrev} disabled={page === 0} style={{
        padding: "6px 14px", borderRadius: "6px", border: `1px solid ${theme.colors.border}`,
        background: page === 0 ? theme.colors.border : theme.colors.white,
        cursor: page === 0 ? "not-allowed" : "pointer", fontSize: "13px",
      }}>
        Previous
      </button>
      <span style={{ fontSize: "13px", color: theme.colors.textMuted }}>
        Page {page + 1} of {pageCount}
      </span>
      <button onClick={onNext} disabled={page === pageCount - 1} style={{
        padding: "6px 14px", borderRadius: "6px", border: `1px solid ${theme.colors.border}`,
        background: page === pageCount - 1 ? theme.colors.border : theme.colors.white,
        cursor: page === pageCount - 1 ? "not-allowed" : "pointer", fontSize: "13px",
      }}>
        Next
      </button>
    </div>
  );
}

function InsightRow({ name, value, color }) {
  return (
    <div style={{
      display: "flex", justifyContent: "space-between", alignItems: "center",
      background: theme.colors.white, border: `1px solid ${theme.colors.border}`,
      borderLeft: `4px solid ${color}`, borderRadius: "8px", padding: "12px 16px",
    }}>
      <span style={{ fontSize: "14px", fontWeight: 600 }}>{name}</span>
      <span style={{ fontSize: "13px", color }}>{value}</span>
    </div>
  );
}