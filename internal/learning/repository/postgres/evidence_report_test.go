package postgres

import (
	"fmt"
	"reflect"
	"regexp"
	"strconv"
	"strings"
	"testing"
	"time"

	learning "github.com/nasef6464/almeaago/internal/learning/domain"
)

var evidencePlaceholderPattern = regexp.MustCompile(`\$(\d+)`)

func assertEvidencePlaceholdersUsed(t *testing.T, sqlText string, argCount int) {
	t.Helper()
	used := map[int]bool{}
	maxIdx := 0
	for _, match := range evidencePlaceholderPattern.FindAllStringSubmatch(sqlText, -1) {
		idx, err := strconv.Atoi(match[1])
		if err != nil {
			t.Fatalf("invalid placeholder %q: %v", match[0], err)
		}
		used[idx] = true
		if idx > maxIdx {
			maxIdx = idx
		}
	}
	if maxIdx != argCount {
		t.Fatalf("highest placeholder $%d does not match %d args", maxIdx, argCount)
	}
	for i := 1; i <= argCount; i++ {
		if !used[i] {
			t.Errorf("placeholder $%d is never used", i)
		}
	}
}

func TestBuildEvidenceStudentQueryPlaceholders(t *testing.T) {
	scope := evidenceScope{schools: []string{"school-a"}, classes: []string{"class-a"}, wholeSchools: []string{"school-a"}}
	cases := []struct {
		name     string
		query    learning.LearningEvidenceQuery
		isAdmin  bool
		wantArgs []any
		wantSQL  []string
	}{
		{
			name:     "admin without filters",
			query:    learning.LearningEvidenceQuery{},
			isAdmin:  true,
			wantArgs: []any{},
			wantSQL:  []string{"ORDER BY display_name ASC, 1 ASC"},
		},
		{
			name:     "school and search",
			query:    learning.LearningEvidenceQuery{SchoolID: "school-a", Search: "student"},
			isAdmin:  true,
			wantArgs: []any{"school-a", "%student%"},
			wantSQL:  []string{"sm.school_id=$1::uuid", "ILIKE $2"},
		},
		{
			name:     "school and class then search",
			query:    learning.LearningEvidenceQuery{SchoolID: "school-a", ClassID: "class-a", Search: "student"},
			isAdmin:  true,
			wantArgs: []any{"school-a", "class-a", "school-a", "%student%"},
			wantSQL: []string{
				"sm.school_id=$1::uuid",
				"c.id=$2::uuid",
				"($3='' OR c.school_id=NULLIF($3,'')::uuid)",
				"ILIKE $4",
			},
		},
		{
			name:     "non-admin scope expands both arrays",
			query:    learning.LearningEvidenceQuery{},
			isAdmin:  false,
			wantArgs: []any{scope.classes, scope.wholeSchools},
			wantSQL:  []string{"c.id=ANY($1::uuid[])", "sm.school_id=ANY($2::uuid[])"},
		},
		{
			name:     "non-admin school then scope arrays and search",
			query:    learning.LearningEvidenceQuery{SchoolID: "school-a", Search: "student"},
			isAdmin:  false,
			wantArgs: []any{"school-a", scope.classes, scope.wholeSchools, "%student%"},
			wantSQL: []string{
				"sm.school_id=$1::uuid",
				"c.id=ANY($2::uuid[])",
				"sm.school_id=ANY($3::uuid[])",
				"ILIKE $4",
			},
		},
		{
			name:     "non-admin class filter skips scope arrays",
			query:    learning.LearningEvidenceQuery{ClassID: "class-a"},
			isAdmin:  false,
			wantArgs: []any{"class-a", ""},
			wantSQL:  []string{"c.id=$1::uuid", "($2='' OR c.school_id=NULLIF($2,'')::uuid)"},
		},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			sqlText, args := buildEvidenceStudentQuery(tc.query, scope, tc.isAdmin)
			if !reflect.DeepEqual(args, tc.wantArgs) {
				t.Fatalf("args = %#v, want %#v", args, tc.wantArgs)
			}
			assertEvidencePlaceholdersUsed(t, sqlText, len(args))
			for _, fragment := range tc.wantSQL {
				if !strings.Contains(sqlText, fragment) {
					t.Errorf("SQL does not contain %q", fragment)
				}
			}
		})
	}
}

