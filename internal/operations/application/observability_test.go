package application

import (
	"context"
	"errors"
	"testing"

	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	operations "github.com/nasef6464/almeaago/internal/operations/domain"
)

type opsRepoObsStub struct{}

func (opsRepoObsStub) ListAudit(context.Context, operations.AuditQuery) (operations.AuditPage, error) {
	return operations.AuditPage{}, nil
}
func (opsRepoObsStub) ReadinessCounts(context.Context) (operations.OperationalCounts, error) {
	return operations.OperationalCounts{NotificationFailed: 1, LiveClassrooms: 2}, nil
}
func (opsRepoObsStub) DependencyHealth(context.Context) operations.DependencyHealth {
	return operations.DependencyHealth{Postgres: true, Redis: true}
}
func (opsRepoObsStub) GetIntegrationSettings(context.Context) (operations.PlatformIntegrationState, error) {
	return operations.PlatformIntegrationState{}, nil
}
func (opsRepoObsStub) UpdateIntegrationSettings(context.Context, string, operations.PlatformIntegrationSettings, int) (operations.PlatformIntegrationState, error) {
	return operations.PlatformIntegrationState{}, nil
}
func (opsRepoObsStub) ListBackupExports(context.Context, int) ([]operations.BackupExportRecord, error) {
	return nil, nil
}
func (opsRepoObsStub) CreateBackupExport(context.Context, string, string) (operations.BackupExportResult, error) {
	return operations.BackupExportResult{}, nil
}
func (opsRepoObsStub) RecordBackupValidation(context.Context, string, map[string]int, int) error {
	return nil
}

func TestObservabilityRequiresAdminAndReturnsRuntimeSnapshot(t *testing.T) {
	svc := NewService(opsRepoObsStub{}, Config{SentryConfigured: true})

	if _, err := svc.Observability(context.Background(), identity.User{ID: "stu-1", Roles: []identity.Role{identity.RoleStudent}}); err != ErrForbidden {
		t.Fatalf("expected ErrForbidden for student, got %v", err)
	}

	snap, err := svc.Observability(context.Background(), identity.User{ID: "adm-1", Roles: []identity.Role{identity.RoleAdmin}})
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if !snap.SentryConfigured || snap.Runtime.Goroutines < 1 || !snap.CountsAvailable || snap.Counts == nil || snap.Counts.LiveClassrooms != 2 {
		t.Fatalf("unexpected observability snapshot: %#v", snap)
	}
}

type failingCountsRepo struct{ opsRepoObsStub }

func (failingCountsRepo) ReadinessCounts(context.Context) (operations.OperationalCounts, error) {
	return operations.OperationalCounts{}, errors.New("temporary unavailable")
}

func TestObservabilityKeepsRuntimeWhenCountsFail(t *testing.T) {
	svc := NewService(failingCountsRepo{}, Config{})
	out, err := svc.Observability(context.Background(), identity.User{ID: "admin", Roles: []identity.Role{identity.RoleAdmin}})
	if err != nil || out.CountsAvailable || out.Counts != nil || out.Runtime.Goroutines < 1 || out.HTTP.ErrorTriage.Capacity != 512 {
		t.Fatalf("unexpected partial snapshot: %+v %v", out, err)
	}
}
