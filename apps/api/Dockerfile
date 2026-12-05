# ---- build ----
FROM node:22-alpine AS build
WORKDIR /repo
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/
COPY packages/widget/package.json packages/widget/
RUN npm ci --workspace @aura/api --workspace @aura/widget --include-workspace-root
COPY apps/api apps/api
COPY packages/widget packages/widget
RUN npm run build -w @aura/widget && npm run build -w @aura/api

# ---- run ----
FROM node:22-alpine
ENV NODE_ENV=production
WORKDIR /repo
COPY --from=build /repo/node_modules node_modules
COPY --from=build /repo/apps/api/package.json apps/api/
COPY --from=build /repo/apps/api/dist apps/api/dist
COPY --from=build /repo/apps/api/drizzle apps/api/drizzle
COPY --from=build /repo/apps/api/src/db apps/api/src/db
COPY --from=build /repo/packages/widget/dist packages/widget/dist
WORKDIR /repo/apps/api
EXPOSE 4000
# Apply pending migrations, then start.
CMD ["sh", "-c", "npx tsx src/db/migrate.ts && node dist/main.js"]
