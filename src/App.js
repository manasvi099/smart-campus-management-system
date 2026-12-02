// App.js
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import "./App.css";
import Sidebar from "./pages/Sidebar";
import Topbar from "./pages/Topbar";
import HomePage from "./pages/Home";
import RoomsResourcesPage from "./pages/Rooms";
import BookingsPage from "./pages/Bookings";
import PredictionsPage from "./pages/Predictions";
import InsightsPage from "./pages/Insights";
import NotFoundPage from "./pages/NotFound";
import Login from "./pages/Login";
import RoomGenieWidget from "./pages/RoomGenie";
import CheckInPage from "./pages/CheckIn";
import ScanPage from "./pages/Scan";
import { AuthProvider, useAuth } from "./pages/AuthContext";

function ProtectedLayout({ children, superAdminOnly = false }) {
  const { session, profile, profileLoading } = useAuth();

  if (session === undefined || (session && profileLoading)) {
    return <div style={{ padding: "40px", fontFamily: "sans-serif" }}>Loading...</div>;
  }

  if (session === null) {
    return <Navigate to="/login" replace />;
  }

  // Regular users can't reach super-admin-only pages even by typing the URL.
  if (superAdminOnly && profile?.role !== "super_admin") {
    return <Navigate to="/bookings" replace />;
  }

  return (
    <div style={{ display: "flex" }}>
      <Sidebar />
      <div style={{ flex: 1, display: "flex", flexDirection: "column", minHeight: "100vh" }}>
        <Topbar />
        <main
          style={{
            flex: 1,
            padding: "32px",
            background: "#f5f2ea",
            boxSizing: "border-box",
          }}
        >
          {children}
        </main>
      </div>
      <RoomGenieWidget />
    </div>
  );
}

function AppRoutes() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      {/* Public — no login needed. Opens when someone scans a booking's QR code. */}
      <Route path="/checkin/:id" element={<CheckInPage />} />
      <Route path="/" element={<ProtectedLayout><HomePage /></ProtectedLayout>} />
      <Route path="/rooms" element={<ProtectedLayout superAdminOnly><RoomsResourcesPage /></ProtectedLayout>} />
      <Route path="/bookings" element={<ProtectedLayout><BookingsPage /></ProtectedLayout>} />
      <Route path="/predictions" element={<ProtectedLayout><PredictionsPage /></ProtectedLayout>} />
      <Route path="/scan" element={<ProtectedLayout><ScanPage /></ProtectedLayout>} />
      <Route path="/insights" element={<ProtectedLayout superAdminOnly><InsightsPage /></ProtectedLayout>} />
      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  );
}

function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <AppRoutes />
      </AuthProvider>
    </BrowserRouter>
  );
}

export default App;