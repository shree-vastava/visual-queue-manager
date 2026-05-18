import { useState, useEffect } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { listServiceTypes, joinQueue } from "../types/api";
import type { ServiceType } from "../types";

export default function PatientJoin() {
  const { venueId } = useParams<{ venueId: string }>();
  const navigate = useNavigate();

  const [serviceTypes, setServiceTypes] = useState<ServiceType[]>([]);
  const [selectedType, setSelectedType] = useState<string>("");
  const [phone, setPhone] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!venueId) return;
    listServiceTypes(venueId)
      .then(setServiceTypes)
      .catch(() => setError("Unable to load services. Please try again."));
  }, [venueId]);

  const handleJoin = async () => {
    if (!venueId || !selectedType) return;

    setLoading(true);
    setError("");

    try {
      const token = await joinQueue(venueId, {
        service_type_id: selectedType,
        phone_number: phone || undefined,
      });
      navigate(`/status/${token.id}`);
    } catch {
      setError("Failed to join queue. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-blue-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-lg w-full max-w-md p-6">
        {/* Header */}
        <div className="text-center mb-6">
          <div className="text-4xl mb-2">🏥</div>
          <h1 className="text-2xl font-bold text-gray-800">Hospital Queue</h1>
          <p className="text-gray-500 mt-1">Select a service to join the queue</p>
        </div>

        {/* Service Type Selection */}
        <div className="space-y-3 mb-6">
          {serviceTypes.map((st) => (
            <button
              key={st.id}
              onClick={() => setSelectedType(st.id)}
              className={`w-full text-left p-4 rounded-xl border-2 transition-all ${
                selectedType === st.id
                  ? "border-blue-500 bg-blue-50"
                  : "border-gray-200 hover:border-gray-300"
              }`}
            >
              <div className="font-semibold text-gray-800">{st.name}</div>
              <div className="text-sm text-gray-500 mt-1">
                ~{st.avg_service_time} min • {st.waiting_count} waiting
              </div>
            </button>
          ))}

          {serviceTypes.length === 0 && !error && (
            <div className="text-center text-gray-400 py-8">Loading services...</div>
          )}
        </div>

        {/* Phone Number (optional) */}
        <div className="mb-6">
          <label className="block text-sm font-medium text-gray-600 mb-1">
            Phone number (optional)
          </label>
          <input
            type="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="For queue notifications"
            className="w-full px-4 py-3 rounded-xl border border-gray-200 focus:border-blue-500 focus:ring-1 focus:ring-blue-500 outline-none"
          />
        </div>

        {/* Error */}
        {error && (
          <div className="text-red-500 text-sm text-center mb-4">{error}</div>
        )}

        {/* Join Button */}
        <button
          onClick={handleJoin}
          disabled={!selectedType || loading}
          className="w-full py-4 rounded-xl text-white font-semibold text-lg bg-blue-600 hover:bg-blue-700 disabled:bg-gray-300 disabled:cursor-not-allowed transition-colors"
        >
          {loading ? "Joining..." : "Join Queue"}
        </button>
      </div>
    </div>
  );
}