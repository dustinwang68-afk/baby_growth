# Node 22+ is required: @supabase/supabase-js's realtime-js dependency
# throws "Node.js 20 detected without native WebSocket support" at client
# construction time on Node <22 (which lacks a native global WebSocket),
# and that error surfaces even for plain Storage uploads since
# SupabaseClient's constructor always sets up a RealtimeClient internally.
FROM node:22-bookworm-slim AS base
WORKDIR /app

COPY package.json ./
RUN npm install

COPY tsconfig.json ./
COPY src ./src
RUN npm run build

ENV NODE_ENV=production
EXPOSE 4000

CMD ["node", "dist/index.js"]
