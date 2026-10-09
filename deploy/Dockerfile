FROM node:24-alpine
WORKDIR /app
COPY deploy/package.json ./package.json
RUN npm install --omit=dev --ignore-scripts --no-audit --no-fund
COPY server ./server
ENV HOST=0.0.0.0 PORT=8080 NODE_ENV=production
USER node
EXPOSE 8080
CMD ["node","server/index.js"]
