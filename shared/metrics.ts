// Shared types for Public Event Metrics API
// Keep simple, explicit, and reusable across server and client.

export interface Totals {
  registered: number;
  participants: number;
  kasAmount: number;
  kasTxs: number;
  sbtMints: number;
  questCompletionRate: number; // 0..1
}

export interface Daily {
  date: string; // ISO yyyy-mm-dd (UTC)
  registered: number;
  participants: number;
  kasAmount: number;
  sbtMints: number;
}

export interface PublicMetricsResponse {
  totals: Totals;
  daily: Daily[];
  range: { from: string; to: string }; // ISO timestamps (UTC)
}

