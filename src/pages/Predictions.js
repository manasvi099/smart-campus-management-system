// Predictions.js
import { useState, useEffect, useMemo } from "react";
import { theme, recommendationStyles, Badge } from "./theme";
import { SkeletonList } from "./Skeleton";
import { fetchAllRows } from "./supabase";
import { getOrSeedRooms } from "./roomsData";

const SORT_OPTIONS = [
  { value: "default", label: "Default order" },
  { value: "util-desc", label: "Utilization (High to Low)" },
  { value: "util-asc", label: "Utilization (Low to High)" },
];

// Minimum past bookings needed before we trust the trained model over the
// simple rule-based fallback. Below this, the regression is too noisy.
const MIN_TRAINING_SIZE = 8;

function todayStr() {
  return new Date().toISOString().slice(0, 10);
}

// ---------- Feature engineering ----------
function dayOfWeek(dateStr) {
  return new Date(dateStr + "T00:00:00").getDay(); // 0 = Sunday ... 6 = Saturday
}

function parseTimeToHour(timeStr) {
  const m = (timeStr || "").match(/(\d+):(\d+)\s*(AM|PM)/i);
  if (!m) return 12;
  let h = parseInt(m[1], 10);
  const isPM = /PM/i.test(m[3]);
  if (isPM && h !== 12) h += 12;
  if (!isPM && h === 12) h = 0;
  return h;
}

// Feature row: [bias, day-of-week, hour-of-day, room capacity]
function buildFeatureRow(dateStr, timeStr, capacity) {
  return [1, dayOfWeek(dateStr), parseTimeToHour(timeStr), capacity];
}

// ---------- Tiny linear algebra (no ML library needed for 4 features) ----------
function transpose(m) {
  return m[0].map((_, c) => m.map((row) => row[c]));
}

function matMultiply(a, b) {
  const result = [];
  for (let i = 0; i < a.length; i++) {
    const row = [];
    for (let j = 0; j < b[0].length; j++) {
      let sum = 0;
      for (let k = 0; k < b.length; k++) sum += a[i][k] * b[k][j];
      row.push(sum);
    }
    result.push(row);
  }
  return result;
}

// Gauss-Jordan inversion — matrix is tiny (4x4), so no need for a library.
function invert(matrix) {
  const n = matrix.length;
  const aug = matrix.map((row, i) => [
    ...row,
    ...Array.from({ length: n }, (_, j) => (i === j ? 1 : 0)),
  ]);

  for (let col = 0; col < n; col++) {
    let pivotRow = col;
    for (let row = col + 1; row < n; row++) {
      if (Math.abs(aug[row][col]) > Math.abs(aug[pivotRow][col])) pivotRow = row;
    }
    [aug[col], aug[pivotRow]] = [aug[pivotRow], aug[col]];

    const pivot = aug[col][col] || 1e-9;
    for (let j = 0; j < 2 * n; j++) aug[col][j] /= pivot;

    for (let row = 0; row < n; row++) {
      if (row === col) continue;
      const factor = aug[row][col];
      for (let j = 0; j < 2 * n; j++) aug[row][j] -= factor * aug[col][j];
    }
  }

  return aug.map((row) => row.slice(n));
}

// Ridge regression via the normal equation: w = (XtX + lambda*I)^-1 * Xt*y
// Ridge (rather than plain least squares) keeps the model stable even when
// the historical data is small or has near-duplicate rows.
function trainRidgeRegression(X, y, lambda = 2) {
  const Xt = transpose(X);
  const XtX = matMultiply(Xt, X);
  for (let i = 0; i < XtX.length; i++) XtX[i][i] += lambda;
  const XtXinv = invert(XtX);
  const Xty = matMultiply(Xt, y.map((v) => [v]));
  const w = matMultiply(XtXinv, Xty);
  return w.map((r) => r[0]);
}

function predict(weights, featureRow) {
  return featureRow.reduce((sum, x, i) => sum + x * weights[i], 0);
}

// Coefficient of determination — how well the model fits its own training
// data. Shown on the page so the prediction isn't a black box.
function rSquared(X, y, weights) {
  const preds = X.map((row) => predict(weights, row));
  const meanY = y.reduce((a, b) => a + b, 0) / y.length;
  const ssTot = y.reduce((s, v) => s + (v - meanY) ** 2, 0);
  const ssRes = y.reduce((s, v, i) => s + (v - preds[i]) ** 2, 0);
  return ssTot === 0 ? 1 : Math.max(0, 1 - ssRes / ssTot);
}

