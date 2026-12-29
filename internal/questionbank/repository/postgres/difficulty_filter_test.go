package postgres

import (
	"strings"
	"testing"

	question "github.com/nasef6464/almeaago/internal/questionbank/domain"
)

func TestQuestionListDifficultyFilterRemainsCaseInsensitive(t *testing.T) {
	for _, difficulty := range []string{"Easy", "easy", "HARD"} {
		clauses, args := buildListFilters(question.ListQuery{Difficulty: difficulty})
		if !strings.Contains(strings.Join(clauses, " "), "lower(qv.difficulty)=lower(") {
			t.Fatalf("case-sensitive difficulty filter: %v", clauses)
		}
		if len(args) == 0 || args[len(args)-1] != difficulty {
			t.Fatalf("unexpected filter args %v", args)
		}
	}
}
