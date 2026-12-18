package postgres

import (
	"reflect"
	"testing"
	"time"

	realtime "github.com/nasef6464/almeaago/internal/realtime/domain"
)

func TestBuildReportAttendancePreservesRosterOrderAndCounts(t *testing.T) {
	joinedAt := time.Date(2026, 12, 18, 8, 0, 0, 0, time.UTC)
	overrideAt := joinedAt.Add(5 * time.Minute)
	participants := map[string]realtime.Participant{
		"s1": {StudentID: "s1", JoinedAt: &joinedAt, JoinedMethod: "pin", AttendanceStatus: realtime.AttendancePresent, AttendanceOverriddenBy: "teacher-1", AttendanceOverriddenAt: &overrideAt},
		"s2": {StudentID: "s2", AttendanceStatus: realtime.AttendanceExcused},
		"s3": {StudentID: "s3", JoinedAt: &joinedAt, JoinedMethod: "roster", AttendanceStatus: realtime.AttendanceLate},
	}
	names := map[string]string{"s1": "Sara"}

	attendance, counts := buildReportAttendance([]string{"s3", "s1", "s4", "s2"}, participants, names)

	if want := (reportRosterCounts{joined: 2, present: 1, late: 1, absent: 1, excused: 1}); counts != want {
		t.Fatalf("counts = %+v, want %+v", counts, want)
	}
	wantOrder := []string{"s3", "s1", "s4", "s2"}
	if len(attendance) != len(wantOrder) {
		t.Fatalf("attendance length = %d, want %d", len(attendance), len(wantOrder))
	}
	for i, want := range wantOrder {
		if got := attendance[i]["studentId"]; got != want {
			t.Fatalf("attendance[%d].studentId = %v, want %s", i, got, want)
		}
	}
	if attendance[0]["status"] != realtime.AttendanceLate || attendance[0]["joinedMethod"] != "roster" || attendance[0]["studentName"] != "" {
		t.Fatalf("unexpected late attendance row: %#v", attendance[0])
	}
	if attendance[1]["studentName"] != "Sara" || attendance[1]["attendanceOverriddenBy"] != "teacher-1" {
		t.Fatalf("unexpected name/override values: %#v", attendance[1])
	}
	if attendance[2]["status"] != realtime.AttendanceAbsent {
		t.Fatalf("missing participant status = %v, want absent", attendance[2]["status"])
	}
	if got, ok := attendance[2]["joinedAt"].(*time.Time); !ok || got != nil {
		t.Fatalf("missing participant joinedAt = %#v, want nil *time.Time", attendance[2]["joinedAt"])
	}
	if attendance[3]["status"] != realtime.AttendanceExcused {
		t.Fatalf("excused status = %v, want excused", attendance[3]["status"])
	}

	empty, zero := buildReportAttendance(nil, nil, nil)
	if empty == nil || len(empty) != 0 {
		t.Fatalf("empty roster attendance = %#v, want non-nil empty slice", empty)
	}
	if zero != (reportRosterCounts{}) {
		t.Fatalf("empty roster counts = %+v, want zero", zero)
	}
}

func TestBuildReportQuestionPayloadAggregatesTotals(t *testing.T) {
	questions := []reportQuestion{
		{Ordinal: 2, QuestionID: "q-2", QuestionVersion: 3, Answered: 4, Correct: 3, Wrong: 1, Unanswered: 1, Distribution: map[string]int{"0": 2, "1": 2}, SkillIDs: []string{"skill-a"}},
		{Ordinal: 1, QuestionID: "q-1", QuestionVersion: 1, Answered: 2, Correct: 0, Wrong: 2, Unanswered: 2, Distribution: map[string]int{}, SkillIDs: nil},
	}

	payload, totalResponses, totalCorrect := buildReportQuestionPayload(questions)
	if totalResponses != 6 || totalCorrect != 3 {
		t.Fatalf("totals = (%d, %d), want (6, 3)", totalResponses, totalCorrect)
	}
	if len(payload) != 2 {
		t.Fatalf("payload length = %d, want 2", len(payload))
	}
	if payload[0]["ordinal"] != 2 || payload[0]["questionId"] != "q-2" || payload[0]["questionVersion"] != 3 {
		t.Fatalf("unexpected first question payload: %#v", payload[0])
	}
	if payload[0]["answered"] != 4 || payload[0]["correct"] != 3 || payload[0]["wrong"] != 1 || payload[0]["unanswered"] != 1 {
		t.Fatalf("unexpected first question counts: %#v", payload[0])
	}
	if !reflect.DeepEqual(payload[0]["distribution"], map[string]int{"0": 2, "1": 2}) || !reflect.DeepEqual(payload[0]["skillIds"], []string{"skill-a"}) {
		t.Fatalf("unexpected first question distribution/skills: %#v", payload[0])
	}
	skills, ok := payload[1]["skillIds"].([]string)
	if !ok || skills == nil || len(skills) != 0 {
		t.Fatalf("nil skills should become a non-nil empty slice, got %#v", payload[1]["skillIds"])
	}
	if dist, ok := payload[1]["distribution"].(map[string]int); !ok || dist == nil {
		t.Fatalf("empty distribution = %#v, want non-nil empty map", payload[1]["distribution"])
	}

	emptyPayload, emptyResponses, emptyCorrect := buildReportQuestionPayload(nil)
	if emptyPayload == nil || len(emptyPayload) != 0 || emptyResponses != 0 || emptyCorrect != 0 {
		t.Fatalf("empty questions payload = (%#v, %d, %d), want non-nil empty slice and zero totals", emptyPayload, emptyResponses, emptyCorrect)
	}
}

func TestReportDurationMinutesRoundsAndClamps(t *testing.T) {
	start := time.Date(2026, 12, 18, 9, 0, 0, 0, time.UTC)
	end := func(offset time.Duration) *time.Time {
		value := start.Add(offset)
		return &value
	}
	cases := []struct {
		name    string
		session realtime.Session
		want    any
	}{
		{name: "missing bounds", session: realtime.Session{}, want: nil},
		{name: "missing end", session: realtime.Session{StartedAt: &start}, want: nil},
		{name: "half minute rounds up", session: realtime.Session{StartedAt: &start, EndedAt: end(30 * time.Second)}, want: 1},
		{name: "90 seconds rounds to 2", session: realtime.Session{StartedAt: &start, EndedAt: end(90 * time.Second)}, want: 2},
		{name: "negative clamps to zero", session: realtime.Session{StartedAt: &start, EndedAt: end(-90 * time.Second)}, want: 0},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			if got := reportDurationMinutes(tc.session); !reflect.DeepEqual(got, tc.want) {
				t.Fatalf("durationMinutes = %#v, want %#v", got, tc.want)
			}
		})
	}
}
