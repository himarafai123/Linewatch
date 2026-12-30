FROM node:24-bookworm-slim AS client
WORKDIR /src
ENV NEXT_TELEMETRY_DISABLED=1
COPY web/package*.json ./
RUN npm ci
COPY web/ ./
RUN npm run build

FROM python:3.12-slim-bookworm
ENV PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1
WORKDIR /app/server
COPY server/requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt && useradd -u 10001 --create-home linewatch
COPY server/ ./
COPY --from=client /src/out /app/web/out
USER linewatch
EXPOSE 8000
CMD ["daphne","-b","0.0.0.0","-p","8000","config.asgi:application"]
