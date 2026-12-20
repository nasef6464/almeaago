package domain

import "errors"

var ErrScopeNotFound = errors.New("organization scope record not found")

type AdminAccountScopeCommand struct {
	UserID           string
	Role             Role
	RoleChanged      bool
	SchoolID         *string
	ClassIDs         *[]string
	LinkedStudentIDs *[]string
}

type AdminAccountScopeSnapshot struct {
	SchoolID         string
	ClassIDs         []string
	LinkedStudentIDs []string
}
