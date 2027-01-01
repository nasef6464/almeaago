package domain

type DirectorStudent struct {
	StudentID string
	Name      string
	Email     string
	Phone     string
	Active    bool
	ClassID   string
	ClassName string
}

type DirectorStudentQuery struct {
	Page    int
	Limit   int
	Search  string
	ClassID string
}

type DirectorStudentPage struct {
	Students []DirectorStudent
	Page     int
	Limit    int
	Total    int
}

// Password modes for student creation. Generated means the server invents
// the password and returns it exactly once, in the creating response; the
// browser never generates or re-derives it. Provided means the roster file
// carried the password. An empty mode is the legacy single-add path
// (supervisor) and requires a provided password without an operation.
const (
	PasswordModeProvided  = "provided"
	PasswordModeGenerated = "generated"
)

// Credential states reported for an add/reissue operation. The password
// itself is never stored or replayed; these states tell the client whether
// a generated password was issued in this response, is still undelivered
// (lost response: reissue instead of duplicating the account), or was
// already acknowledged as delivered.
const (
	CredentialProvided             = "provided"
	CredentialExistingAccount      = "existing_account"
	CredentialGeneratedIssued      = "generated_issued"
	CredentialGeneratedUndelivered = "generated_undelivered"
	CredentialGeneratedDelivered   = "generated_delivered"
)

type DirectorStudentCreate struct {
	DelegatedSupervisor bool `json:"-"`
	Name                string
	Email               string
	Password            string
	ClassID             string
	// OperationID is the stable client identity of one import row intent.
	// Required whenever PasswordMode is set.
	OperationID  string
	PasswordMode string
}

type DirectorStudentBasicPatch struct {
	Name  *string
	Phone *string
}

type DirectorStudentMutationResult struct {
	Student    DirectorStudent
	Created    bool
	Idempotent bool
	// Replayed means this response is the stored result of an earlier
	// identical operation; no account was created or changed by this call.
	Replayed bool
	// CredentialState is one of the Credential* constants.
	CredentialState string
	// GeneratedPassword is set only in the single response that created the
	// account (or reissued the password). It is never persisted or replayed.
	GeneratedPassword string `json:"-"`
}

// GeneratedPasswordReissueResult is the outcome of rotating a generated
// student password whose original delivery is unconfirmed or lost.
type GeneratedPasswordReissueResult struct {
	Student           DirectorStudent
	Replayed          bool
	CredentialState   string
	GeneratedPassword string `json:"-"`
}

type DirectorTeacher struct {
	TeacherID string
	Name      string
	Email     string
	Active    bool
}

type DirectorTeacherWorkspace struct {
	Teachers         []DirectorTeacher
	Assignments      []TeachingAssignment
	TotalTeachers    int
	TotalAssignments int
}

type DirectorTeacherQuery struct {
	Limit            int
	Offset           int
	AssignmentLimit  int
	AssignmentOffset int
}
