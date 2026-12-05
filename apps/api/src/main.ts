import "reflect-metadata";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { NestFactory } from "@nestjs/core";
import { Logger, ValidationPipe } from "@nestjs/common";
import type { NestExpressApplication } from "@nestjs/platform-express";
import type { Request, Response } from "express";
import { AppModule } from "./app.module.js";
import { ENV, type Env } from "./config/env.js";

export async function createApp() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { bufferLogs: true });
  const env = app.get<Env>(ENV);

  app.set("trust proxy", 1);
  // Twilio posts application/x-www-form-urlencoded; Vapi and the dashboard post JSON.
  app.useBodyParser("json", { limit: "2mb" });
  app.useBodyParser("urlencoded", { extended: false });
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
  app.enableShutdownHooks();

  // The chat widget runs on customers' websites, so /public is open to any
  // origin; the dashboard API only accepts the configured origins.
  app.enableCors((req: Request, cb) => {
    const isPublic = req.url.startsWith("/public/") || req.url === "/widget.js";
    cb(null, { origin: isPublic ? true : env.corsOrigins, credentials: !isPublic });
  });

  // Serve the embeddable widget bundle built from packages/widget.
  const widget = fileURLToPath(new URL("../../../packages/widget/dist/widget.js", import.meta.url));
  app.getHttpAdapter().getInstance().get("/widget.js", (_req: Request, res: Response) => {
    if (existsSync(widget)) res.sendFile(widget);
    else res.status(404).send("Widget not built: run npm run build -w @aura/widget");
  });

  return app;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const app = await createApp();
  const env = app.get<Env>(ENV);
  await app.listen(env.port);
  new Logger("Aura").log(`API listening on http://localhost:${env.port} (public URL ${env.publicApiUrl})`);
}
