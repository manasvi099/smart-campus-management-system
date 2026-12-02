// Rooms.js
import { useState, useEffect, useMemo } from "react";
import { theme, statusStyles, Badge } from "./theme";
import { SkeletonList } from "./Skeleton";
import { getOrSeedRooms, generateSeedRooms } from "./roomsData";
import { supabase } from "./supabase";

const ROOMS_TABLE = "rooms";

const STATUS_OPTIONS = ["All", "Available", "Occupied", "Maintenance"];
const TYPE_OPTIONS = ["All", "Classroom", "Lab", "Seminar Hall", "Auditorium"];
const SORT_OPTIONS = [
  { value: "name", label: "Name (A–Z)" },
  { value: "capacity-desc", label: "Capacity (High to Low)" },
  { value: "capacity-asc", label: "Capacity (Low to High)" },
];

export default function RoomsResourcesPage() {
  const [rooms, setRooms] = useState([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("All");
  const [type, setType] = useState("All");
  const [sort, setSort] = useState("name");
  const [selected, setSelected] = useState(null);
  const [showAddModal, setShowAddModal] = useState(false);
  const [addError, setAddError] = useState(null);
  const [roomsPage, setRoomsPage] = useState(1);
  const ROOMS_PAGE_SIZE = 6;

  useEffect(() => {
    const loadRooms = async () => {
      try {
        const data = await getOrSeedRooms();
        setRooms(data);
      } catch (err) {
        console.error("Supabase rooms load error:", err);
        setRooms(generateSeedRooms());
      } finally {
        setLoading(false);
      }
    };

    loadRooms();
  }, []);

  const updateRoomStatus = async (room, newStatus) => {
    try {
      const { data, error } = await supabase
        .from(ROOMS_TABLE)
        .update({ status: newStatus })
        .eq("id", room.id)
        .select();

      if (error) throw error;
      setRooms((prev) => prev.map((r) => (r.id === room.id ? data[0] : r)));
      setSelected(data[0]);
    } catch (err) {
      console.error("Supabase room status update error:", err);
    }
  };

  // Admin action: add a brand-new room/resource to the shared inventory.
  const addRoom = async (newRoom) => {
    setAddError(null);
    try {
      const { data, error } = await supabase
        .from(ROOMS_TABLE)
        .insert([{ ...newRoom, status: "Available" }])
        .select();

      if (error) throw error;
      setRooms((prev) => [...prev, data[0]].sort((a, b) => a.name.localeCompare(b.name)));
      setShowAddModal(false);
    } catch (err) {
      console.error("Supabase add room error:", err);
      setAddError(err.message || "Could not add room — please try again.");
    }
  };

  // Admin action: permanently remove a room/resource from the inventory.
  const deleteRoom = async (room) => {
    try {
      const { error } = await supabase.from(ROOMS_TABLE).delete().eq("id", room.id);
      if (error) throw error;
      setRooms((prev) => prev.filter((r) => r.id !== room.id));
      setSelected(null);
    } catch (err) {
      console.error("Supabase delete room error:", err);
    }
  };

  const filtered = useMemo(() => {
    let list = rooms.filter((r) => {
      const matchesQuery =
        r.name.toLowerCase().includes(query.toLowerCase()) ||
        r.block.toLowerCase().includes(query.toLowerCase());
      const matchesStatus = status === "All" || r.status === status;
      const matchesType = type === "All" || r.type === type;
      return matchesQuery && matchesStatus && matchesType;
    });

    if (sort === "name") list = list.sort((a, b) => a.name.localeCompare(b.name));
    if (sort === "capacity-desc") list = list.sort((a, b) => b.capacity - a.capacity);
    if (sort === "capacity-asc") list = list.sort((a, b) => a.capacity - b.capacity);

    return list;
  }, [rooms, query, status, type, sort]);

  useEffect(() => {
    setRoomsPage(1);
  }, [query, status, type, sort]);

  return (
    <div style={{ fontFamily: theme.font.body, color: theme.colors.textDark }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: "12px", marginBottom: "22px" }}>
        <div>
          <h1 style={{ fontFamily: theme.font.display, fontSize: "32px", marginBottom: "6px" }}>
            Rooms & Resources
          </h1>
          <p style={{ color: theme.colors.textMuted, margin: 0 }}>
            Track classrooms, labs, and equipment across campus. ({filtered.length} of {rooms.length} shown)
          </p>
        </div>
        <button
          onClick={() => setShowAddModal(true)}
          style={{
            padding: "10px 18px", borderRadius: "999px", border: "none",
            background: theme.colors.navy, color: theme.colors.white,
            fontWeight: 700, fontSize: "14px", cursor: "pointer", whiteSpace: "nowrap",
          }}
        >
          + Add Room
        </button>
      </div>

      <input
        type="text"
        placeholder="Search by room name or building..."
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        style={{
          width: "100%",
          padding: "12px 16px",
          borderRadius: "8px",
          border: `1px solid ${theme.colors.border}`,
          fontSize: "14px",
          marginBottom: "16px",
          boxSizing: "border-box",
        }}
      />

      <div style={{ display: "flex", gap: "20px", marginBottom: "20px", flexWrap: "wrap" }}>
        <ChipGroup label="Status" options={STATUS_OPTIONS} value={status} onChange={setStatus} />
        <ChipGroup label="Type" options={TYPE_OPTIONS} value={type} onChange={setType} />
        <div>
          <div style={{ fontSize: "12px", fontWeight: 600, marginBottom: "6px", color: theme.colors.textMuted }}>
            Sort by
          </div>
          <select
            value={sort}
            onChange={(e) => setSort(e.target.value)}
            style={{ padding: "8px 12px", borderRadius: "8px", border: `1px solid ${theme.colors.border}`, fontSize: "13px" }}
          >
            {SORT_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>{o.label}</option>
            ))}
          </select>
        </div>
      </div>

      {loading ? (
        <SkeletonList count={5} />
      ) : filtered.length === 0 ? (
        <div style={{
          textAlign: "center", padding: "60px 20px", color: theme.colors.textMuted,
          background: theme.colors.white, border: `1px dashed ${theme.colors.border}`, borderRadius: theme.radius,
        }}>
          No rooms match your filters. Try adjusting search or filters.
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
          {filtered
            .slice((roomsPage - 1) * ROOMS_PAGE_SIZE, roomsPage * ROOMS_PAGE_SIZE)
            .map((room) => {
            const s = statusStyles[room.status];
            return (
              <div
                key={room.id}
                onClick={() => setSelected(room)}
                className="sc-room-card"
                style={{
                  background: theme.colors.white,
                  border: `1px solid ${theme.colors.border}`,
                  borderLeft: `4px solid ${s.color}`,
                  borderRadius: theme.radius,
                  padding: "20px 24px",
                  boxShadow: theme.shadow,
                  cursor: "pointer",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "flex-start",
                  flexWrap: "wrap",
                  gap: "10px",
                }}
              >
                <div style={{ flex: "1 1 220px", minWidth: 0 }}>
                  <div style={{ fontFamily: theme.font.display, fontSize: "18px", fontWeight: 700, marginBottom: "6px" }}>
                    {room.name}
                  </div>
                  <div style={{ color: theme.colors.textMuted, fontSize: "14px", marginBottom: "10px" }}>
                    {room.type} • {room.block} · Capacity: {room.capacity} people
                  </div>
                  <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                    {(room.amenities || []).map((a) => (
                      <span key={a} style={{
                        background: theme.colors.cream, fontSize: "12px", padding: "4px 10px",
                        borderRadius: "6px", color: theme.colors.textDark,
                      }}>{a}</span>
                    ))}
                  </div>
                </div>
                <Badge label={room.status} styleMap={statusStyles} />
              </div>
            );
          })}
        </div>
      )}

      {!loading && filtered.length > ROOMS_PAGE_SIZE && (
        <div style={{ display: "flex", justifyContent: "center", alignItems: "center", gap: "14px", marginTop: "20px" }}>
          <button
            onClick={() => setRoomsPage((p) => Math.max(1, p - 1))}
            disabled={roomsPage === 1}
            style={{
              padding: "8px 16px", borderRadius: "8px", border: `1px solid ${theme.colors.border}`,
              background: roomsPage === 1 ? theme.colors.cream : theme.colors.white,
              color: roomsPage === 1 ? theme.colors.textMuted : theme.colors.navy,
              cursor: roomsPage === 1 ? "default" : "pointer", fontSize: "13px", fontWeight: 600,
            }}
          >
            ← Previous
          </button>
          <span style={{ fontSize: "13px", color: theme.colors.textMuted }}>
            Page {roomsPage} of {Math.ceil(filtered.length / ROOMS_PAGE_SIZE)}
          </span>
          <button
            onClick={() =>
              setRoomsPage((p) => Math.min(Math.ceil(filtered.length / ROOMS_PAGE_SIZE), p + 1))
            }
            disabled={roomsPage >= Math.ceil(filtered.length / ROOMS_PAGE_SIZE)}
            style={{
              padding: "8px 16px", borderRadius: "8px", border: `1px solid ${theme.colors.border}`,
              background: roomsPage >= Math.ceil(filtered.length / ROOMS_PAGE_SIZE) ? theme.colors.cream : theme.colors.white,
              color: roomsPage >= Math.ceil(filtered.length / ROOMS_PAGE_SIZE) ? theme.colors.textMuted : theme.colors.navy,
              cursor: roomsPage >= Math.ceil(filtered.length / ROOMS_PAGE_SIZE) ? "default" : "pointer",
              fontSize: "13px", fontWeight: 600,
            }}
          >
            Next →
          </button>
        </div>
      )}

      <style>{`
        @media (max-width: 768px) {
          .sc-room-card { padding: 14px 16px !important; }
        }
        @media (max-width: 480px) {
          .sc-room-card { flex-direction: column !important; align-items: flex-start !important; }
        }
      `}</style>

      {selected && (
        <RoomDetailModal
          room={selected}
          onClose={() => setSelected(null)}
          onStatusChange={updateRoomStatus}
          onDelete={deleteRoom}
        />
      )}

      {showAddModal && (
        <AddRoomModal
          onClose={() => { setShowAddModal(false); setAddError(null); }}
          onAdd={addRoom}
          error={addError}
        />
      )}
    </div>
  );
}