func TestBuildEvidenceAggregateQueryPlaceholders(t *testing.T) {
	scope := evidenceScope{schools: []string{"school-a"}}
	studentIDs := []string{"student-1", "student-2"}
	cutoff := time.Date(2026, 12, 18, 12, 0, 0, 0, time.UTC)
	cases := []struct {
		name     string
		query    learning.LearningEvidenceQuery
		isAdmin  bool
		wantArgs []any
		wantSQL  []string
	}{
		{
			name: "school assessment with school path and quiz",
			query: learning.LearningEvidenceQuery{
				Source: "school_assessment", SubjectID: "subject-a", SchoolID: "school-a", PathID: "path-a", QuizID: "quiz-a",
			},
			isAdmin:  true,
			wantArgs: []any{studentIDs, "subject-a", cutoff, "school-a", "path-a", "quiz-a"},
			wantSQL: []string{
				"source_school.school_id IS NOT NULL",
				"source_school.school_id = $4::uuid",
				"me.path_id = $5::uuid",
				"me.assessment_id = $6::uuid",
			},
		},
		{
			name: "school assessment class resolves its school",
			query: learning.LearningEvidenceQuery{
				Source: "school_assessment", SubjectID: "subject-a", ClassID: "class-a",
			},
			isAdmin:  true,
			wantArgs: []any{studentIDs, "subject-a", cutoff, "class-a"},
			wantSQL:  []string{"source_school.school_id=(SELECT school_id FROM classes WHERE id=$4::uuid)"},
		},
		{
			name:     "non-admin school assessment scope arrays",
			query:    learning.LearningEvidenceQuery{Source: "school_assessment", SubjectID: "subject-a"},
			isAdmin:  false,
			wantArgs: []any{studentIDs, "subject-a", cutoff, scope.schools},
			wantSQL:  []string{"source_school.school_id = ANY($4::uuid[])"},
		},
		{
			name: "self study keeps non-school predicate",
			query: learning.LearningEvidenceQuery{
				Source: "platform_self_study", SubjectID: "subject-a", PathID: "path-a", QuizID: "quiz-a",
			},
			isAdmin:  true,
			wantArgs: []any{studentIDs, "subject-a", cutoff, "path-a", "quiz-a"},
			wantSQL: []string{
				"source_attempt.assignment_id IS NULL AND a.owner_type<>'school'",
				"me.path_id = $4::uuid",
				"me.assessment_id = $5::uuid",
			},
		},
		{
			name:     "school assessment without extra scope",
			query:    learning.LearningEvidenceQuery{Source: "school_assessment", SubjectID: "subject-a"},
			isAdmin:  true,
			wantArgs: []any{studentIDs, "subject-a", cutoff},
			wantSQL:  []string{"source_school.school_id IS NOT NULL"},
		},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			sqlText, args := buildEvidenceAggregateQuery(tc.query, scope, tc.isAdmin, studentIDs, cutoff)
			if !reflect.DeepEqual(args, tc.wantArgs) {
				t.Fatalf("args = %#v, want %#v", args, tc.wantArgs)
			}
			assertEvidencePlaceholdersUsed(t, sqlText, len(args))
			for _, fragment := range tc.wantSQL {
				if !strings.Contains(sqlText, fragment) {
					t.Errorf("SQL does not contain %q", fragment)
				}
			}
			if !strings.Contains(sqlText, "GROUP BY me.student_id, mes.skill_id, sk.name") {
				t.Error("aggregate SQL lost its GROUP BY")
			}
		})
	}
}

func evidenceIntPtr(v int) *int { return &v }

func TestRankedStudentSkillsOrdersAndCaps(t *testing.T) {
	skills := []learning.LearningEvidenceSkill{
		{Name: "ready", Accuracy: evidenceIntPtr(90), Status: learning.EvidenceReady},
		{Name: "unmeasured"},
		{Name: "low-b", Accuracy: evidenceIntPtr(20), Status: learning.EvidenceSupport},
		{Name: "low-a", Accuracy: evidenceIntPtr(20), Status: learning.EvidenceSupport},
		{Name: "mid", Accuracy: evidenceIntPtr(70), Status: learning.EvidenceDeveloping},
	}
	got := rankedStudentSkills(skills)
	want := []string{"low-a", "low-b", "mid", "ready", "unmeasured"}
	if len(got) != len(want) {
		t.Fatalf("len = %d, want %d", len(got), len(want))
	}
	for i, name := range want {
		if got[i].Name != name {
			t.Fatalf("skill[%d] = %q, want %q", i, got[i].Name, name)
		}
	}
	if empty := rankedStudentSkills(nil); empty == nil || len(empty) != 0 {
		t.Fatalf("nil skills must become non-nil empty slice, got %#v", empty)
	}
}

