package application

import (
	"context"
	"crypto/rand"
	"math/big"
	"strings"

	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	org "github.com/nasef6464/almeaago/internal/organizations/domain"
	"github.com/nasef6464/almeaago/internal/platform/idempotency"
)

// prepareStudentCreate normalizes one student-create intent and resolves its
// password mode. Generated passwords are invented here, on the server, so a
// lost response can be resolved by operation replay + explicit reissue
// instead of the browser guessing a new password for an existing account.
func prepareStudentCreate(input org.DirectorStudentCreate) (org.DirectorStudentCreate, error) {
	input.Name = strings.TrimSpace(input.Name)
	input.Email = strings.ToLower(strings.TrimSpace(input.Email))
	input.ClassID = strings.TrimSpace(input.ClassID)
	input.OperationID = strings.TrimSpace(input.OperationID)
	input.PasswordMode = strings.TrimSpace(input.PasswordMode)
	if len(input.Name) < 2 || len(input.Name) > 120 ||
		!validDirectorEmail(input.Email) || input.ClassID == "" {
		return org.DirectorStudentCreate{}, ErrInvalidInput
	}
	switch input.PasswordMode {
	case "":
		// Legacy single-add (supervisor): provided password, no operation.
		if input.OperationID != "" || !identity.ValidPassword(input.Password) {
			return org.DirectorStudentCreate{}, ErrInvalidInput
		}
	case org.PasswordModeProvided:
		if !idempotency.ValidOperationID(input.OperationID) || !identity.ValidPassword(input.Password) {
			return org.DirectorStudentCreate{}, ErrInvalidInput
		}
	case org.PasswordModeGenerated:
		if !idempotency.ValidOperationID(input.OperationID) || input.Password != "" {
			return org.DirectorStudentCreate{}, ErrInvalidInput
		}
		password, err := generateNoorPassword()
		if err != nil {
			return org.DirectorStudentCreate{}, err
		}
		input.Password = password
	default:
		return org.DirectorStudentCreate{}, ErrInvalidInput
	}
	return input, nil
}

const noorPasswordAlphabet = "ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789"

// generateNoorPassword returns a human-transcribable generated password:
// "Noor-" plus 16 unambiguous characters, guaranteed to contain a digit so
// it always satisfies the account password policy.
func generateNoorPassword() (string, error) {
	var out strings.Builder
	out.WriteString("Noor-")
	hasDigit := false
	for i := 0; i < 16; i++ {
		n, err := rand.Int(rand.Reader, big.NewInt(int64(len(noorPasswordAlphabet))))
		if err != nil {
			return "", err
		}
		c := noorPasswordAlphabet[n.Int64()]
		if c >= '0' && c <= '9' {
			hasDigit = true
		}
		out.WriteByte(c)
	}
	password := out.String()
	if !hasDigit {
		password = password[:len(password)-1] + "7"
	}
	return password, nil
}

func validGeneratedPasswordOperation(schoolID, studentID, operationID string) bool {
	return directorSchoolUUIDPattern.MatchString(strings.TrimSpace(schoolID)) &&
		directorSchoolUUIDPattern.MatchString(strings.TrimSpace(studentID)) &&
		idempotency.ValidOperationID(strings.TrimSpace(operationID))
}

// DirectorReissueGeneratedStudentPassword rotates a generated password whose
// delivery is unconfirmed. The previous password stops working; the new one
// is returned once, in this response only.
func (s *Service) DirectorReissueGeneratedStudentPassword(
	ctx context.Context,
	actor identity.User,
	schoolID, studentID, operationID string,
) (org.GeneratedPasswordReissueResult, error) {
	if !validGeneratedPasswordOperation(schoolID, studentID, operationID) {
		return org.GeneratedPasswordReissueResult{}, ErrInvalidInput
	}
	if err := s.requireDirectorPermission(ctx, actor, schoolID, org.PermissionSchoolStudentsAdd); err != nil {
		return org.GeneratedPasswordReissueResult{}, err
	}
	password, err := generateNoorPassword()
	if err != nil {
		return org.GeneratedPasswordReissueResult{}, err
	}
	return s.repo.ReissueGeneratedStudentPassword(ctx, actor.ID, schoolID, studentID, operationID, password)
}

func (s *Service) AdminReissueGeneratedStudentPassword(
	ctx context.Context,
	actor identity.User,
	schoolID, studentID, operationID string,
) (org.GeneratedPasswordReissueResult, error) {
	if !validGeneratedPasswordOperation(schoolID, studentID, operationID) {
		return org.GeneratedPasswordReissueResult{}, ErrInvalidInput
	}
	if !actor.HasRole(identity.RoleAdmin) {
		return org.GeneratedPasswordReissueResult{}, ErrForbidden
	}
	password, err := generateNoorPassword()
	if err != nil {
		return org.GeneratedPasswordReissueResult{}, err
	}
	return s.repo.ReissueGeneratedStudentPassword(ctx, actor.ID, schoolID, studentID, operationID, password)
}

// AckGeneratedStudentPassword records that the director downloaded the
// credentials file and explicitly confirmed saving it, so later imports
// report the password as delivered instead of triggering a needless
// rotation. Merely receiving the issuing response is not delivery: an ack
// without the credential-file confirmation is rejected. Acknowledging
// twice is a no-op.
func (s *Service) DirectorAckGeneratedStudentPassword(
	ctx context.Context,
	actor identity.User,
	schoolID, studentID, operationID string,
	credentialFileConfirmed bool,
) (string, error) {
	if !credentialFileConfirmed || !validGeneratedPasswordOperation(schoolID, studentID, operationID) {
		return "", ErrInvalidInput
	}
	if err := s.requireDirectorPermission(ctx, actor, schoolID, org.PermissionSchoolStudentsAdd); err != nil {
		return "", err
	}
	return s.repo.AckGeneratedStudentPassword(ctx, actor.ID, schoolID, studentID, operationID)
}

func (s *Service) AdminAckGeneratedStudentPassword(
	ctx context.Context,
	actor identity.User,
	schoolID, studentID, operationID string,
	credentialFileConfirmed bool,
) (string, error) {
	if !credentialFileConfirmed || !validGeneratedPasswordOperation(schoolID, studentID, operationID) {
		return "", ErrInvalidInput
	}
	if !actor.HasRole(identity.RoleAdmin) {
		return "", ErrForbidden
	}
	return s.repo.AckGeneratedStudentPassword(ctx, actor.ID, schoolID, studentID, operationID)
}