function ChipGroup({ label, options, value, onChange }) {
  return (
    <div>
      <div style={{ fontSize: "12px", fontWeight: 600, marginBottom: "6px", color: theme.colors.textMuted }}>
        {label}
      </div>
      <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
        {options.map((opt) => (
          <button
            key={opt}
            onClick={() => onChange(opt)}
            style={{
              padding: "6px 14px",
              borderRadius: "999px",
              border: `1px solid ${value === opt ? theme.colors.navy : theme.colors.border}`,
              background: value === opt ? theme.colors.navy : theme.colors.white,
              color: value === opt ? theme.colors.white : theme.colors.textDark,
              fontSize: "13px",
              cursor: "pointer",
            }}
          >
            {opt}
          </button>
        ))}
      </div>
    </div>
  );
}

function RoomDetailModal({ room, onClose, onStatusChange, onDelete }) {
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  return (
    <div
      onClick={onClose}
      style={{
        position: "fixed", inset: 0, background: "rgba(15,27,61,0.5)",
        display: "flex", alignItems: "center", justifyContent: "center", zIndex: 100,
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          background: theme.colors.white, borderRadius: theme.radius, padding: "28px",
          width: "420px", maxWidth: "90vw", maxHeight: "85vh", overflowY: "auto",
          boxSizing: "border-box",
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: "12px" }}>
          <h2 style={{ fontFamily: theme.font.display, fontSize: "24px", margin: 0 }}>{room.name}</h2>
          <Badge label={room.status} styleMap={statusStyles} />
        </div>
        <p style={{ color: theme.colors.textMuted, marginBottom: "16px" }}>
          {room.type} • {room.block}
        </p>
        <p style={{ marginBottom: "16px" }}><strong>Capacity:</strong> {room.capacity} people</p>
        <div style={{ marginBottom: "20px" }}>
          <strong>Amenities</strong>
          <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", marginTop: "8px" }}>
            {(room.amenities || []).map((a) => (
              <span key={a} style={{ background: theme.colors.cream, fontSize: "13px", padding: "5px 12px", borderRadius: "6px" }}>
                {a}
              </span>
            ))}
          </div>
        </div>

        <div style={{ marginBottom: "20px" }}>
          <strong>Change status</strong>
          <div style={{ display: "flex", gap: "8px", marginTop: "8px", flexWrap: "wrap" }}>
            {["Available", "Occupied", "Maintenance"].map((s) => (
              <button
                key={s}
                onClick={() => onStatusChange(room, s)}
                disabled={room.status === s}
                style={{
                  padding: "6px 14px",
                  borderRadius: "999px",
                  border: `1px solid ${theme.colors.border}`,
                  background: room.status === s ? theme.colors.cream : theme.colors.white,
                  color: theme.colors.textDark,
                  fontSize: "13px",
                  cursor: room.status === s ? "default" : "pointer",
                  opacity: room.status === s ? 0.6 : 1,
                }}
              >
                {s}
              </button>
            ))}
          </div>
        </div>

        {confirmingDelete ? (
          <div style={{ marginBottom: "12px", background: theme.colors.dangerBg, padding: "14px", borderRadius: "8px" }}>
            <p style={{ margin: "0 0 10px", fontSize: "13px", color: theme.colors.textDark }}>
              Permanently delete <strong>{room.name}</strong>? This can't be undone.
            </p>
            <div style={{ display: "flex", gap: "8px" }}>
              <button
                onClick={() => onDelete(room)}
                style={{ flex: 1, padding: "8px", borderRadius: "8px", border: "none", background: theme.colors.danger, color: theme.colors.white, fontWeight: 700, cursor: "pointer" }}
              >
                Yes, delete
              </button>
              <button
                onClick={() => setConfirmingDelete(false)}
                style={{ flex: 1, padding: "8px", borderRadius: "8px", border: `1px solid ${theme.colors.border}`, background: theme.colors.white, cursor: "pointer" }}
              >
                Cancel
              </button>
            </div>
          </div>
        ) : (
          <div style={{ display: "flex", gap: "10px" }}>
            <button
              onClick={onClose}
              style={{
                flex: 1, padding: "10px", borderRadius: "8px", border: "none",
                background: theme.colors.gold, color: theme.colors.navy, fontWeight: 700, cursor: "pointer",
              }}
            >
              Close
            </button>
            <button
              onClick={() => setConfirmingDelete(true)}
              style={{
                padding: "10px 16px", borderRadius: "8px", border: `1px solid ${theme.colors.danger}`,
                background: theme.colors.white, color: theme.colors.danger, fontWeight: 700, cursor: "pointer",
              }}
            >
              Delete Room
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

function AddRoomModal({ onClose, onAdd, error }) {
  const [form, setForm] = useState({
    name: "", type: "Classroom", block: "", capacity: "", amenities: "",
  });
  const [submitting, setSubmitting] = useState(false);

  const update = (field) => (e) => setForm((f) => ({ ...f, [field]: e.target.value }));

  const handleSubmit = async () => {
    if (!form.name.trim() || !form.block.trim() || !form.capacity) return;
    setSubmitting(true);
    await onAdd({
      name: form.name.trim(),
      type: form.type,
      block: form.block.trim(),
      capacity: parseInt(form.capacity, 10),
      amenities: form.amenities.split(",").map((a) => a.trim()).filter(Boolean),
    });
    setSubmitting(false);
  };

  const inputStyle = {
    width: "100%", padding: "10px 12px", borderRadius: "8px",
    border: `1px solid ${theme.colors.border}`, fontSize: "14px",
    marginBottom: "14px", boxSizing: "border-box",
  };

  return (
    <div
      onClick={onClose}
      style={{
        position: "fixed", inset: 0, background: "rgba(15,27,61,0.5)",
        display: "flex", alignItems: "center", justifyContent: "center", zIndex: 100,
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="sc-add-room-modal"
        style={{
          background: theme.colors.white, borderRadius: theme.radius, padding: "28px",
          width: "440px", maxWidth: "90vw", maxHeight: "85vh", overflowY: "auto",
          boxSizing: "border-box",
        }}
      >
        <h2 style={{ fontFamily: theme.font.display, fontSize: "22px", margin: "0 0 16px" }}>
          Add New Room / Resource
        </h2>
        <style>{`
          @media (max-width: 480px) {
            .sc-add-room-modal { padding: 18px !important; width: 94vw !important; max-height: 90vh !important; }
          }
        `}</style>

        {error && (
          <p style={{ background: theme.colors.dangerBg, color: theme.colors.danger, padding: "10px 12px", borderRadius: "8px", fontSize: "13px", marginBottom: "14px" }}>
            {error}
          </p>
        )}

        <label style={{ fontSize: "12px", fontWeight: 600, color: theme.colors.textMuted }}>Room name</label>
        <input style={inputStyle} value={form.name} onChange={update("name")} placeholder="e.g. Seminar Hall 4" />

        <label style={{ fontSize: "12px", fontWeight: 600, color: theme.colors.textMuted }}>Type</label>
        <select style={inputStyle} value={form.type} onChange={update("type")}>
          {TYPE_OPTIONS.filter((t) => t !== "All").map((t) => (
            <option key={t} value={t}>{t}</option>
          ))}
        </select>

        <label style={{ fontSize: "12px", fontWeight: 600, color: theme.colors.textMuted }}>Block / Location</label>
        <input style={inputStyle} value={form.block} onChange={update("block")} placeholder="e.g. Main Block, 2nd Floor" />

        <label style={{ fontSize: "12px", fontWeight: 600, color: theme.colors.textMuted }}>Capacity</label>
        <input style={inputStyle} type="number" min="1" value={form.capacity} onChange={update("capacity")} placeholder="e.g. 60" />

        <label style={{ fontSize: "12px", fontWeight: 600, color: theme.colors.textMuted }}>Amenities (comma-separated)</label>
        <input style={inputStyle} value={form.amenities} onChange={update("amenities")} placeholder="Projector, AC, Wi-Fi" />

        <div style={{ display: "flex", gap: "10px", marginTop: "6px" }}>
          <button
            onClick={handleSubmit}
            disabled={submitting || !form.name.trim() || !form.block.trim() || !form.capacity}
            style={{
              flex: 1, padding: "10px", borderRadius: "8px", border: "none",
              background: theme.colors.navy, color: theme.colors.white, fontWeight: 700,
              cursor: submitting ? "default" : "pointer", opacity: submitting ? 0.7 : 1,
            }}
          >
            {submitting ? "Adding…" : "Add Room"}
          </button>
          <button
            onClick={onClose}
            style={{ flex: 1, padding: "10px", borderRadius: "8px", border: `1px solid ${theme.colors.border}`, background: theme.colors.white, cursor: "pointer" }}
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}