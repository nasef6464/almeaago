package domain

import (
	"encoding/json"
	"time"

	identity "github.com/nasef6464/almeaago/internal/identity/domain"
)

type SchoolStatus string

const (
	SchoolStatusActive    SchoolStatus = "active"
	SchoolStatusSuspended SchoolStatus = "suspended"
	SchoolStatusArchived  SchoolStatus = "archived"
)

type ClassStatus string

const (
	ClassStatusActive   ClassStatus = "active"
	ClassStatusArchived ClassStatus = "archived"
)

type AccessContext struct {
	ActorUserID string
	ActorRoles  []identity.Role
}

type SchoolStats struct {
	ClassesCount           int    `json:"classesCount"`
	StudentsCount          int    `json:"studentsCount"`
	TeachersCount          int    `json:"teachersCount"`
	SupervisorsCount       int    `json:"supervisorsCount"`
	ActivePackagesCount    int    `json:"activePackagesCount"`
	ActiveAccessCodesCount int    `json:"activeAccessCodesCount"`
	ContractStatus         string `json:"contractStatus"`
	ContractEffective      bool   `json:"contractEffective"`
	FactsKnown             bool   `json:"factsKnown"`
}

type School struct {
	ID        string
	Code      string
	Name      string
	Status    SchoolStatus
	Metadata  json.RawMessage
	Stats     SchoolStats
	CreatedAt time.Time
	UpdatedAt time.Time
}

type SchoolListQuery struct {
	Page   int
	Limit  int
	Search string
	Status *SchoolStatus
}

type SchoolPage struct {
	Schools []School
	Page    int
	Limit   int
	Total   int
}

type SchoolWrite struct {
	Code     string
	Name     string
	Status   SchoolStatus
	Metadata json.RawMessage
}

type SchoolPatch struct {
	Name     *string
	Status   *SchoolStatus
	Metadata *json.RawMessage
}

type Class struct {
	ID        string
	SchoolID  string
	Code      string
	Name      string
	Status    ClassStatus
	Metadata  json.RawMessage
	CreatedAt time.Time
	UpdatedAt time.Time
}

type ClassListQuery struct {
	Page   int
	Limit  int
	Search string
	Status *ClassStatus
}

type ClassPage struct {
	Classes []Class
	Page    int
	Limit   int
	Total   int
}

type ClassWrite struct {
	Code     string
	Name     string
	Status   ClassStatus
	Metadata json.RawMessage
}

type ClassPatch struct {
	Name     *string
	Status   *ClassStatus
	Metadata *json.RawMessage
}

type RosterQuery struct {
	Page    int
	Limit   int
	Search  string
	Role    *identity.Role
	ClassID string
	Active  *bool
}

type RosterMember struct {
	UserID   string          `json:"userId"`
	Name     string          `json:"name"`
	Email    string          `json:"email"`
	Status   string          `json:"status"`
	Roles    []identity.Role `json:"roles"`
	ClassIDs []string        `json:"classIds"`
}

type RosterPage struct {
	Members []RosterMember
	Page    int
	Limit   int
	Total   int
}

type SupervisorClassMove struct {
	FromClassID string `json:"fromClassId"`
	ClassID     string `json:"classId"`
}

func ValidSchoolStatus(status SchoolStatus) bool {
	switch status {
	case SchoolStatusActive, SchoolStatusSuspended, SchoolStatusArchived:
		return true
	default:
		return false
	}
}

func ValidClassStatus(status ClassStatus) bool {
	switch status {
	case ClassStatusActive, ClassStatusArchived:
		return true
	default:
		return false
	}
}
