import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import PatientJoin from "./pages/PatientJoin";
import PatientStatus from "./pages/PatientStatus";
import StaffPanel from "./pages/StaffPanel";
import AdminDashboard from "./pages/AdminDashboard";

function App() {
  return (
    <BrowserRouter>
      <Routes>
        {/* Patient routes */}
        <Route path="/queue/:venueId" element={<PatientJoin />} />
        <Route path="/status/:tokenId" element={<PatientStatus />} />

        {/* Staff route */}
        <Route path="/staff/:venueId" element={<StaffPanel />} />

        {/* Admin route */}
        <Route path="/admin" element={<AdminDashboard />} />

        {/* Default redirect */}
        <Route path="*" element={<Navigate to="/admin" />} />
      </Routes>
    </BrowserRouter>
  );
}

export default App;