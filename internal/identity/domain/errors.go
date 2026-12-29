package domain

import "errors"

var (
	ErrCredentialChanged  = errors.New("credential changed")
	ErrLoginLocked        = errors.New("login locked")
	ErrAccountDisabled    = errors.New("account disabled")
	ErrNotFound           = errors.New("identity record not found")
	ErrSchoolCapacity     = errors.New("school contract capacity exceeded")
	ErrConflict           = errors.New("identity record conflict")
	ErrLastAdmin          = errors.New("at least one active admin is required")
	ErrSelfDelete         = errors.New("current account cannot be deleted")
	ErrAdminScopeConflict = errors.New("admin trainer scope conflict")
)
