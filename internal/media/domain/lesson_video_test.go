package domain

import "testing"

func TestCanAttachLessonVideo(t *testing.T) {
	base := Asset{ObjectKey: "courses/videos/v1/LES-1/hash.mp4", MimeType: "video/mp4", Status: StatusActive, CreatedBy: "teacher-a"}
	cases := []struct {
		name   string
		change func(*Asset)
		actor  string
		admin  bool
		want   bool
	}{
		{"own video", nil, "teacher-a", false, true},
		{"admin video", nil, "admin-a", true, true},
		{"webm", func(a *Asset) { a.MimeType = "video/webm" }, "teacher-a", false, true},
		{"foreign video", nil, "teacher-b", false, false},
		{"anonymous", nil, "", true, false},
		{"missing owner", func(a *Asset) { a.CreatedBy = "" }, "teacher-a", false, false},
		{"public url", func(a *Asset) { a.PublicURL = "https://example.invalid/a.mp4" }, "teacher-a", true, false},
		{"pending", func(a *Asset) { a.Status = StatusPendingUpload }, "teacher-a", true, false},
		{"archived", func(a *Asset) { a.Status = StatusArchived }, "teacher-a", false, false},
		{"private PDF", func(a *Asset) { a.ObjectKey = "courses/documents/v1/x.pdf"; a.MimeType = "application/pdf" }, "teacher-a", true, false},
		{"wrong MIME", func(a *Asset) { a.MimeType = "application/pdf" }, "teacher-a", true, false},
		{"public prefix", func(a *Asset) { a.ObjectKey = "questions/v2/x.mp4" }, "teacher-a", true, false},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			a := base
			if tc.change != nil {
				tc.change(&a)
			}
			if got := CanAttachLessonVideo(a, tc.actor, tc.admin); got != tc.want {
				t.Fatalf("got %v want %v", got, tc.want)
			}
		})
	}
}
