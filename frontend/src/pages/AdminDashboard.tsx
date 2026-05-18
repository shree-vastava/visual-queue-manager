import { useState, useEffect } from "react";
import {
    listVenues,
    createVenue,
    createServiceType,
    createCounter,
    getDashboard,
    getInsights,
    resetQueue,
    listServiceTypes,
    updateCounter,
    callNext,
    startServing,
    completeService,
    markNoShow,
    resetAllData
} from "../types/api"
import type {
    Venue,
    ServiceType,
    Counter,
    DashboardStats,
} from "../types";
import { CounterStatus } from "../types";

export default function AdminDashboard() {
    const [venues, setVenues] = useState<Venue[]>([]);
    const [selectedVenue, setSelectedVenue] = useState<Venue | null>(null);
    const [serviceTypes, setServiceTypes] = useState<ServiceType[]>([]);
    const [dashboard, setDashboard] = useState<DashboardStats | null>(null);
    const [insights, setInsights] = useState<string>("");
    const [insightsLoading, setInsightsLoading] = useState(false);

    // Form states
    const [venueName, setVenueName] = useState("");
    const [venueAddress, setVenueAddress] = useState("");
    const [stName, setStName] = useState("");
    const [stTime, setStTime] = useState("5");
    const [counterNumber, setCounterNumber] = useState("");
    const [counterServiceType, setCounterServiceType] = useState("");

    const [error, setError] = useState("");

    // ──────────────── Data Fetching ────────────────

    const fetchVenues = async () => {
        try {
            const data = await listVenues();
            setVenues(data);
        } catch {
            setError("Failed to load venues.");
        }
    };

    const fetchVenueData = async (venueId: string) => {
        try {
            const [stData, dashData] = await Promise.all([
                listServiceTypes(venueId),
                getDashboard(venueId),
            ]);
            setServiceTypes(stData);
            setDashboard(dashData);
        } catch {
            setError("Failed to load venue data.");
        }
    };

    useEffect(() => {
        fetchVenues();
    }, []);

    useEffect(() => {
        if (!selectedVenue) return;
        fetchVenueData(selectedVenue.id);
        const interval = setInterval(() => fetchVenueData(selectedVenue.id), 10000);
        return () => clearInterval(interval);
    }, [selectedVenue]);

    // ──────────────── Actions ────────────────

    const handleCreateVenue = async () => {
        if (!venueName.trim()) return;
        try {
            const venue = await createVenue({
                name: venueName,
                address: venueAddress || undefined,
            });
            setVenues((prev) => [...prev, venue]);
            setSelectedVenue(venue);
            setVenueName("");
            setVenueAddress("");
        } catch {
            setError("Failed to create venue.");
        }
    };

    const handleCreateServiceType = async () => {
        if (!selectedVenue || !stName.trim()) return;
        try {
            await createServiceType(selectedVenue.id, {
                name: stName,
                avg_service_time: parseFloat(stTime) || 5,
            });
            setStName("");
            setStTime("5");
            fetchVenueData(selectedVenue.id);
        } catch {
            setError("Failed to create service type.");
        }
    };

    const handleCreateCounter = async () => {
        if (!selectedVenue || !counterNumber.trim()) return;
        try {
            await createCounter(selectedVenue.id, {
                number: parseInt(counterNumber),
                service_type_id: counterServiceType || undefined,
            });
            setCounterNumber("");
            setCounterServiceType("");
            fetchVenueData(selectedVenue.id);
        } catch {
            setError("Failed to create counter.");
        }
    };

    const handleGetInsights = async () => {
        if (!selectedVenue) return;
        setInsightsLoading(true);
        try {
            const data = await getInsights(selectedVenue.id);
            setInsights(data.insights);
        } catch {
            setInsights("Failed to generate insights. Check your Gemini API key.");
        } finally {
            setInsightsLoading(false);
        }
    };

    const handleReset = async () => {
        if (!selectedVenue) return;
        if (!window.confirm("This will cancel all waiting tokens and deactivate counters. Continue?")) return;
        try {
            await resetQueue(selectedVenue.id);
            fetchVenueData(selectedVenue.id);
        } catch {
            setError("Failed to reset queue.");
        }
    };

    // ──────────────── No Venue Selected ────────────────

    if (!selectedVenue) {
        return (
            <div className="min-h-screen bg-gray-50 p-6">
                <div className="max-w-2xl mx-auto">
                    <h1 className="text-3xl font-bold text-gray-800 mb-2">Admin Dashboard</h1>
                    <p className="text-gray-500 mb-8">Manage your hospital queues</p>

                    {error && <div className="text-red-500 text-sm mb-4">{error}</div>}

                    {/* Create Venue */}
                    <div className="bg-white rounded-2xl shadow-sm p-6 mb-6">
                        <h2 className="text-lg font-semibold text-gray-800 mb-4">Create Hospital / Venue</h2>
                        <div className="space-y-3">
                            <input
                                type="text"
                                value={venueName}
                                onChange={(e) => setVenueName(e.target.value)}
                                placeholder="Hospital name"
                                className="w-full px-4 py-3 rounded-xl border border-gray-200 focus:border-blue-500 focus:ring-1 focus:ring-blue-500 outline-none"
                            />
                            <input
                                type="text"
                                value={venueAddress}
                                onChange={(e) => setVenueAddress(e.target.value)}
                                placeholder="Address (optional)"
                                className="w-full px-4 py-3 rounded-xl border border-gray-200 focus:border-blue-500 focus:ring-1 focus:ring-blue-500 outline-none"
                            />
                            <button
                                onClick={handleCreateVenue}
                                disabled={!venueName.trim()}
                                className="w-full py-3 bg-blue-600 text-white rounded-xl font-semibold hover:bg-blue-700 disabled:bg-gray-300"
                            >
                                Create Venue
                            </button>
                            <button
                                onClick={async () => {
                                    if (!window.confirm("This will DELETE ALL DATA. Are you sure?")) return;
                                    try {
                                        await resetAllData();
                                        setVenues([]);
                                        setSelectedVenue(null);
                                        setDashboard(null);
                                    } catch {
                                        setError("Failed to delete data.");
                                    }
                                }}
                                className="w-full mt-6 py-3 bg-red-600 text-white rounded-xl font-semibold hover:bg-red-700"
                            >
                                🗑️ Delete All Data
                            </button>
                        </div>
                    </div>

                    {/* Venue List */}
                    <div className="space-y-3">
                        {venues.map((v) => (
                            <div key={v.id} className="bg-white rounded-xl shadow-sm p-4 hover:shadow-md transition-shadow">
                                <button
                                    onClick={() => setSelectedVenue(v)}
                                    className="w-full text-left"
                                >
                                    <div className="font-semibold text-gray-800">{v.name}</div>
                                    <div className="text-sm text-gray-500 mt-1">
                                        {v.address || "No address"} • {v.active_counters} active counters • {v.waiting_count} waiting
                                    </div>
                                </button>
                                <div className="flex items-center gap-2 mt-2 pt-2 border-t border-gray-100">
                                    <code className="text-xs text-blue-600 bg-blue-50 px-2 py-1 rounded flex-1 truncate">
                                        {window.location.origin}/queue/{v.id}
                                    </code>
                                    <button
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            navigator.clipboard.writeText(`${window.location.origin}/queue/${v.id}`);
                                        }}
                                        className="px-2 py-1 bg-blue-100 text-blue-600 rounded text-xs font-semibold hover:bg-blue-200"
                                    >
                                        Copy
                                    </button>
                                </div>
                            </div>
                        ))}
                        {venues.length === 0 && (
                            <div className="text-center text-gray-400 py-8">No venues yet. Create one above.</div>
                        )}
                    </div>
                </div>
            </div>
        );
    }

    // ──────────────── Venue Dashboard ────────────────

    return (
        <div className="min-h-screen bg-gray-50 p-6">
            <div className="max-w-4xl mx-auto">
                {/* Header */}
                <div className="flex items-center justify-between mb-6">
                    <div>
                        <button
                            onClick={() => setSelectedVenue(null)}
                            className="text-blue-600 text-sm mb-1 hover:underline"
                        >
                            ← All Venues
                        </button>
                        <h1 className="text-2xl font-bold text-gray-800">{selectedVenue.name}</h1>
                    </div>
                    <button
                        onClick={handleReset}
                        className="px-4 py-2 bg-red-100 text-red-600 rounded-lg text-sm font-semibold hover:bg-red-200"
                    >
                        Reset Queue
                    </button>
                </div>

                {error && <div className="text-red-500 text-sm mb-4">{error}</div>}

                {/* Stats Cards */}
                {dashboard && (
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
                        <StatCard label="Waiting" value={dashboard.total_waiting} color="yellow" />
                        <StatCard label="Served Today" value={dashboard.total_served_today} color="green" />
                        <StatCard label="Avg Wait" value={`${dashboard.avg_wait_time_minutes} min`} color="blue" />
                        <StatCard label="Avg Service" value={`${dashboard.avg_service_time_minutes} min`} color="purple" />
                    </div>
                )}

                {/* Counters Overview */}
                {dashboard && (
                    <div className="bg-white rounded-2xl shadow-sm p-6 mb-6">
                        <h2 className="text-lg font-semibold text-gray-800 mb-4">Counters</h2>
                        <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
                            {dashboard.counters.map((c: Counter) => (
                                <div
                                    key={c.id}
                                    className={`rounded-xl p-3 border-2 ${c.status === CounterStatus.ACTIVE
                                        ? "border-green-300 bg-green-50"
                                        : c.status === CounterStatus.BREAK
                                            ? "border-yellow-300 bg-yellow-50"
                                            : "border-gray-200 bg-gray-50"
                                        }`}
                                >
                                    <div className="font-semibold text-gray-800">Counter {c.number}</div>
                                    <div className="text-sm text-gray-500">
                                        {c.status === CounterStatus.ACTIVE ? "🟢 Active" : c.status === CounterStatus.BREAK ? "🟡 Break" : "⚪ Off"}
                                    </div>
                                    {c.current_token_number && (
                                        <div className="text-sm font-semibold text-blue-600 mt-1">
                                            Serving: {c.current_token_number}
                                        </div>
                                    )}
                                    <div className="flex gap-2 mt-2">
                                        {c.status !== CounterStatus.ACTIVE && (
                                            <button
                                                onClick={async () => {
                                                    await updateCounter(c.id, { status: CounterStatus.ACTIVE });
                                                    fetchVenueData(selectedVenue.id);
                                                }}
                                                className="px-2 py-1 bg-green-600 text-white rounded-lg text-xs font-semibold hover:bg-green-700"
                                            >
                                                Activate
                                            </button>
                                        )}
                                        {c.status === CounterStatus.ACTIVE && (
                                            <button
                                                onClick={async () => {
                                                    await updateCounter(c.id, { status: CounterStatus.INACTIVE });
                                                    fetchVenueData(selectedVenue.id);
                                                }}
                                                className="px-2 py-1 bg-red-100 text-red-600 rounded-lg text-xs font-semibold hover:bg-red-200"
                                            >
                                                Deactivate
                                            </button>
                                        )}
                                    </div>
                                </div>
                            ))}
                        </div>
                    </div>
                )}

                {/* Active Counter Operations */}
                {dashboard && dashboard.counters
                    .filter((c: Counter) => c.status === CounterStatus.ACTIVE)
                    .map((c: Counter) => (
                        <div key={c.id} className="bg-white rounded-2xl shadow-sm p-6 mb-6">
                            <h2 className="text-lg font-semibold text-gray-800 mb-3">
                                Counter {c.number} — Operations
                            </h2>

                            {c.current_token_number ? (
                                <div>
                                    <div className="text-center mb-4">
                                        <div className="text-sm text-gray-500">Current Token</div>
                                        <div className="text-4xl font-bold text-blue-600">
                                            {c.current_token_number}
                                        </div>
                                    </div>
                                    <div className="flex gap-3">
                                        <button
                                            onClick={async () => {
                                                try {
                                                    await startServing(c.id);
                                                    fetchVenueData(selectedVenue.id);
                                                } catch {
                                                    setError("Failed to start serving.");
                                                }
                                            }}
                                            className="flex-1 py-2 bg-green-600 text-white rounded-xl text-sm font-semibold hover:bg-green-700"
                                        >
                                            Start Serving
                                        </button>
                                        <button
                                            onClick={async () => {
                                                try {
                                                    await completeService(c.id);
                                                    fetchVenueData(selectedVenue.id);
                                                } catch {
                                                    setError("Failed to complete service.");
                                                }
                                            }}
                                            className="flex-1 py-2 bg-blue-600 text-white rounded-xl text-sm font-semibold hover:bg-blue-700"
                                        >
                                            Complete
                                        </button>
                                        <button
                                            onClick={async () => {
                                                try {
                                                    await markNoShow(c.id);
                                                    fetchVenueData(selectedVenue.id);
                                                } catch {
                                                    setError("Failed to mark no show.");
                                                }
                                            }}
                                            className="flex-1 py-2 bg-red-100 text-red-600 rounded-xl text-sm font-semibold hover:bg-red-200"
                                        >
                                            No Show
                                        </button>
                                    </div>
                                </div>
                            ) : (
                                <button
                                    onClick={async () => {
                                        try {
                                            await callNext(c.id);
                                            fetchVenueData(selectedVenue.id);
                                        } catch {
                                            setError("No patients waiting in queue.");
                                        }
                                    }}
                                    className="w-full py-3 bg-blue-600 text-white rounded-xl font-semibold hover:bg-blue-700"
                                >
                                    Call Next Patient
                                </button>
                            )}
                        </div>
                    ))}

                {/* Queue by Service Type */}
                {dashboard && (
                    <div className="bg-white rounded-2xl shadow-sm p-6 mb-6">
                        <h2 className="text-lg font-semibold text-gray-800 mb-4">Queue by Department</h2>
                        <div className="space-y-3">
                            {dashboard.queue_by_service_type.map((st) => (
                                <div key={st.id} className="flex items-center justify-between p-3 bg-gray-50 rounded-xl">
                                    <div>
                                        <div className="font-semibold text-gray-800">{st.name}</div>
                                        <div className="text-sm text-gray-500">~{st.avg_service_time} min per patient</div>
                                    </div>
                                    <div className="text-right">
                                        <div className="text-2xl font-bold text-blue-600">{st.waiting_count}</div>
                                        <div className="text-xs text-gray-500">waiting</div>
                                    </div>
                                </div>
                            ))}
                        </div>
                    </div>
                )}

                {/* AI Insights */}
                <div className="bg-white rounded-2xl shadow-sm p-6 mb-6">
                    <div className="flex items-center justify-between mb-4">
                        <h2 className="text-lg font-semibold text-gray-800">🤖 AI Insights</h2>
                        <button
                            onClick={handleGetInsights}
                            disabled={insightsLoading}
                            className="px-4 py-2 bg-purple-600 text-white rounded-lg text-sm font-semibold hover:bg-purple-700 disabled:bg-gray-300"
                        >
                            {insightsLoading ? "Analyzing..." : "Generate Insights"}
                        </button>
                    </div>
                    {insights ? (
                        <div className="bg-purple-50 rounded-xl p-4 text-gray-700 whitespace-pre-line">
                            {insights}
                        </div>
                    ) : (
                        <div className="text-gray-400 text-sm">
                            Click "Generate Insights" to get AI-powered analysis of your current queue.
                        </div>
                    )}
                </div>

                {/* Setup Section */}
                <div className="grid md:grid-cols-2 gap-6 mb-6">
                    {/* Add Service Type */}
                    <div className="bg-white rounded-2xl shadow-sm p-6">
                        <h2 className="text-lg font-semibold text-gray-800 mb-4">Add Department / Service</h2>
                        <div className="space-y-3">
                            <input
                                type="text"
                                value={stName}
                                onChange={(e) => setStName(e.target.value)}
                                placeholder="e.g. General Consultation"
                                className="w-full px-4 py-3 rounded-xl border border-gray-200 focus:border-blue-500 focus:ring-1 focus:ring-blue-500 outline-none"
                            />
                            <input
                                type="number"
                                value={stTime}
                                onChange={(e) => setStTime(e.target.value)}
                                placeholder="Avg service time (minutes)"
                                className="w-full px-4 py-3 rounded-xl border border-gray-200 focus:border-blue-500 focus:ring-1 focus:ring-blue-500 outline-none"
                            />
                            <button
                                onClick={handleCreateServiceType}
                                disabled={!stName.trim()}
                                className="w-full py-3 bg-blue-600 text-white rounded-xl font-semibold hover:bg-blue-700 disabled:bg-gray-300"
                            >
                                Add Service Type
                            </button>
                        </div>
                    </div>

                    {/* Add Counter */}
                    <div className="bg-white rounded-2xl shadow-sm p-6">
                        <h2 className="text-lg font-semibold text-gray-800 mb-4">Add Counter</h2>
                        <div className="space-y-3">
                            <input
                                type="number"
                                value={counterNumber}
                                onChange={(e) => setCounterNumber(e.target.value)}
                                placeholder="Counter number"
                                className="w-full px-4 py-3 rounded-xl border border-gray-200 focus:border-blue-500 focus:ring-1 focus:ring-blue-500 outline-none"
                            />
                            <select
                                value={counterServiceType}
                                onChange={(e) => setCounterServiceType(e.target.value)}
                                className="w-full px-4 py-3 rounded-xl border border-gray-200 focus:border-blue-500 focus:ring-1 focus:ring-blue-500 outline-none"
                            >
                                <option value="">Any service type</option>
                                {serviceTypes.map((st) => (
                                    <option key={st.id} value={st.id}>
                                        {st.name}
                                    </option>
                                ))}
                            </select>
                            <button
                                onClick={handleCreateCounter}
                                disabled={!counterNumber.trim()}
                                className="w-full py-3 bg-blue-600 text-white rounded-xl font-semibold hover:bg-blue-700 disabled:bg-gray-300"
                            >
                                Add Counter
                            </button>
                        </div>
                    </div>
                </div>

                {/* QR Code Hint */}
                <div className="bg-blue-50 rounded-2xl p-6 text-center">
                    <div className="text-sm text-gray-500 mb-1">Patient join link</div>
                    <code className="text-blue-600 font-mono text-sm">
                        {window.location.origin}/queue/{selectedVenue.id}
                    </code>
                    <div className="text-xs text-gray-400 mt-2">
                        Generate a QR code for this URL and display it at your entrance
                    </div>
                </div>
            </div>
        </div>
    );
}

function StatCard({
    label,
    value,
    color,
}: {
    label: string;
    value: string | number;
    color: "yellow" | "green" | "blue" | "purple";
}) {
    const colorMap = {
        yellow: "bg-yellow-50 text-yellow-700",
        green: "bg-green-50 text-green-700",
        blue: "bg-blue-50 text-blue-700",
        purple: "bg-purple-50 text-purple-700",
    };

    return (
        <div className={`rounded-xl p-4 ${colorMap[color]}`}>
            <div className="text-2xl font-bold">{value}</div>
            <div className="text-sm opacity-75">{label}</div>
        </div>
    );
}