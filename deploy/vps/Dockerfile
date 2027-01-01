# ALMEAA API + worker + migrate, one image, three entrypoints.
# Build context is the repository root:
#   docker build -f deploy/vps/Dockerfile -t almeaa-api .
FROM golang:1.27-alpine AS build
WORKDIR /src
COPY go.mod go.sum ./
RUN go mod download
COPY cmd ./cmd
COPY internal ./internal
RUN CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /out/almeaa-api ./cmd/api \
 && CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /out/almeaa-worker ./cmd/worker \
 && CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /out/almeaa-migrate ./cmd/migrate

FROM alpine:3.21
RUN apk add --no-cache ca-certificates wget \
 && addgroup -S almeaa && adduser -S almeaa -G almeaa
WORKDIR /app
COPY --from=build /out/almeaa-api /out/almeaa-worker /out/almeaa-migrate /app/
# cmd/migrate reads ./migrations relative to its working directory.
COPY migrations /app/migrations
USER almeaa
EXPOSE 8080
HEALTHCHECK --interval=15s --timeout=3s --start-period=20s --retries=3 \
  CMD wget -qO- http://127.0.0.1:8080/health/ready >/dev/null 2>&1 || exit 1
ENTRYPOINT ["/app/almeaa-api"]
