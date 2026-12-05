/**
 * Thin fetch wrapper for the Aura API, plus the shared response types.
 * The JWT is kept in localStorage and sent as a Bearer token.
 */

const TOKEN_KEY = "aura.token";

export const tokenStore = {
  get: () => localStorage.getItem(TOKEN_KEY),
  set: (t: string) => localStorage.setItem(TOKEN_KEY, t),
  clear: () => localStorage.removeItem(TOKEN_KEY),
};

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

export async function api<T>(path: string, init: RequestInit & { json?: unknown } = {}): Promise<T> {
  const headers = new Headers(init.headers);
  const token = tokenStore.get();
  if (token) headers.set("Authorization", `Bearer ${token}`);
  if (init.json !== undefined) headers.set("Content-Type", "application/json");

  const res = await fetch(path, { ...init, headers, body: init.json !== undefined ? JSON.stringify(init.json) : init.body });
  if (res.status === 401 && token) {
    tokenStore.clear();
    window.location.assign("/login");
  }
  const text = await res.text();
  const data = text ? JSON.parse(text) : undefined;
  if (!res.ok) {
    const msg = Array.isArray(data?.message) ? data.message.join(", ") : (data?.message ?? res.statusText);
    throw new ApiError(res.status, msg);
  }
  return data as T;
}

/* ---------- types mirroring the API ---------- */

export type ChannelType = "phone" | "sms" | "whatsapp" | "webchat";
export type ConversationStatus = "ai_active" | "handover" | "human_active" | "closed";

export interface Contact {
  id: string;
  name: string | null;
  phone: string | null;
  email: string | null;
}

export interface ConversationListItem {
  id: string;
  status: ConversationStatus;
  lastMessageAt: string;
  handoverReason: string | null;
  summary: string | null;
  lastMessage: string | null;
  channel: { id: string; type: ChannelType; name: string };
  contact: Contact;
}

export interface Message {
  id: string;
  author: "contact" | "ai" | "human" | "system";
  direction: "inbound" | "outbound";
  body: string;
  status: string;
  createdAt: string;
  metadata: Record<string, unknown>;
}

export interface Call {
  id: string;
  conversationId: string;
  direction: "inbound" | "outbound";
  fromNumber: string | null;
  toNumber: string | null;
  status: string;
  purpose: string | null;
  durationSeconds: number | null;
  summary: string | null;
  recordingUrl: string | null;
  endedReason: string | null;
  costUsd: string | null;
  createdAt: string;
  contactName: string | null;
}

export interface ConversationDetail extends Omit<ConversationListItem, "lastMessage"> {
  messages: Message[];
  calls: Call[];
}

export interface Channel {
  id: string;
  type: ChannelType;
  name: string;
  address: string;
  externalId: string | null;
  enabled: boolean;
  setup: { instructions: string; webhookUrl?: string; statusCallbackUrl?: string; serverUrl?: string; embedSnippet?: string };
}

export interface Agent {
  id: string;
  name: string;
  instructions: string;
  greeting: string;
  language: string;
  voiceProvider: string;
  voiceId: string;
  model: string | null;
  transferPhone: string | null;
  handoverRules: string | null;
  businessHours: Record<string, [string, string] | null> | null;
  notifyPhone: string | null;
  notifyVia: "sms" | "whatsapp";
  notifyOn: { calls: boolean; tasks: boolean; handovers: boolean };
}

export interface OwnerAlert {
  id: string;
  kind: "call" | "task" | "handover" | "test";
  via: "sms" | "whatsapp";
  to: string;
  body: string;
  status: "sending" | "sent" | "simulated" | "failed";
  error: string | null;
  createdAt: string;
}

export interface KnowledgeDoc {
  id: string;
  title: string;
  status: "processing" | "ready" | "failed";
  chunkCount: number;
  error: string | null;
  updatedAt: string;
  content?: string;
}

export interface ActionItem {
  id: string;
  type: "booking_request" | "callback" | "handover" | "follow_up";
  status: "open" | "done" | "cancelled";
  payload: Record<string, unknown>;
  conversationId: string | null;
  createdAt: string;
  contact: { id: string; name: string | null; phone: string | null } | null;
}

export interface Overview {
  days: number;
  conversations: {
    total: number;
    open: number;
    waitingForHuman: number;
    resolvedByAiRate: number | null;
    byChannel: { channel: ChannelType; count: number }[];
    daily: { day: string; count: number }[];
  };
  messages: { total: number; ai: number; human: number };
  voice: { calls: number; minutes: number; costUsd: number };
  actions: { open: number; bookings: number };
}

export interface Me {
  user: { id: string; email: string; name: string; role: "owner" | "admin" | "agent" };
  organization: { id: string; name: string; timezone: string; plan: string };
}
