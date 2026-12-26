package contenthttp

import (
	"encoding/json"
	"testing"
)

func TestLearnerCoursePresentationDoesNotPublishEditableMetrics(t *testing.T) {
	raw := json.RawMessage(`{"rating":4.8,"studentsCount":100,"studentCount":100,"reviews":[{"rating":5}],"fakeStudentsCount":999,"fakeRating":5,"objectives":["objective"],"files":[{"access":"free_preview","url":"preview","assetId":"preview-id"},{"access":"enrolled_paid","url":"paid","assetId":"paid-id"}]}`)
	for _, allowPaid := range []bool{false, true} {
		var got map[string]json.RawMessage
		if err := json.Unmarshal(learnerCoursePresentation(raw, allowPaid), &got); err != nil {
			t.Fatal(err)
		}
		for _, key := range []string{"rating", "studentsCount", "studentCount", "reviews", "fakeStudentsCount", "fakeRating"} {
			if _, ok := got[key]; ok {
				t.Errorf("allowPaid=%t: editable metric %q was exposed", allowPaid, key)
			}
		}
		if string(got["objectives"]) != `["objective"]` {
			t.Errorf("course objectives changed: %s", got["objectives"])
		}
		var files []map[string]json.RawMessage
		if err := json.Unmarshal(got["files"], &files); err != nil || len(files) != 2 {
			t.Fatalf("files projection: %v %s", err, got["files"])
		}
		for _, field := range []string{"url", "assetId"} {
			if _, ok := files[0][field]; !ok {
				t.Errorf("public preview lost %s", field)
			}
			if _, ok := files[1][field]; ok != allowPaid {
				t.Errorf("allowPaid=%t: paid file %s exposure=%t", allowPaid, field, ok)
			}
		}
	}
}