func TestRankedStudentSkillsCapsAt24(t *testing.T) {
	skills := make([]learning.LearningEvidenceSkill, 0, 26)
	for i := 25; i >= 0; i-- {
		skills = append(skills, learning.LearningEvidenceSkill{
			Name:     fmt.Sprintf("skill-%02d", i),
			Accuracy: evidenceIntPtr(i * 4),
		})
	}
	got := rankedStudentSkills(skills)
	if len(got) != maxEvidenceSkillsPerStudent {
		t.Fatalf("len = %d, want %d", len(got), maxEvidenceSkillsPerStudent)
	}
	if got[0].Name != "skill-00" || got[len(got)-1].Name != "skill-23" {
		t.Fatalf("unexpected capped skills: first=%q last=%q", got[0].Name, got[len(got)-1].Name)
	}
}

func TestClassifyEvidenceStudentsSummaryFilterAndOrder(t *testing.T) {
	students := []evidenceStudentRow{
		{id: "s-ready", name: "Ready"},
		{id: "s-support", name: "Support"},
		{id: "s-empty", name: "Empty"},
	}
	statuses := map[string]evidenceStudentStatus{
		"s-ready":   {skillCount: 2, status: learning.EvidenceReady},
		"s-support": {skillCount: 1, status: learning.EvidenceSupport},
	}
	summary, filtered := classifyEvidenceStudentStatuses(students, statuses, "")
	wantSummary := map[learning.EvidenceStatus]int{
		learning.EvidenceUnmeasured:   1,
		learning.EvidenceInsufficient: 0,
		learning.EvidenceSupport:      1,
		learning.EvidenceDeveloping:   0,
		learning.EvidenceReady:        1,
	}
	if !reflect.DeepEqual(summary, wantSummary) {
		t.Fatalf("summary = %#v, want %#v", summary, wantSummary)
	}
	if len(filtered) != 3 {
		t.Fatalf("filtered len = %d, want 3", len(filtered))
	}
	if filtered[0].ID != "s-ready" || filtered[1].ID != "s-support" || filtered[2].ID != "s-empty" {
		t.Fatalf("student order changed: %#v", filtered)
	}
	if filtered[0].SkillCount != 2 || filtered[0].Skills == nil || len(filtered[0].Skills) != 0 {
		t.Fatalf("skill detail attaches per page later; count must be present: %#v", filtered[0])
	}
	if filtered[2].Skills == nil || filtered[2].SkillCount != 0 {
		t.Fatalf("empty student skills must be a non-nil empty slice: %#v", filtered[2])
	}

	summary, filtered = classifyEvidenceStudentStatuses(students, statuses, string(learning.EvidenceSupport))
	if len(filtered) != 1 || filtered[0].ID != "s-support" {
		t.Fatalf("status filter result = %#v", filtered)
	}
	if !reflect.DeepEqual(summary, wantSummary) {
		t.Fatalf("summary must count every student before filtering: %#v", summary)
	}
}

func TestPaginateEvidenceStudents(t *testing.T) {
	students := []learning.LearningEvidenceStudent{{ID: "1"}, {ID: "2"}, {ID: "3"}, {ID: "4"}, {ID: "5"}}
	cases := []struct {
		name       string
		page       int
		limit      int
		want       []string
		wantNonNil bool
	}{
		{name: "first page", page: 1, limit: 2, want: []string{"1", "2"}},
		{name: "middle page", page: 2, limit: 2, want: []string{"3", "4"}},
		{name: "partial last page", page: 3, limit: 2, want: []string{"5"}},
		{name: "page beyond results", page: 4, limit: 2, want: []string{}, wantNonNil: true},
		{name: "limit covers all", page: 1, limit: 30, want: []string{"1", "2", "3", "4", "5"}},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			got := paginateEvidenceStudents(students, tc.page, tc.limit)
			if tc.wantNonNil && got == nil {
				t.Fatal("out-of-range page must return a non-nil slice")
			}
			gotIDs := make([]string, 0, len(got))
			for _, student := range got {
				gotIDs = append(gotIDs, student.ID)
			}
			if !reflect.DeepEqual(gotIDs, tc.want) {
				t.Fatalf("page = %#v, want %#v", gotIDs, tc.want)
			}
		})
	}
	if got := paginateEvidenceStudents(nil, 1, 12); got == nil || len(got) != 0 {
		t.Fatalf("empty input must return a non-nil empty slice, got %#v", got)
	}
}

