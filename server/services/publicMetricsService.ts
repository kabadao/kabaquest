import { db } from "../db";
import { desc, eq } from "drizzle-orm";
import * as schema from "@shared/schema";

export interface DateRange {
  from: Date;
  to: Date;
}

function toStartOfDayUtc(d: Date): Date {
  const dt = new Date(d.toISOString().slice(0, 10) + 'T00:00:00.000Z');
  return dt;
}

function toEndOfDayUtc(d: Date): Date {
  const dt = new Date(d.toISOString().slice(0, 10) + 'T23:59:59.999Z');
  return dt;
}

export async function computeRange(inputFrom?: Date, inputTo?: Date): Promise<DateRange> {
  // Resolve event period from DB via DEFAULT_EVENT_ID env or latest active
  const defaultEventId = process.env.DEFAULT_EVENT_ID;
  let event = null as null | schema.Event;

  if (defaultEventId) {
    const rows = await db
      .select()
      .from(schema.events)
      .where(eq(schema.events.id, defaultEventId))
      .limit(1);
    event = rows[0] ?? null;
  }
  if (!event) {
    const rows = await db
      .select()
      .from(schema.events)
      .orderBy(desc(schema.events.startAt))
      .limit(1);
    event = rows[0] ?? null;
  }
  if (!event) {
    const today = new Date();
    const from = toStartOfDayUtc(today);
    const to = toEndOfDayUtc(today);
    return { from, to };
  }

  const eventStart = event.startAt ?? new Date();
  const eventEnd = event.endAt ?? new Date();
  const now = new Date();

  const effectiveEnd = event.endAt ? toEndOfDayUtc(eventEnd) : toEndOfDayUtc(now);
  const effectiveStart = toStartOfDayUtc(eventStart);

  if (!inputFrom && !inputTo) {
    return { from: effectiveStart, to: effectiveEnd };
  }

  const rawFrom = inputFrom ? toStartOfDayUtc(inputFrom) : effectiveStart;
  const rawTo = inputTo ? toEndOfDayUtc(inputTo) : effectiveEnd;

  const clampedFrom = rawFrom < effectiveStart ? effectiveStart : rawFrom;
  const clampedTo = rawTo > effectiveEnd ? effectiveEnd : rawTo;

  if (clampedFrom > clampedTo) {
    // Swap or fallback to single-day window at clampedFrom
    return { from: clampedFrom, to: toEndOfDayUtc(clampedFrom) };
  }

  return { from: clampedFrom, to: clampedTo };
}
