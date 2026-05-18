// ──────────────── Enums ────────────────

export const TokenStatus = {
  WAITING: "waiting",
  CALLED: "called",
  SERVING: "serving",
  COMPLETED: "completed",
  NO_SHOW: "no_show",
  CANCELLED: "cancelled",
} as const;

export type TokenStatus = (typeof TokenStatus)[keyof typeof TokenStatus];

export const CounterStatus = {
  ACTIVE: "active",
  INACTIVE: "inactive",
  BREAK: "break",
} as const;

export type CounterStatus = (typeof CounterStatus)[keyof typeof CounterStatus];

// ──────────────── Venue ────────────────

export interface Venue {
  id: string;
  name: string;
  address: string | null;
  created_at: string;
  active_counters: number;
  waiting_count: number;
}

export interface VenueCreate {
  name: string;
  address?: string;
}

// ──────────────── Service Type ────────────────

export interface ServiceType {
  id: string;
  venue_id: string;
  name: string;
  avg_service_time: number;
  waiting_count: number;
}

export interface ServiceTypeCreate {
  name: string;
  avg_service_time?: number;
}

// ──────────────── Counter ────────────────

export interface Counter {
  id: string;
  venue_id: string;
  number: number;
  status: CounterStatus;
  service_type_id: string | null;
  current_token_id: string | null;
  current_token_number: string | null;
}

export interface CounterCreate {
  number: number;
  service_type_id?: string;
}

export interface CounterUpdate {
  status?: CounterStatus;
  service_type_id?: string;
}

// ──────────────── Token ────────────────

export interface Token {
  id: string;
  venue_id: string;
  service_type_id: string;
  service_type_name: string;
  token_number: string;
  status: TokenStatus;
  counter_id: string | null;
  counter_number: number | null;
  position_in_queue: number;
  estimated_wait_minutes: number;
  joined_at: string;
  called_at: string | null;
  served_at: string | null;
  completed_at: string | null;
}

export interface TokenCreate {
  service_type_id: string;
  phone_number?: string;
}

// ──────────────── Queue Status ────────────────

export interface QueueStatus {
  venue: Venue;
  service_types: ServiceType[];
  counters: Counter[];
  your_token: Token | null;
}

// ──────────────── Dashboard ────────────────

export interface DashboardStats {
  total_served_today: number;
  total_waiting: number;
  avg_wait_time_minutes: number;
  avg_service_time_minutes: number;
  counters: Counter[];
  queue_by_service_type: ServiceType[];
}

// ──────────────── Serving Log ────────────────

export interface ServingLog {
  id: string;
  service_type_id: string;
  counter_id: string;
  token_id: string;
  wait_duration_minutes: number;
  service_duration_minutes: number;
  completed_at: string;
}

// ──────────────── AI Insights ────────────────

export interface InsightsResponse {
  insights: string;
}