.PHONY: fmt test vet api worker dev-up dev-check dev-seed infra-up infra-down migrate-up migrate-down sqlc web-install web-dev web-build check arch-check governance-check

fmt:
	gofmt -w ./cmd ./internal
test:
	go test ./...
vet:
	go vet ./...
api:
	go run ./cmd/api
dev-up:
	bash scripts/dev-up.sh
dev-check:
	bash scripts/dev-up.sh --check
dev-seed:
	bash scripts/dev-up.sh --seed
worker:
	go run ./cmd/worker
infra-up:
	docker compose up -d
infra-down:
	docker compose down
migrate-up:
	go run ./cmd/migrate up
migrate-down:
	go run ./cmd/migrate down
sqlc:
	sqlc generate
web-install:
	cd apps/web && npm ci
web-dev:
	cd apps/web && npm run dev
web-build:
	cd apps/web && npm run build
arch-check:
	node scripts/engineering/architecture-guard.mjs
governance-check:
	node --test scripts/engineering/source-of-truth-freshness.test.mjs scripts/engineering/csrf-coverage.test.mjs
	node scripts/engineering/source-of-truth-freshness.mjs
	node scripts/engineering/csrf-coverage.mjs
check:
	test -z "$$(gofmt -l ./cmd ./internal)"
	node scripts/engineering/architecture-guard.mjs
	node scripts/engineering/source-of-truth-freshness.mjs
	node scripts/engineering/csrf-coverage.mjs
	go vet ./...
	go test ./...
	cd apps/web && npm run typecheck && npm run build
