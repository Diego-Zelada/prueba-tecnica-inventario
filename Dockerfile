FROM node:22-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json ./
COPY backend/package.json ./backend/package.json
COPY frontend/package.json ./frontend/package.json
RUN npm ci --omit=dev --workspace=backend --ignore-scripts && npm cache clean --force
COPY backend/src ./backend/src
USER node
EXPOSE 8080
CMD ["node","backend/src/index.js"]
