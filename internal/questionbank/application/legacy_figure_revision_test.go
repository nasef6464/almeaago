package application

import (
	"context"
	"encoding/json"
	"testing"

	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	question "github.com/nasef6464/almeaago/internal/questionbank/domain"
)

func TestLegacyFigureRevisionRequiresExplicitSeparateContent(t *testing.T) {
	const oldAsset = "22222222-2222-4222-8222-222222222222"
	const newAsset = "33333333-3333-4333-8333-333333333333"
	for _, tc := range []struct {
		name, asset, stem                                  string
		embedded, hideText, emptyOption, oldEmbedded, want bool
	}{
		{"legacy metadata correction preserves combined scan", oldAsset, "old source text", true, true, false, true, true},
		{"legacy combined replacement rejected", newAsset, "new written question", true, true, false, true, false},
		{"new combined mode rejected", newAsset, "new written question", true, true, false, false, false},
		{"convert existing figure", oldAsset, "written question", false, false, false, true, true},
		{"convert replacement figure", newAsset, "written question", false, false, false, true, true},
		{"convert to plain text", "", "written question", false, false, false, true, true},
		{"convert with hidden answers", newAsset, "written question", false, true, false, true, false},
		{"convert without written stem", newAsset, "", false, false, false, true, false},
		{"convert with empty choice", newAsset, "written question", false, false, true, true, false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			row := approvedQuestion()
			row.Version = question.QuestionVersion{ImageAssetID: oldAsset, OptionsEmbeddedInImage: tc.oldEmbedded}
			repo := &repoStub{current: row}
			svc := NewService(repo)
			req := baseVersion()
			req.ImageAssetID = tc.asset
			req.TextContent = tc.stem
			req.OptionsEmbeddedInImage = tc.embedded
			req.Explanation = "شرح صالح"
			if tc.hideText {
				req.SourceMeta = json.RawMessage(`{"learnerPresentation":{"showOptionText":false,"showOptionLabels":true}}`)
			}
			if tc.emptyOption {
				req.Options[0].Text = ""
			}
			_, err := svc.AppendVersion(context.Background(), actor(identity.RoleAdmin), row.ID, 3, req)
			if tc.want && (err != nil || !repo.appendCall) {
				t.Fatalf("wanted append, got err=%v called=%v", err, repo.appendCall)
			}
			if !tc.want && (err == nil || repo.appendCall) {
				t.Fatalf("wanted rejection before persistence, got err=%v called=%v", err, repo.appendCall)
			}
		})
	}
}
