package domain

import identity "github.com/nasef6464/almeaago/internal/identity/domain"

// Keep existing gateway callers compatible. Identity defines the account
// projection while Organizations validates and persists its own relations.
type AdminAccountScopeCommand = identity.AdminAccountScopeCommand
type AdminAccountScopeSnapshot = identity.AdminAccountScopeSnapshot

var ErrScopeNotFound = identity.ErrScopeNotFound

var ErrSchoolCapacity = identity.ErrSchoolCapacity
