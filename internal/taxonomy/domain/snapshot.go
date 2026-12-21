package domain

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"sort"
)

type snapshotPath struct {
	ID   string `json:"id"`
	Code string `json:"code"`
	Name string `json:"name"`
}

type snapshotSubject struct {
	ID      string `json:"id"`
	PathID  string `json:"pathId"`
	LevelID string `json:"levelId,omitempty"`
	Code    string `json:"code"`
	Name    string `json:"name"`
}

type snapshotSkill struct {
	ID            string `json:"id"`
	SubjectID     string `json:"subjectId"`
	ParentSkillID string `json:"parentSkillId,omitempty"`
	Code          string `json:"code"`
	Name          string `json:"name"`
	Description   string `json:"description,omitempty"`
	Kind          string `json:"kind"`
}

type snapshotPayload struct {
	Version  int               `json:"version"`
	Paths    []snapshotPath    `json:"paths"`
	Subjects []snapshotSubject `json:"subjects"`
	Skills   []snapshotSkill   `json:"skills"`
}

// TaxonomySnapshot returns a deterministic, server-issued fingerprint of the
// active taxonomy contract relevant to question authoring. Inactive/archived
// rows are excluded; edits to active code/name/description/ancestry invalidate it.
func TaxonomySnapshot(value Bootstrap) string {
	payload := snapshotPayload{Version: 1}
	for _, row := range value.Paths {
		if row.Status == StatusActive {
			payload.Paths = append(payload.Paths, snapshotPath{ID: row.ID, Code: row.Code, Name: row.Name})
		}
	}
	for _, row := range value.Subjects {
		if row.Status == StatusActive {
			payload.Subjects = append(payload.Subjects, snapshotSubject{ID: row.ID, PathID: row.PathID, LevelID: row.LevelID, Code: row.Code, Name: row.Name})
		}
	}
	for _, row := range value.Skills {
		if row.Status == StatusActive {
			payload.Skills = append(payload.Skills, snapshotSkill{
				ID: row.ID, SubjectID: row.SubjectID, ParentSkillID: row.ParentSkillID,
				Code: row.Code, Name: row.Name, Description: row.Description, Kind: row.Kind,
			})
		}
	}
	sort.Slice(payload.Paths, func(i, j int) bool { return payload.Paths[i].ID < payload.Paths[j].ID })
	sort.Slice(payload.Subjects, func(i, j int) bool { return payload.Subjects[i].ID < payload.Subjects[j].ID })
	sort.Slice(payload.Skills, func(i, j int) bool { return payload.Skills[i].ID < payload.Skills[j].ID })
	raw, err := json.Marshal(payload)
	if err != nil {
		return ""
	}
	sum := sha256.Sum256(raw)
	return "tax-v1-" + hex.EncodeToString(sum[:])
}