func TestEvidenceStatusFromFlagsMatchesDomainClassification(t *testing.T) {
	cases := []struct {
		name   string
		skills []learning.LearningEvidenceSkill
	}{
		{"none", nil},
		{"support wins", []learning.LearningEvidenceSkill{{Status: learning.EvidenceSupport}, {Status: learning.EvidenceInsufficient}}},
		{"insufficient", []learning.LearningEvidenceSkill{{Status: learning.EvidenceReady}, {Status: learning.EvidenceUnmeasured}}},
		{"all ready", []learning.LearningEvidenceSkill{{Status: learning.EvidenceReady}, {Status: learning.EvidenceReady}}},
		{"developing", []learning.LearningEvidenceSkill{{Status: learning.EvidenceReady}, {Status: learning.EvidenceDeveloping}}},
	}
	for _, tc := range cases {
		hasSupport, hasInsufficient, allReady := false, false, len(tc.skills) > 0
		for _, s := range tc.skills {
			switch s.Status {
			case learning.EvidenceSupport:
				hasSupport, allReady = true, false
			case learning.EvidenceUnmeasured, learning.EvidenceInsufficient:
				hasInsufficient, allReady = true, false
			case learning.EvidenceReady:
			default:
				allReady = false
			}
		}
		got := evidenceStatusFromFlags(len(tc.skills), hasSupport, hasInsufficient, allReady)
		want := learning.ClassifyStudentEvidence(tc.skills)
		if got != want {
			t.Errorf("%s: flags status = %s, domain = %s", tc.name, got, want)
		}
	}
	// Classification counts every skill, not only the 24 displayed: a
	// student with 25 ready skills plus one unmeasured is insufficient.
	summary, rows := classifyEvidenceStudentStatuses(
		[]evidenceStudentRow{{id: "student", name: "Student"}},
		map[string]evidenceStudentStatus{"student": {skillCount: 26, status: evidenceStatusFromFlags(26, false, true, false)}},
		"",
	)
	if len(rows) != 1 || rows[0].Status != learning.EvidenceInsufficient || rows[0].SkillCount != 26 || summary[learning.EvidenceInsufficient] != 1 {
		t.Fatalf("classification must include all scoped skills: %+v %+v", summary, rows)
	}
}

func TestBuildEvidenceStatusQueryPlaceholdersAndPolicyArgs(t *testing.T) {
	scope := evidenceScope{schools: []string{"school-a"}}
	studentIDs := []string{"student-1"}
	cutoff := time.Date(2026, 12, 18, 12, 0, 0, 0, time.UTC)
	sqlText, args := buildEvidenceStatusQuery(
		learning.LearningEvidenceQuery{Source: "school_assessment", SubjectID: "subject-a", SchoolID: "school-a"},
		scope, true, studentIDs, cutoff,
	)
	assertEvidencePlaceholdersUsed(t, sqlText, len(args))
	policy := learning.DefaultLearningEvidencePolicy
	wantTail := []any{policy.MinimumAnswers, policy.SupportBelow, policy.ReadyFrom}
	if !reflect.DeepEqual(args[len(args)-3:], wantTail) {
		t.Fatalf("policy args = %#v, want %#v", args[len(args)-3:], wantTail)
	}
	for _, fragment := range []string{"GROUP BY per_skill.student_id", "NULLIF(per_skill.questions, 0)", "count(*)::int AS skill_count"} {
		if !strings.Contains(sqlText, fragment) {
			t.Errorf("status SQL does not contain %q", fragment)
		}
	}
}
