FROM mcr.microsoft.com/playwright:v1.52.0-noble
WORKDIR /opt/openbot
RUN useradd -m -u 1001 openbot && mkdir -p /workspace && chown -R openbot:openbot /workspace /opt/openbot
COPY apps/guest-agent /opt/openbot/apps/guest-agent
COPY packages /opt/openbot/packages
WORKDIR /opt/openbot/apps/guest-agent
RUN npm install --omit=dev || true
USER openbot
ENV OPENBOT_GUEST_PORT=8090
EXPOSE 8090
CMD ["npx", "tsx", "src/index.ts"]
