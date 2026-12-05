/**
 * Tools the AI can call, shared by text channels (OpenAI function calling)
 * and voice (Vapi function tools). Schemas follow OpenAI strict mode: every
 * property is required, optional values are typed as nullable.
 */
import type { ToolDefinition } from "./llm.types.js";

export const TOOL_DEFINITIONS: ToolDefinition[] = [
  {
    name: "search_knowledge",
    description:
      "Search the business's knowledge base (prices, hours, services, policies, FAQs). Call this before answering any question about the business.",
    parameters: {
      type: "object",
      properties: { query: { type: "string", description: "The customer's question, rephrased as a search query." } },
      required: ["query"],
      additionalProperties: false,
    },
  },
  {
    name: "create_booking_request",
    description: "Send a booking or appointment request to the team for confirmation.",
    parameters: {
      type: "object",
      properties: {
        name: { type: "string" },
        phone: { type: "string", description: "Mobile number, ideally in international format." },
        preferred_time: { type: "string", description: "Requested day and time, in the customer's words." },
        service: { type: "string", description: "What the booking is for." },
        notes: { type: ["string", "null"] },
      },
      required: ["name", "phone", "preferred_time", "service", "notes"],
      additionalProperties: false,
    },
  },
  {
    name: "request_callback",
    description: "Ask the team to call the customer back.",
    parameters: {
      type: "object",
      properties: {
        phone: { type: "string" },
        reason: { type: "string" },
        preferred_time: { type: ["string", "null"] },
      },
      required: ["phone", "reason", "preferred_time"],
      additionalProperties: false,
    },
  },
  {
    name: "save_contact_details",
    description: "Save the customer's name and/or email when they share them.",
    parameters: {
      type: "object",
      properties: { name: { type: ["string", "null"] }, email: { type: ["string", "null"] } },
      required: ["name", "email"],
      additionalProperties: false,
    },
  },
  {
    name: "handover_to_human",
    description:
      "Hand the conversation to a human team member. Use when asked for a person, when the customer is upset, or when you cannot help.",
    parameters: {
      type: "object",
      properties: {
        reason: { type: "string", description: "One sentence for the team explaining why." },
        urgency: { type: "string", enum: ["low", "normal", "high"] },
      },
      required: ["reason", "urgency"],
      additionalProperties: false,
    },
  },
];
