FROM node:20-alpine
WORKDIR /app
COPY server.js ./
COPY public ./public
ENV PORT=3000 DATA_DIR=/data MUSIC_DIR=/musica
VOLUME ["/data","/musica"]
EXPOSE 3000
CMD ["node","server.js"]
