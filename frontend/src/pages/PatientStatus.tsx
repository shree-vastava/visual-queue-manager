import { useState, useEffect } from "react";
import { useParams } from "react-router-dom";
import { getTokenStatus, cancelToken } from "../types/api";
import type { Token } from "../types";
import { TokenStatus } from "../types";

export default function PatientStatus() {
  const { tokenId } = useParams<{ tokenId: string }>();

  const [token, setToken] = useState<Token | null>(null);
  const [error, setError] = useState("");

  const fetchStatus = async () => {
    if (!tokenId) return;
    try {
      const data = await getTokenStatus(tokenId);
      setToken(data);
    } catch {
      setError("Unable to fetch status.");
    }
  };

  useEffect(() => {
    fetchStatus();
    const interval = setInterval(fetchStatus, 5000); // poll every 5 seconds
    return () => clearInterval(interval);
  }, [tokenId]);

  const handleCancel = async () => {
    if (!tokenId) return;
    try {
      const data = await cancelToken(tokenId);
      setToken(data);
    } catch {
      setError("Failed to cancel token.");
    }
  };

  if (error) {
    return (
      <div className="min-h-screen bg-blue-50 flex items-center justify-center p-4">
        <div className="text-red-500 text-center">{error}</div>
      </div>
    );
  }

  if (!token) {
    return (
      <div className="min-h-screen bg-blue-50 flex items-center justify-center p-4">
        <div className="text-gray-400">Loading...</div>
      </div>
    );
  }

  const isActive = token.status === TokenStatus.WAITING || token.status === TokenStatus.CALLED;
  const isCalled = token.status === TokenStatus.CALLED;
  const isServing = token.status === TokenStatus.SERVING;
  const isDone = token.status === TokenStatus.COMPLETED;
  const isCancelled = token.status === TokenStatus.CANCELLED;
  const isNoShow = token.status === TokenStatus.NO_SHOW;

  return (
    <div className="min-h-screen bg-blue-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-lg w-full max-w-md p-6">
        {/* Token Number */}
        <div className="text-center mb-6">
          <div className="text-sm text-gray-500 mb-1">Your Token</div>
          <div className="text-6xl font-bold text-blue-600">{token.token_number}</div>
          <div className="text-gray-500 mt-2">{token.service_type_name}</div>
        </div>

        {/* Status Badge */}
        <div className="flex justify-center mb-6">
          <span
            className={`px-4 py-2 rounded-full text-sm font-semibold ${
              isCalled
                ? "bg-green-100 text-green-700 animate-pulse"
                : isServing
                ? "bg-purple-100 text-purple-700"
                : isDone
                ? "bg-gray-100 text-gray-600"
                : isCancelled || isNoShow
                ? "bg-red-100 text-red-600"
                : "bg-yellow-100 text-yellow-700"
            }`}
          >
            {isCalled && "🔔 You're being called!"}
            {token.status === TokenStatus.WAITING && "⏳ Waiting"}
            {isServing && "💊 Being Served"}
            {isDone && "✅ Completed"}
            {isCancelled && "❌ Cancelled"}
            {isNoShow && "⚠️ No Show"}
          </span>
        </div>

        {/* Called - Go to Counter */}
        {isCalled && (
          <div className="bg-green-50 border-2 border-green-400 rounded-xl p-4 text-center mb-6 animate-pulse">
            <div className="text-lg font-bold text-green-700">
              Please proceed to
            </div>
            <div className="text-4xl font-bold text-green-800 mt-1">
              Counter {token.counter_number ?? "—"}
            </div>
          </div>
        )}

        {/* Wait Info */}
        {token.status === TokenStatus.WAITING && (
          <div className="grid grid-cols-2 gap-4 mb-6">
            <div className="bg-blue-50 rounded-xl p-4 text-center">
              <div className="text-3xl font-bold text-blue-600">
                {token.position_in_queue}
              </div>
              <div className="text-sm text-gray-500 mt-1">People Ahead</div>
            </div>
            <div className="bg-blue-50 rounded-xl p-4 text-center">
              <div className="text-3xl font-bold text-blue-600">
                ~{token.estimated_wait_minutes}
              </div>
              <div className="text-sm text-gray-500 mt-1">Minutes Wait</div>
            </div>
          </div>
        )}

        {/* Timeline */}
        <div className="space-y-3 mb-6">
          <TimelineItem
            label="Joined Queue"
            time={token.joined_at}
            done={true}
          />
          <TimelineItem
            label="Called to Counter"
            time={token.called_at}
            done={!!token.called_at}
          />
          <TimelineItem
            label="Service Started"
            time={token.served_at}
            done={!!token.served_at}
          />
          <TimelineItem
            label="Completed"
            time={token.completed_at}
            done={!!token.completed_at}
          />
        </div>

        {/* Cancel Button */}
        {isActive && (
          <button
            onClick={handleCancel}
            className="w-full py-3 rounded-xl border-2 border-red-200 text-red-500 font-semibold hover:bg-red-50 transition-colors"
          >
            Leave Queue
          </button>
        )}
      </div>
    </div>
  );
}

function TimelineItem({
  label,
  time,
  done,
}: {
  label: string;
  time: string | null;
  done: boolean;
}) {
  return (
    <div className="flex items-center gap-3">
      <div
        className={`w-3 h-3 rounded-full ${
          done ? "bg-blue-500" : "bg-gray-200"
        }`}
      />
      <div className="flex-1">
        <span className={done ? "text-gray-800" : "text-gray-400"}>
          {label}
        </span>
      </div>
      <div className="text-xs text-gray-400">
        {time ? new Date(time).toLocaleTimeString() : "—"}
      </div>
    </div>
  );
}