export default function PredictionsPage() {
  const [loading, setLoading] = useState(true);
  const [predictions, setPredictions] = useState([]);
  const [modelInfo, setModelInfo] = useState({ trained: false, trainingSize: 0, r2: 0 });
  const [sort, setSort] = useState("default");
  const [showTip, setShowTip] = useState(false);
  const [predictionsPage, setPredictionsPage] = useState(1);
  const PREDICTIONS_PAGE_SIZE = 6;

  useEffect(() => {
    const loadPredictions = async () => {
      try {
        const [rooms, { data: bookings, error: bookingsError }] =
          await Promise.all([
            getOrSeedRooms(),
            fetchAllRows("bookings"),
          ]);

        if (bookingsError) throw bookingsError;

        const capacityByName = {};
        (rooms || []).forEach((r) => {
          capacityByName[(r.name || "").trim()] = r.capacity;
        });

        const today = todayStr();
        const allBookings = (bookings || [])
          .map((b) => {
            const capacity = capacityByName[(b.room || "").trim()];
            if (!capacity) return null;
            return { ...b, capacity };
          })
          .filter((b) => b !== null);

        // Past bookings train the model.
        const pastBookings = allBookings.filter((b) => b.date < today);

        let weights = null;
        let r2 = 0;
        const trained = pastBookings.length >= MIN_TRAINING_SIZE;

        if (trained) {
          const X = pastBookings.map((b) => buildFeatureRow(b.date, b.time, b.capacity));
          const y = pastBookings.map((b) => b.attendees);
          weights = trainRidgeRegression(X, y);
          r2 = rSquared(X, y, weights);
        }

        setModelInfo({ trained, trainingSize: pastBookings.length, r2: Math.round(r2 * 100) });

        // Every booking gets a card again (same total count as before) —
        // past bookings show their real recorded attendance, upcoming
        // bookings get the AI-forecasted attendance from the model.
        const computed = allBookings.map((b) => {
          const isForecast = b.date >= today;
          const bookedEstimate = b.attendees;

          let predictedAttendance = bookedEstimate;
          if (isForecast && trained) {
            const row = buildFeatureRow(b.date, b.time, b.capacity);
            predictedAttendance = Math.max(1, Math.min(b.capacity, Math.round(predict(weights, row))));
          }

          const utilization = Math.min(100, Math.round((predictedAttendance / b.capacity) * 100));

          let recommendation = "Good fit";
          if (utilization < 30) recommendation = "Consider a smaller room";
          else if (utilization > 90) recommendation = "Consider a larger room";

          return {
            id: b.id,
            room: b.room,
            slot: b.time,
            date: b.date,
            capacity: b.capacity,
            isForecast,
            bookedEstimate,
            predictedAttendance,
            utilization,
            recommendation,
          };
        });

        setPredictions(computed);
      } catch (err) {
        console.error("Predictions load error:", err);
        setPredictions([]);
      } finally {
        setLoading(false);
      }
    };

    loadPredictions();
  }, []);

  const sorted = useMemo(() => {
    const list = [...predictions];
    if (sort === "util-desc") return list.sort((a, b) => b.utilization - a.utilization);
    if (sort === "util-asc") return list.sort((a, b) => a.utilization - b.utilization);
    return list;
  }, [predictions, sort]);

  useEffect(() => {
    setPredictionsPage(1);
  }, [sort]);

  return (
    <div style={{ fontFamily: theme.font.body, color: theme.colors.textDark }}>
      <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "6px" }}>
        <h1 style={{ fontFamily: theme.font.display, fontSize: "32px", margin: 0 }}>
          AI Predictions
        </h1>
        <span
          onMouseEnter={() => setShowTip(true)}
          onMouseLeave={() => setShowTip(false)}
          style={{
            position: "relative", width: "20px", height: "20px", borderRadius: "50%",
            border: `1px solid ${theme.colors.textMuted}`, color: theme.colors.textMuted,
            fontSize: "12px", display: "flex", alignItems: "center", justifyContent: "center",
            cursor: "help",
          }}
        >
          ?
          {showTip && (
            <span style={{
              position: "absolute", top: "26px", left: 0, width: "280px",
              background: theme.colors.navy, color: theme.colors.white, fontSize: "12px",
              padding: "10px 12px", borderRadius: "8px", zIndex: 10, fontWeight: 400,
              lineHeight: 1.4,
            }}>
              A ridge-regression model is trained on past bookings (room, day of
              week, time slot, capacity → actual attendance) and used to
              forecast turnout for upcoming bookings.
            </span>
          )}
        </span>
      </div>
      <p style={{ color: theme.colors.textMuted, marginBottom: "10px" }}>
        Get AI-driven recommendations on room utilization. ({sorted.length} predictions)
      </p>

      <div style={{
        display: "inline-flex", alignItems: "center", gap: "10px",
        background: modelInfo.trained ? theme.colors.navy : theme.colors.cream,
        color: modelInfo.trained ? theme.colors.white : theme.colors.textMuted,
        borderRadius: "8px", padding: "8px 14px", fontSize: "12px", marginBottom: "20px",
      }}>
        {modelInfo.trained ? (
          <>
            🧠 Model trained on <strong>{modelInfo.trainingSize}</strong> past bookings
            &nbsp;•&nbsp; Fit (R²): <strong>{modelInfo.r2}%</strong>
            {modelInfo.r2 < 20 && (
              <span style={{ opacity: 0.85 }}>
                &nbsp;•&nbsp; limited historical pattern yet — predictions will sharpen as more real bookings come in
              </span>
            )}
          </>
        ) : (
          <>
            Not enough past bookings yet ({modelInfo.trainingSize}/{MIN_TRAINING_SIZE}) to
            train the model — showing booked estimates until more history builds up.
          </>
        )}
      </div>

      <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: "16px" }}>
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

      {loading ? (
        <SkeletonList count={5} />
      ) : sorted.length === 0 ? (
        <div style={{
          textAlign: "center", padding: "60px 20px", color: theme.colors.textMuted,
          background: theme.colors.white, border: `1px dashed ${theme.colors.border}`, borderRadius: theme.radius,
        }}>
          No predictions yet — add some bookings to generate predictions.
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
          {sorted
            .slice((predictionsPage - 1) * PREDICTIONS_PAGE_SIZE, predictionsPage * PREDICTIONS_PAGE_SIZE)
            .map((p) => {
            const r = recommendationStyles[p.recommendation];
            const diff = p.predictedAttendance - p.bookedEstimate;
            return (
              <div
                key={p.id}
                style={{
                  background: theme.colors.white,
                  border: `1px solid ${theme.colors.border}`,
                  borderLeft: `4px solid ${r.color}`,
                  borderRadius: theme.radius,
                  padding: "20px 24px",
                  boxShadow: theme.shadow,
                }}
              >
                <div style={{ fontFamily: theme.font.display, fontSize: "18px", fontWeight: 700, marginBottom: "8px" }}>
                  {p.room} — {p.slot} Slot ({p.date})
                  {!p.isForecast && (
                    <span style={{
                      marginLeft: "10px", fontSize: "10px", fontWeight: 700, verticalAlign: "middle",
                      color: theme.colors.textMuted, border: `1px solid ${theme.colors.border}`,
                      borderRadius: "5px", padding: "2px 6px",
                    }}>
                      PAST
                    </span>
                  )}
                </div>
                {p.isForecast ? (
                  <>
                    <div style={{ fontSize: "14px", marginBottom: "4px" }}>
                      Booked estimate: {p.bookedEstimate}
                    </div>
                    <div style={{ fontSize: "14px", marginBottom: "4px" }}>
                      AI-predicted attendance: <strong>{p.predictedAttendance}</strong> / {p.capacity} seats
                      {modelInfo.trained && diff !== 0 && (
                        <span style={{ color: theme.colors.textMuted, fontSize: "12px" }}>
                          {" "}({diff > 0 ? "+" : ""}{diff} vs. booked estimate)
                        </span>
                      )}
                    </div>
                  </>
                ) : (
                  <div style={{ fontSize: "14px", marginBottom: "4px" }}>
                    Actual attendance: <strong>{p.bookedEstimate}</strong> / {p.capacity} seats
                  </div>
                )}
                <div style={{ fontSize: "14px", marginBottom: "10px" }}>
                  Predicted utilization: {p.utilization}%
                </div>
                <Badge label={p.recommendation} styleMap={recommendationStyles} />
              </div>
            );
          })}
        </div>
      )}

      {!loading && sorted.length > PREDICTIONS_PAGE_SIZE && (
        <div style={{ display: "flex", justifyContent: "center", alignItems: "center", gap: "14px", marginTop: "20px" }}>
          <button
            onClick={() => setPredictionsPage((p) => Math.max(1, p - 1))}
            disabled={predictionsPage === 1}
            style={{
              padding: "8px 16px", borderRadius: "8px", border: `1px solid ${theme.colors.border}`,
              background: predictionsPage === 1 ? theme.colors.cream : theme.colors.white,
              color: predictionsPage === 1 ? theme.colors.textMuted : theme.colors.navy,
              cursor: predictionsPage === 1 ? "default" : "pointer", fontSize: "13px", fontWeight: 600,
            }}
          >
            ← Previous
          </button>
          <span style={{ fontSize: "13px", color: theme.colors.textMuted }}>
            Page {predictionsPage} of {Math.ceil(sorted.length / PREDICTIONS_PAGE_SIZE)}
          </span>
          <button
            onClick={() =>
              setPredictionsPage((p) => Math.min(Math.ceil(sorted.length / PREDICTIONS_PAGE_SIZE), p + 1))
            }
            disabled={predictionsPage >= Math.ceil(sorted.length / PREDICTIONS_PAGE_SIZE)}
            style={{
              padding: "8px 16px", borderRadius: "8px", border: `1px solid ${theme.colors.border}`,
              background: predictionsPage >= Math.ceil(sorted.length / PREDICTIONS_PAGE_SIZE) ? theme.colors.cream : theme.colors.white,
              color: predictionsPage >= Math.ceil(sorted.length / PREDICTIONS_PAGE_SIZE) ? theme.colors.textMuted : theme.colors.navy,
              cursor: predictionsPage >= Math.ceil(sorted.length / PREDICTIONS_PAGE_SIZE) ? "default" : "pointer",
              fontSize: "13px", fontWeight: 600,
            }}
          >
            Next →
          </button>
        </div>
      )}
    </div>
  );
}