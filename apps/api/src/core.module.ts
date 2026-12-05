/**
 * Shared infrastructure available to every module: config, events,
 * usage metering, Twilio and Vapi clients, and the language model provider.
 */
import { Global, Logger, Module } from "@nestjs/common";
import { ENV, loadEnv, type Env } from "./config/env.js";
import { DbModule } from "./db/db.module.js";
import { EventsService } from "./events/events.service.js";
import { UsageService } from "./usage/usage.service.js";
import { TwilioService } from "./integrations/twilio.service.js";
import { VapiService } from "./integrations/vapi.service.js";
import { LLM_PROVIDER, type LlmProvider } from "./ai/llm.types.js";
import { ClaudeProvider } from "./ai/claude.provider.js";
import { OpenAiProvider } from "./ai/openai.provider.js";
import { SimulatedProvider } from "./ai/simulated.provider.js";

@Global()
@Module({
  imports: [DbModule],
  providers: [
    { provide: ENV, useFactory: (): Env => loadEnv() },
    {
      provide: LLM_PROVIDER,
      inject: [ENV],
      useFactory: (env: Env): LlmProvider => {
        const log = new Logger("AI");
        if (env.anthropic.apiKey) {
          log.log(`Using Claude (${env.anthropic.model}, effort ${env.anthropic.effort}).`);
          return new ClaudeProvider(env.anthropic.apiKey, env.anthropic.model, env.anthropic.effort);
        }
        if (env.openai.apiKey) return new OpenAiProvider(env.openai.apiKey, env.openai.model, env.openai.embeddingModel);
        log.warn("No ANTHROPIC_API_KEY or OPENAI_API_KEY set: using the simulated AI provider.");
        return new SimulatedProvider();
      },
    },
    EventsService,
    UsageService,
    TwilioService,
    VapiService,
  ],
  exports: [ENV, LLM_PROVIDER, EventsService, UsageService, TwilioService, VapiService],
})
export class CoreModule {}
