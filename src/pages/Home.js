// Home.js
import { useState, useEffect } from "react";
import { fetchAllRows } from "./supabase";
import { getOrSeedRooms } from "./roomsData";

function AnimatedNumber({ target, suffix = "" }) {
  const [value, setValue] = useState(0);
  useEffect(() => {
    let current = 0;
    const step = Math.ceil(target / 30) || 1;
    const timer = setInterval(() => {
      current += step;
      if (current >= target) {
        current = target;
        clearInterval(timer);
      }
      setValue(current);
    }, 30);
    return () => clearInterval(timer);
  }, [target]);
  return <>{value}{suffix}</>;
}

function Home() {
  const [loading, setLoading] = useState(true);
  const [debugError, setDebugError] = useState(null);
  const [roomsTracked, setRoomsTracked] = useState(0);
  const [predictionsGenerated, setPredictionsGenerated] = useState(0);
  const [avgUtilization, setAvgUtilization] = useState(0);
  const [activity, setActivity] = useState([]);
  const [activityPage, setActivityPage] = useState(1);
  const ACTIVITY_PAGE_SIZE = 5;

  useEffect(() => {
    const loadDashboard = async () => {
      try {
        const [roomList, bookingsRes] = await Promise.all([
          getOrSeedRooms(),
          fetchAllRows("bookings"),
        ]);

        if (bookingsRes.error) throw new Error("Bookings fetch: " + bookingsRes.error.message);

        const bookingList = bookingsRes.data || [];

        setRoomsTracked(roomList.length);
        setPredictionsGenerated(bookingList.length);

        const capacityByName = {};
        roomList.forEach((r) => {
          capacityByName[(r.name || "").trim()] = r.capacity;
        });

        const utilizations = bookingList
          .map((b) => {
            const capacity = capacityByName[(b.room || "").trim()];
            if (!capacity) return null;
            return Math.min(100, (b.attendees / capacity) * 100);
          })
          .filter((v) => v !== null);

        const avg = utilizations.length
          ? Math.round(utilizations.reduce((a, b) => a + b, 0) / utilizations.length)
          : 0;
        setAvgUtilization(avg);

        const sortedBookings = [...bookingList].sort((a, b) => (b.id || 0) - (a.id || 0));
        const recent = sortedBookings.slice(0, 50).map((b, i) => ({
          id: b.id || i,
          text: `${b.room} booked by ${b.faculty} — ${b.purpose}`,
          time: `${b.date}, ${b.time}`,
        }));
        setActivity(recent);
      } catch (err) {
        console.error("Home dashboard load error:", err);
        setDebugError(err.message);
      } finally {
        setLoading(false);
      }
    };

    loadDashboard();
  }, []);

  return (
    <div>
      <div className="hero">
        <span className="eyebrow">Campus Operations Dashboard</span>
        <h1>Smart Campus Cloud Management Platform</h1>
        <p>A single dashboard to track rooms, manage bookings, and let AI tell you where your campus space is being wasted.</p>
      </div>

      {debugError && (
        <div style={{ background: "#fee", border: "1px solid #f99", padding: "12px 16px", borderRadius: "8px", marginBottom: "20px", color: "#900", fontSize: "13px" }}>
          Debug error: {debugError}
        </div>
      )}

      <div className="stat-grid">
        <div className="stat-box">
          <div className="number"><AnimatedNumber target={roomsTracked} /></div>
          <div className="label">Rooms tracked</div>
        </div>
        <div className="stat-box">
          <div className="number"><AnimatedNumber target={predictionsGenerated} /></div>
          <div className="label">AI predictions generated</div>
        </div>
        <div className="stat-box">
          <div className="number"><AnimatedNumber target={avgUtilization} suffix="%" /></div>
          <div className="label">Avg. room utilization</div>
        </div>
      </div>

      <h3 style={{ marginTop: "40px" }}>Recent Activity</h3>
      {loading ? (
        <p style={{ color: "#8891A5" }}>Loading activity...</p>
      ) : activity.length === 0 ? (
        <p style={{ color: "#8891A5" }}>No bookings yet — book a room to see activity here.</p>
      ) : (
        <>
          <div style={{ display: "flex", flexDirection: "column", gap: "12px", marginTop: "16px" }}>
            {activity
              .slice((activityPage - 1) * ACTIVITY_PAGE_SIZE, activityPage * ACTIVITY_PAGE_SIZE)
              .map((a) => (
                <div
                  key={a.id}
                  style={{
                    background: "#fff",
                    border: "1px solid #E3E1DA",
                    borderLeft: "4px solid #C9A24B",
                    borderRadius: "10px",
                    padding: "14px 18px",
                    boxShadow: "0 1px 3px rgba(0,0,0,0.06)",
                  }}
                >
                  <p style={{ margin: 0, fontSize: "14px" }}>{a.text}</p>
                  <p style={{ margin: "4px 0 0", fontSize: "12px", color: "#8891A5" }}>{a.time}</p>
                </div>
              ))}
          </div>

          {activity.length > ACTIVITY_PAGE_SIZE && (
            <div style={{ display: "flex", justifyContent: "center", alignItems: "center", gap: "14px", marginTop: "18px" }}>
              <button
                onClick={() => setActivityPage((p) => Math.max(1, p - 1))}
                disabled={activityPage === 1}
                style={{
                  padding: "8px 16px", borderRadius: "8px", border: "1px solid #E3E1DA",
                  background: activityPage === 1 ? "#F2F0EA" : "#fff",
                  color: activityPage === 1 ? "#B7B2A6" : "#1E2A47",
                  cursor: activityPage === 1 ? "default" : "pointer", fontSize: "13px", fontWeight: 600,
                }}
              >
                ← Previous
              </button>
              <span style={{ fontSize: "13px", color: "#8891A5" }}>
                Page {activityPage} of {Math.ceil(activity.length / ACTIVITY_PAGE_SIZE)}
              </span>
              <button
                onClick={() =>
                  setActivityPage((p) =>
                    Math.min(Math.ceil(activity.length / ACTIVITY_PAGE_SIZE), p + 1)
                  )
                }
                disabled={activityPage >= Math.ceil(activity.length / ACTIVITY_PAGE_SIZE)}
                style={{
                  padding: "8px 16px", borderRadius: "8px", border: "1px solid #E3E1DA",
                  background: activityPage >= Math.ceil(activity.length / ACTIVITY_PAGE_SIZE) ? "#F2F0EA" : "#fff",
                  color: activityPage >= Math.ceil(activity.length / ACTIVITY_PAGE_SIZE) ? "#B7B2A6" : "#1E2A47",
                  cursor: activityPage >= Math.ceil(activity.length / ACTIVITY_PAGE_SIZE) ? "default" : "pointer",
                  fontSize: "13px", fontWeight: 600,
                }}
              >
                Next →
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}

export default Home;