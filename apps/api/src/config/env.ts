/**
 * Typed, validated environment configuration.
 *
 * Every setting the API reads lives here, with a sensible default for local
 * development. Third-party keys (OpenAI, Twilio, Vapi) are optional: when a
 * key is missing the matching integration runs in "simulated" mode, so the
 * whole product can be run and demoed locally without any accounts.
 */

function str(name: string, fallback?: string): string {
  const value = process.env[name] ?? fallback;
  if (value === undefined || value === "") {
    throw new Error(`Missing required environment variable ${name}`);
  }
  return value;
}

const opt = (name: string): string | undefined => process.env[name] || undefined;

export interface Env {
  nodeEnv: string;
  port: number;
  databaseUrl: string;
  jwtSecret: string;
  /** Public base URL of this API, used for webhook URLs given to Twilio/Vapi. */
  publicApiUrl: string;
  /** Origins allowed to call the dashboard API (comma separated). */
  corsOrigins: string[];
  /** Dashboard address used in links inside owner alerts. */
  dashboardUrl: string;

  openai: {
    apiKey?: string;
    model: string;
    embeddingModel: string;
  };
  anthropic: {
    apiKey?: string;
    model: string;
    effort: "low" | "medium" | "high" | "xhigh" | "max";
  };
  gemini: {
    apiKey?: string;
    model: string;
    embeddingModel: string;
  };
  twilio: {
    accountSid?: string;
    authToken?: string;
    /** Validate X-Twilio-Signature on inbound webhooks. Always on in production. */
    validateSignatures: boolean;
  };
  vapi: {
    apiKey?: string;
    /** Public key for the browser Web SDK (dashboard voice test). Safe to expose. */
    publicKey?: string;
    /** Shared secret Vapi sends as Bearer token or X-Vapi-Secret header. */
    webhookSecret?: string;
    /** Optional Vapi credential id attached to the server URL we give Vapi. */
    credentialId?: string;
    /** LLM Vapi uses during calls (must be a model Vapi supports for provider "openai"). */
    model: string;
  };
}

export function loadEnv(): Env {
  const nodeEnv = process.env.NODE_ENV ?? "development";
  const isProd = nodeEnv === "production";

  const jwtSecret = str("JWT_SECRET", isProd ? undefined : "dev-only-change-me");
  if (isProd && jwtSecret.length < 32) {
    throw new Error("JWT_SECRET must be at least 32 characters in production");
  }

  return {
    nodeEnv,
    port: Number(process.env.PORT ?? 4000),
    databaseUrl: str("DATABASE_URL", isProd ? undefined : "postgres://omni:omni@localhost:5432/omni"),
    jwtSecret,
    publicApiUrl: str("PUBLIC_API_URL", "http://localhost:4000").replace(/\/$/, ""),
    corsOrigins: (process.env.CORS_ORIGINS ?? "http://localhost:5173").split(",").map((s) => s.trim()),
    dashboardUrl: (process.env.DASHBOARD_URL ?? (process.env.CORS_ORIGINS ?? "http://localhost:5173").split(",")[0].trim()).replace(/\/$/, ""),
    openai: {
      apiKey: opt("OPENAI_API_KEY"),
      model: process.env.OPENAI_MODEL ?? "gpt-6.2-sol",
      embeddingModel: process.env.OPENAI_EMBEDDING_MODEL ?? "text-embedding-3-small",
    },
    anthropic: {
      apiKey: opt("ANTHROPIC_API_KEY"),
      model: process.env.ANTHROPIC_MODEL ?? "claude-haiku-5-5",
      effort: effortOf(process.env.ANTHROPIC_EFFORT),
    },
    gemini: {
      apiKey: opt("GEMINI_API_KEY"),
      model: process.env.GEMINI_MODEL ?? "gemini-3.1-flash-lite",
      embeddingModel: process.env.GEMINI_EMBEDDING_MODEL ?? "gemini-embedding-001",
    },
    twilio: {
      accountSid: opt("TWILIO_ACCOUNT_SID"),
      authToken: opt("TWILIO_AUTH_TOKEN"),
      validateSignatures: isProd || process.env.TWILIO_VALIDATE_SIGNATURES === "true",
    },
    vapi: {
      apiKey: opt("VAPI_API_KEY"),
      publicKey: opt("VAPI_PUBLIC_KEY"),
      webhookSecret: opt("VAPI_WEBHOOK_SECRET"),
      credentialId: opt("VAPI_CREDENTIAL_ID"),
      model: process.env.VAPI_MODEL ?? "gpt-4.1",
    },
  };
}

function effortOf(value: string | undefined): Env["anthropic"]["effort"] {
  const allowed = ["low", "medium", "high", "xhigh", "max"] as const;
  return (allowed as readonly string[]).includes(value ?? "") ? (value as Env["anthropic"]["effort"]) : "low";
}

/** Injection token for the Env object. */
export const ENV = Symbol("ENV");
