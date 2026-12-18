package application

import (
	"context"
	"errors"
)

// service.go is the organizations service composition root. It holds the shared
// error and permission constants, options, and constructors; the use cases live
// in sibling files grouped by capability.

var (
	ErrForbidden    = errors.New("organization action forbidden")
	ErrInvalidInput = errors.New("invalid organization input")
)

const (
	permissionSchoolStudentsView  = "SCHOOL_STUDENTS_VIEW"
	permissionSchoolClassesManage = "SCHOOL_CLASSES_MANAGE"
	maxMetadataBytes              = 16 << 10
)

type PlatformTrainerResolver interface {
	HasActiveTrainerScope(ctx context.Context, userID string) (bool, error)
}

type ServiceOptions struct {
	DirectorDirectory       DirectorDirectory
	PlatformTrainerResolver PlatformTrainerResolver
}

type Service struct {
	repo                    Repository
	directorDirectory       DirectorDirectory
	platformTrainerResolver PlatformTrainerResolver
}

func NewService(repo Repository, directories ...DirectorDirectory) *Service {
	var directorDirectory DirectorDirectory
	if len(directories) > 0 {
		directorDirectory = directories[0]
	}
	return NewServiceWithOptions(repo, ServiceOptions{DirectorDirectory: directorDirectory})
}

func NewServiceWithOptions(repo Repository, options ServiceOptions) *Service {
	return &Service{
		repo:                    repo,
		directorDirectory:       options.DirectorDirectory,
		platformTrainerResolver: options.PlatformTrainerResolver,
	}
}
