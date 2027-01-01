// Package studentquestion is the unified student grading contract: a
// pre-attempt question payload carries no answer key, explanation, hint or
// solution video. Secrets arrive only in GradeResult after an attempt, and
// the key/explanation are revealed only once the attempt is completed, so a
// retryable wrong answer never discloses them.
package studentquestion

type GradeResult struct {
	Correct            bool   `json:"correct"`
	Completed          bool   `json:"completed"`
	CorrectOptionIndex *int   `json:"correctOptionIndex,omitempty"`
	Explanation        string `json:"explanation,omitempty"`
}

// Reveal builds a grade result, attaching the key and explanation only when
// the attempt is completed.
func Reveal(correct, completed bool, correctOptionIndex *int, explanation string) GradeResult {
	result := GradeResult{Correct: correct, Completed: completed}
	if completed {
		result.CorrectOptionIndex = correctOptionIndex
		result.Explanation = explanation
	}
	return result
}
