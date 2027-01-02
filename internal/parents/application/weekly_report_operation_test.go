package application

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"testing"

	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	org "github.com/nasef6464/almeaago/internal/organizations/domain"
	parents "github.com/nasef6464/almeaago/internal/parents/domain"
)

// memoryOperationStore mirrors the PostgreSQL claim semantics: the first
// claim wins and later claims return the stored snapshot/result unchanged.
type memoryOperationStore struct {
	claimed   bool
	bodies    []string
	students  int
	completed bool
	result    parents.WeeklyReportSendResult
}

func (s *memoryOperationStore) WeeklyReportOperationByID(
	_ context.Context, _, _ string,
) (WeeklyReportOperation, bool, error) {
	if !s.claimed {
		return WeeklyReportOperation{}, false, nil
	}
	return WeeklyReportOperation{
		Bodies:           append([]string(nil), s.bodies...),
		StudentsReported: s.students,
		Completed:        s.completed,
		Result:           s.result,
	}, true, nil
}

func (s *memoryOperationStore) ClaimWeeklyReportOperation(
	_ context.Context, _, _ string, bodies []string, students int,
) (WeeklyReportOperation, error) {
	if !s.claimed {
		s.claimed = true
		s.bodies = append([]string(nil), bodies...)
		s.students = students
	}
	return WeeklyReportOperation{
		Bodies:           append([]string(nil), s.bodies...),
		StudentsReported: s.students,
		Completed:        s.completed,
		Result:           s.result,
	}, nil
}

func (s *memoryOperationStore) CompleteWeeklyReportOperation(
	_ context.Context, _, _ string, result parents.WeeklyReportSendResult,
) error {
	s.completed = true
	s.result = result
	return nil
}

// dedupeSender mirrors notification_campaigns idempotency: the same key with
// the same body reuses the first campaign; a new key creates a duplicate.
type dedupeSender struct {
	byKey     map[string]string
	created   int
	failAfter int // fail when created reaches this count; -1 disables
	calls     int
}

func (s *dedupeSender) SendParentWeeklySummary(
	_ context.Context, _, key, _, body string,
) (string, int, int, error) {
	s.calls++
	if id, ok := s.byKey[key]; ok {
		if !strings.HasPrefix(id, body[:8]) {
			return "", 0, 0, errors.New("fingerprint conflict")
		}
		return id, 1, 1, nil
	}
	if s.failAfter >= 0 && s.created >= s.failAfter {
		return "", 0, 0, errors.New("connection lost after partial send")
	}
	s.created++
	id := fmt.Sprintf("%s-campaign-%d", body[:8], s.created)
	s.byKey[key] = id
	return id, 1, 1, nil
}

func weeklyOperationService(store *memoryOperationStore, sender *dedupeSender) *Service {
	authority, profiles := manyChildren(55)
	return NewService(
		authorityStub{value: authority},
		&studentDirectoryStub{rows: profiles},
		&assessmentReaderStub{},
		&learningReaderStub{},
	).WithExtras(nil, nil, sender).WithWeeklyReportOperationStore(store)
}

const testOperationID = "018f0000-0000-7000-b000-0000000000aa"

// A retry with the same operation identity after a partial failure must
// resume the remaining parts only: no part is created twice, and the final
// result matches a single uninterrupted send.
func TestSendWeeklyReportResumesSameOperationAfterPartialFailure(t *testing.T) {
	store := &memoryOperationStore{}
	sender := &dedupeSender{byKey: map[string]string{}, failAfter: 1}
	svc := weeklyOperationService(store, sender)

	if _, err := svc.SendWeeklyReport(context.Background(), parentActor(), testOperationID); !errors.Is(err, ErrWeeklyReportSendIncomplete) {
		t.Fatalf("partial failure err=%v, want ErrWeeklyReportSendIncomplete", err)
	}
	if sender.created != 1 {
		t.Fatalf("created=%d after partial failure, want 1", sender.created)
	}
	sender.failAfter = -1
	res, err := svc.SendWeeklyReport(context.Background(), parentActor(), testOperationID)
	if err != nil {
		t.Fatal(err)
	}
	if !res.OK || res.OperationID != testOperationID || res.StudentsReported != 55 {
		t.Fatalf("resumed result=%+v", res)
	}
	if sender.created != res.Parts || res.Created != res.Parts {
		t.Fatalf("created campaigns=%d parts=%d resultCreated=%d; a part was duplicated or lost",
			sender.created, res.Parts, res.Created)
	}
	// Lost success response: replaying the completed operation must not
	// call the sender again and must return the stored result.
	calls := sender.calls
	replay, err := svc.SendWeeklyReport(context.Background(), parentActor(), testOperationID)
	if err != nil {
		t.Fatal(err)
	}
	if sender.calls != calls {
		t.Fatalf("completed replay called sender %d more times", sender.calls-calls)
	}
	if !replay.Replayed || replay.CampaignID != res.CampaignID || replay.Created != res.Created {
		t.Fatalf("replay=%+v, want stored result of %+v", replay, res)
	}
}

func TestSendWeeklyReportRequiresStableOperationIdentity(t *testing.T) {
	store := &memoryOperationStore{}
	sender := &dedupeSender{byKey: map[string]string{}, failAfter: -1}
	svc := weeklyOperationService(store, sender)
	for _, bad := range []string{"", "not-a-uuid", "018F0000-0000-7000-B000-0000000000AA"} {
		if _, err := svc.SendWeeklyReport(context.Background(), parentActor(), bad); !errors.Is(err, ErrInvalidInput) {
			t.Errorf("operationId %q err=%v, want ErrInvalidInput", bad, err)
		}
	}
	if sender.calls != 0 {
		t.Fatalf("invalid operation identity reached sender %d times", sender.calls)
	}
	// A new operation identity is a new manual send.
	if _, err := svc.SendWeeklyReport(context.Background(), parentActor(), testOperationID); err != nil {
		t.Fatal(err)
	}
	other := "018f0000-0000-7000-b000-0000000000ab"
	store2 := &memoryOperationStore{}
	svc2 := weeklyOperationService(store2, sender)
	if _, err := svc2.SendWeeklyReport(context.Background(), parentActor(), other); err != nil {
		t.Fatal(err)
	}
	if sender.created < 2 {
		t.Fatalf("distinct operations must send distinctly, created=%d", sender.created)
	}
	_ = org.ParentAuthority{}
	_ = identity.RoleParent
}
