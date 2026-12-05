/**
 * In-process event bus for live dashboard updates (Server-Sent Events).
 *
 * Services call publish(); the dashboard subscribes to GET /api/events and
 * receives only its own organization's events. For several API instances,
 * back this with Redis pub/sub (same interface).
 */
import { Injectable } from "@nestjs/common";
import { Subject, filter, map, type Observable } from "rxjs";

export type AppEventType =
  | "message.created"
  | "message.updated"
  | "conversation.updated"
  | "call.updated"
  | "action.created";

export interface AppEvent {
  orgId: string;
  type: AppEventType;
  data: Record<string, unknown>;
}

@Injectable()
export class EventsService {
  private readonly bus = new Subject<AppEvent>();

  publish(orgId: string, type: AppEventType, data: Record<string, unknown>) {
    this.bus.next({ orgId, type, data });
  }

  /** Every event, for in-process listeners (e.g. owner alerts). */
  all(): Observable<AppEvent> {
    return this.bus.asObservable();
  }

  /** Stream for one organization, shaped for Nest's @Sse(). */
  streamFor(orgId: string): Observable<{ type: string; data: Record<string, unknown> }> {
    return this.bus.pipe(
      filter((e) => e.orgId === orgId),
      map((e) => ({ type: e.type, data: e.data })),
    );
  }
}
