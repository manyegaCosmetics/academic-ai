FROM debian:bookworm-slim

# Isolated GNU Octave + gnuplot headless runner for Academic AI
RUN apt-get update && apt-get install -y --no-install-recommends \
    octave \
    gnuplot-nox \
    nodejs \
    ca-certificates \
  && rm -rf /var/lib/apt/lists/* \
  && useradd -m -s /usr/sbin/nologin sandbox

WORKDIR /app
COPY server.mjs /app/server.mjs

ENV NODE_ENV=production
ENV PORT=8080
USER sandbox

EXPOSE 8080
CMD ["node", "/app/server.mjs"]
