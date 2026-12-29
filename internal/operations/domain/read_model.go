package domain

import (
	"time"

	"github.com/nasef6464/almeaago/internal/platform/observability"
)

type AuditStatus string

const (
	AuditSuccess AuditStatus = "success"
	AuditBlocked AuditStatus = "blocked"
	AuditFailed  AuditStatus = "failed"
)

func ValidAuditStatus(status AuditStatus) bool {
	return status == AuditSuccess || status == AuditBlocked || status == AuditFailed
}

type AuditQuery struct {
	Action       string
	Status       AuditStatus
	ResourceType string
	ActorUserID  string
	Page         int
	Limit        int
}

type AuditRecord struct {
	ID           string         `json:"id"`
	ActorUserID  string         `json:"actorUserId"`
	ActorName    string         `json:"actorName"`
	Action       string         `json:"action"`
	ResourceType string         `json:"resourceType"`
	ResourceID   string         `json:"resourceId"`
	Status       AuditStatus    `json:"status"`
	Metadata     map[string]any `json:"metadata"`
	CreatedAt    time.Time      `json:"createdAt"`
}

type AuditPage struct {
	Items           []AuditRecord `json:"items"`
	Page            int           `json:"page"`
	Limit           int           `json:"limit"`
	Total           int           `json:"total"`
	HasMore         bool          `json:"hasMore"`
	BlockedCount24h int           `json:"blockedCount24h"`
	FailedCount24h  int           `json:"failedCount24h"`
}

type DependencyHealth struct {
	Postgres bool `json:"postgres"`
	Redis    bool `json:"redis"`
}

type IntegrationCheck struct {
	ID         string `json:"id"`
	Configured bool   `json:"configured"`
	Required   bool   `json:"required"`
	Detail     string `json:"detail"`
}

type ReleaseIdentity struct {
	Environment        string `json:"environment"`
	CommitSHA          string `json:"commitSha"`
	DeploymentProvider string `json:"deploymentProvider"`
	Proof              string `json:"proof"`
	Detail             string `json:"detail"`
}

type ReleaseEvidence struct {
	ID     string `json:"id"`
	Status string `json:"status"`
	Detail string `json:"detail"`
}

type OperationalCounts struct {
	NotificationPending  int `json:"notificationPending"`
	NotificationRetrying int `json:"notificationRetrying"`
	NotificationFailed   int `json:"notificationFailed"`
	AuditBlocked24h      int `json:"auditBlocked24h"`
	AuditFailed24h       int `json:"auditFailed24h"`
	LiveClassrooms       int `json:"liveClassrooms"`
	EnabledAIProviders   int `json:"enabledAiProviders"`
}

type Readiness struct {
	CheckedAt           time.Time          `json:"checkedAt"`
	Status              string             `json:"status"`
	Dependencies        DependencyHealth   `json:"dependencies"`
	Integrations        []IntegrationCheck `json:"integrations"`
	Counts              OperationalCounts  `json:"counts"`
	ReleaseIdentity     ReleaseIdentity    `json:"releaseIdentity"`
	ReleaseEvidence     []ReleaseEvidence  `json:"releaseEvidence"`
	ReleaseDecision     string             `json:"releaseDecision"`
	BackupRestoreProof  string             `json:"backupRestoreProof"`
	BackupRestoreDetail string             `json:"backupRestoreDetail"`
}

type ObservabilitySnapshot struct {
	CheckedAt        time.Time                     `json:"checkedAt"`
	UptimeSeconds    int64                         `json:"uptimeSeconds"`
	HTTP             observability.HTTPSnapshot    `json:"http"`
	Runtime          observability.RuntimeSnapshot `json:"runtime"`
	Dependencies     DependencyHealth              `json:"dependencies"`
	Counts           *OperationalCounts            `json:"counts,omitempty"`
	CountsAvailable  bool                          `json:"countsAvailable"`
	SentryConfigured bool                          `json:"sentryConfigured"`
	OTelConfigured   bool                          `json:"otelConfigured"`
}
