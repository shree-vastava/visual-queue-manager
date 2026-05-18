import { useState, useEffect } from "react";
import { useParams } from "react-router-dom";
import {
  getQueueStatus,
  updateCounter,
  callNext,
  startServing,
  completeService,
  markNoShow,
} from "../types/api";
import type { Counter, Token, QueueStatus } from "../types";
import { CounterStatus, TokenStatus } from "../types";

export default function StaffPanel() {
  const { venueId } = useParams<{ venueId: string }>();

  const [queueStatus, setQueueStatus] = useState<QueueStatus | null>(null);
  const [selectedCounter, setSelectedCounter] = useState<Counter | null>(null);
  const [currentToken, setCurrentToken] = useState<Token | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const fetchStatus = async () => {
    if (!venueId) return;
    try {
      const data: QueueStatus = await getQueueStatus(venueId);
      setQueueStatus(data);

      // Refresh selected counter state
      if (selectedCounter) {
        const updated = data.counters.find((c) => c.id === selectedCounter.id);
        if (updated) setSelectedCounter(updated);
      }
    } catch {
      setError("Unable to load queue status.");
    }
  };

  useEffect(() => {
    fetchStatus();
    const interval = setInterval(fetchStatus, 5000);
    return () => clearInterval(interval);
  }, [venueId]);

  const handleActivate = async (counter: Counter) => {
    try {
      const updated = await updateCounter(counter.id, {
        status: CounterStatus.ACTIVE,
      });
      setSelectedCounter(updated);
      fetchStatus();
    } catch {
      setError("Failed to activate counter.");
    }
  };

  const handleDeactivate = async () => {
    if (!selectedCounter) return;
    try {
      const updated = await updateCounter(selectedCounter.id, {
        status: CounterStatus.INACTIVE,
      });
      setSelectedCounter(updated);
      setCurrentToken(null);
      fetchStatus();
    } catch {
      setError("Failed to deactivate counter.");
    }
  };

  const handleBreak = async () => {
    if (!selectedCounter) return;
    try {
      const updated = await updateCounter(selectedCounter.id, {
        status: CounterStatus.BREAK,
      });
      setSelectedCounter(updated);
      fetchStatus();
    } catch {
      setError("Failed to set break.");
    }
  };

  const handleCallNext = async () => {
    if (!selectedCounter) return;
    setLoading(true);
    try {
      const token = await callNext(selectedCounter.id);
      setCurrentToken(token);
      fetchStatus();
    } catch {
      setError("No patients waiting in queue.");
    } finally {
      setLoading(false);
    }
  };

  const handleStartServing = async () => {
    if (!selectedCounter) return;
    setLoading(true);
    try {
      const token = await startServing(selectedCounter.id);
      setCurrentToken(token);
      fetchStatus();
    } catch {
      setError("Failed to start serving.");
    } finally {
      setLoading(false);
    }
  };

  const handleComplete = async () => {
    if (!selectedCounter) return;
    setLoading(true);
    try {
      const token = await completeService(selectedCounter.id);
      setCurrentToken(token);
      // Clear after a moment so staff sees "Completed" briefly
      setTimeout(() => setCurrentToken(null), 1500);
      fetchStatus();
    } catch {
      setError("Failed to complete service.");
    } finally {
      setLoading(false);
    }
  };

  const handleNoShow = async () => {
    if (!selectedCounter) return;
    setLoading(true);
    try {
      const token = await markNoShow(selectedCounter.id);
      setCurrentToken(token);
      setTimeout(() => setCurrentToken(null), 1500);
      fetchStatus();
    } catch {
      setError("Failed to mark no-show.");
    } finally {
      setLoading(false);
    }
  };

  // ──────────────── Counter Selection View ────────────────

  if (!selectedCounter || selectedCounter.status === CounterStatus.INACTIVE) {
    return (
      <div className="min-h-screen bg-gray-50 p-6">
        <div className="max-w-lg mx-auto">
          <h1 className="text-2xl font-bold text-gray-800 mb-1">Staff Panel</h1>
          <p className="text-gray-500 mb-6">Select your counter to begin</p>

          {error && (
            <div className="text-red-500 text-sm mb-4">{error}</div>
          )}

          <div className="space-y-3">
            {queueStatus?.counters.map((counter) => (
              <div
                key={counter.id}
                className="bg-white rounded-xl p-4 shadow-sm flex items-center justify-between"
              >
                <div>
                  <div className="font-semibold text-gray-800">
                    Counter {counter.number}
                  </div>
                  <div className="text-sm text-gray-500">
                    {counter.status === CounterStatus.ACTIVE
                      ? "🟢 Active"
                      : counter.status === CounterStatus.BREAK
                      ? "🟡 On Break"
                      : "⚪ Inactive"}
                    {counter.current_token_number &&
                      ` • Serving ${counter.current_token_number}`}
                  </div>
                </div>
                {counter.status === CounterStatus.INACTIVE && (
                  <button
                    onClick={() => handleActivate(counter)}
                    className="px-4 py-2 bg-blue-600 text-white rounded-lg text-sm font-semibold hover:bg-blue-700"
                  >
                    Activate
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  // ──────────────── Active Counter View ────────────────

  const waitingCount =
    queueStatus?.service_types.find(
      (st) => st.id === selectedCounter.service_type_id
    )?.waiting_count ?? queueStatus?.venue.waiting_count ?? 0;

  return (
    <div className="min-h-screen bg-gray-50 p-6">
      <div className="max-w-lg mx-auto">
        {/* Header */}
        <div className="flex items-center justify-between mb-6">
          <div>
            <h1 className="text-2xl font-bold text-gray-800">
              Counter {selectedCounter.number}
            </h1>
            <div className="text-sm text-gray-500">
              {waitingCount} patients waiting
            </div>
          </div>
          <div className="flex gap-2">
            <button
              onClick={handleBreak}
              className="px-3 py-2 bg-yellow-100 text-yellow-700 rounded-lg text-sm font-semibold hover:bg-yellow-200"
            >
              Break
            </button>
            <button
              onClick={handleDeactivate}
              className="px-3 py-2 bg-red-100 text-red-600 rounded-lg text-sm font-semibold hover:bg-red-200"
            >
              Close
            </button>
          </div>
        </div>

        {error && (
          <div className="text-red-500 text-sm mb-4">{error}</div>
        )}

        {/* Current Token */}
        {currentToken ? (
          <div className="bg-white rounded-2xl shadow-sm p-6 mb-6">
            <div className="text-center mb-4">
              <div className="text-sm text-gray-500">Now Serving</div>
              <div className="text-5xl font-bold text-blue-600 mt-1">
                {currentToken.token_number}
              </div>
              <div className="text-gray-500 mt-1">
                {currentToken.service_type_name}
              </div>
            </div>

            {/* Status Badge */}
            <div className="flex justify-center mb-6">
              <span
                className={`px-3 py-1 rounded-full text-sm font-semibold ${
                  currentToken.status === TokenStatus.CALLED
                    ? "bg-yellow-100 text-yellow-700"
                    : currentToken.status === TokenStatus.SERVING
                    ? "bg-green-100 text-green-700"
                    : currentToken.status === TokenStatus.COMPLETED
                    ? "bg-gray-100 text-gray-600"
                    : "bg-red-100 text-red-600"
                }`}
              >
                {currentToken.status === TokenStatus.CALLED && "📢 Called — Waiting for patient"}
                {currentToken.status === TokenStatus.SERVING && "🩺 Serving"}
                {currentToken.status === TokenStatus.COMPLETED && "✅ Completed"}
                {currentToken.status === TokenStatus.NO_SHOW && "⚠️ No Show"}
              </span>
            </div>

            {/* Action Buttons */}
            <div className="space-y-3">
              {currentToken.status === TokenStatus.CALLED && (
                <>
                  <button
                    onClick={handleStartServing}
                    disabled={loading}
                    className="w-full py-3 bg-green-600 text-white rounded-xl font-semibold hover:bg-green-700 disabled:bg-gray-300"
                  >
                    Patient Arrived — Start Serving
                  </button>
                  <button
                    onClick={handleNoShow}
                    disabled={loading}
                    className="w-full py-3 border-2 border-red-200 text-red-500 rounded-xl font-semibold hover:bg-red-50"
                  >
                    No Show — Skip
                  </button>
                </>
              )}
              {currentToken.status === TokenStatus.SERVING && (
                <button
                  onClick={handleComplete}
                  disabled={loading}
                  className="w-full py-3 bg-blue-600 text-white rounded-xl font-semibold hover:bg-blue-700 disabled:bg-gray-300"
                >
                  Complete Service
                </button>
              )}
            </div>
          </div>
        ) : (
          /* No Current Token — Call Next */
          <div className="bg-white rounded-2xl shadow-sm p-6 mb-6 text-center">
            <div className="text-gray-400 text-lg mb-4">No patient at counter</div>
            <button
              onClick={handleCallNext}
              disabled={loading || waitingCount === 0}
              className="w-full py-4 bg-blue-600 text-white rounded-xl font-semibold text-lg hover:bg-blue-700 disabled:bg-gray-300 disabled:cursor-not-allowed"
            >
              {loading
                ? "Calling..."
                : waitingCount === 0
                ? "Queue Empty"
                : `Call Next Patient (${waitingCount} waiting)`}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}