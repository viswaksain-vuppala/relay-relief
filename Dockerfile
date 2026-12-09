FROM node:22-alpine
WORKDIR /app
COPY package.json server.js vercel.json ./
COPY api ./api
COPY backend ./backend
COPY public ./public
ENV HOST=0.0.0.0 PORT=8080
USER node
EXPOSE 8080
CMD ["node","server.js"]
