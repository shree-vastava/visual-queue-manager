import axios from "axios";
import type {
  Venue,
  VenueCreate,
  ServiceType,
  ServiceTypeCreate,
  Counter,
  CounterCreate,
  CounterUpdate,
  Token,
  TokenCreate,
  QueueStatus,
  DashboardStats,
  ServingLog,
  InsightsResponse,
} from "../types";

const api = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL || "http://localhost:8000",
  headers: { "Content-Type": "application/json" },
});

// ──────────────── Venue ────────────────

export const createVenue = (data: VenueCreate) =>
  api.post<Venue>("/api/admin/venues", data).then((r) => r.data);

export const listVenues = () =>
  api.get<Venue[]>("/api/admin/venues").then((r) => r.data);

// ──────────────── Service Types ────────────────

export const createServiceType = (venueId: string, data: ServiceTypeCreate) =>
  api.post<ServiceType>(`/api/admin/venues/${venueId}/service-types`, data).then((r) => r.data);

export const listServiceTypes = (venueId: string) =>
  api.get<ServiceType[]>(`/api/admin/venues/${venueId}/service-types`).then((r) => r.data);

// ──────────────── Counters ────────────────

export const createCounter = (venueId: string, data: CounterCreate) =>
  api.post<Counter>(`/api/counters/${venueId}`, data).then((r) => r.data);

export const updateCounter = (counterId: string, data: CounterUpdate) =>
  api.patch<Counter>(`/api/counters/${counterId}`, data).then((r) => r.data);

// ──────────────── Queue (Patient) ────────────────

export const joinQueue = (venueId: string, data: TokenCreate) =>
  api.post<Token>(`/api/queue/${venueId}/join`, data).then((r) => r.data);

export const getTokenStatus = (tokenId: string) =>
  api.get<Token>(`/api/queue/token/${tokenId}`).then((r) => r.data);

export const cancelToken = (tokenId: string) =>
  api.patch<Token>(`/api/queue/token/${tokenId}/cancel`).then((r) => r.data);

export const getQueueStatus = (venueId: string, tokenId?: string) =>
  api.get<QueueStatus>(`/api/queue/${venueId}/status`, {
    params: tokenId ? { token_id: tokenId } : {},
  }).then((r) => r.data);

// ──────────────── Counter Operations (Staff) ────────────────

export const callNext = (counterId: string) =>
  api.post<Token>(`/api/counters/${counterId}/call-next`).then((r) => r.data);

export const startServing = (counterId: string) =>
  api.post<Token>(`/api/counters/${counterId}/start-serving`).then((r) => r.data);

export const completeService = (counterId: string) =>
  api.post<Token>(`/api/counters/${counterId}/complete`).then((r) => r.data);

export const markNoShow = (counterId: string) =>
  api.post<Token>(`/api/counters/${counterId}/no-show`).then((r) => r.data);

// ──────────────── Admin Dashboard ────────────────

export const getDashboard = (venueId: string) =>
  api.get<DashboardStats>(`/api/admin/venues/${venueId}/dashboard`).then((r) => r.data);

export const getServingLogs = (venueId: string, limit: number = 50) =>
  api.get<ServingLog[]>(`/api/admin/venues/${venueId}/logs`, {
    params: { limit },
  }).then((r) => r.data);

export const resetQueue = (venueId: string) =>
  api.post(`/api/admin/venues/${venueId}/reset`).then((r) => r.data);

export const resetAllData = () =>
  api.delete("/api/admin/reset-all").then((r) => r.data);

// ──────────────── AI Insights ────────────────

export const getInsights = (venueId: string) =>
  api.get<InsightsResponse>(`/api/admin/venues/${venueId}/insights`).then((r) => r.data);

export default api;