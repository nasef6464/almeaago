package postgres

import (
	"context"
	"errors"
	"fmt"
	"os"
	"reflect"
	"strings"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"
	learning "github.com/nasef6464/almeaago/internal/learning/domain"
)

func TestPublishedCoverageGoalPostgres(t *testing.T) {
	dsn := os.Getenv("DATABASE_URL")
	if dsn == "" {
		t.Skip("disposable migrated PostgreSQL required")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
	defer cancel()
	db, err := pgx.Connect(ctx, dsn)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close(context.Background())
	tx, err := db.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer tx.Rollback(context.Background())
	exec := func(sql string, args ...any) {
		t.Helper()
		if _, err := tx.Exec(ctx, sql, args...); err != nil {
			t.Fatal(err)
		}
	}
	reject := func(sql string, args ...any) {
		t.Helper()
		probe, err := tx.Begin(ctx)
		if err != nil {
			t.Fatal(err)
		}
		defer probe.Rollback(ctx)
		if _, err := probe.Exec(ctx, sql, args...); err == nil {
			t.Fatal("expected the database to reject the change")
		}
	}
	var path, otherPath, subject, otherSubject, skill, otherSkill, admin, student string
	for _, seed := range []struct {
		dest *string
		sql  string
		args []any
	}{
		{&path, "INSERT INTO paths(code,name) VALUES ('goal-version-test','Goal path') RETURNING id::text", nil},
		{&otherPath, "INSERT INTO paths(code,name) VALUES ('goal-version-other','Other path') RETURNING id::text", nil},
	} {
		if err := tx.QueryRow(ctx, seed.sql, seed.args...).Scan(seed.dest); err != nil {
			t.Fatal(err)
		}
	}
	for _, seed := range []struct {
		path           string
		subject, skill *string
	}{
		{path, &subject, &skill}, {otherPath, &otherSubject, &otherSkill},
	} {
		if err := tx.QueryRow(ctx, "INSERT INTO subjects(path_id,code,name) VALUES ($1,'goal-subject','Subject') RETURNING id::text", seed.path).Scan(seed.subject); err != nil {
			t.Fatal(err)
		}
		if err := tx.QueryRow(ctx, "INSERT INTO skills(subject_id,code,name,kind) VALUES ($1,'goal-skill','Skill','main') RETURNING id::text", *seed.subject).Scan(seed.skill); err != nil {
			t.Fatal(err)
		}
	}
	if err := tx.QueryRow(ctx, "INSERT INTO users(email,name,password_hash) VALUES ('goal-version-admin@example.invalid','Admin','fixture') RETURNING id::text").Scan(&admin); err != nil {
		t.Fatal(err)
	}
	exec("INSERT INTO user_roles(user_id,role) VALUES ($1,'admin')", admin)
	if err := tx.QueryRow(ctx, "INSERT INTO users(email,name,password_hash) VALUES ('goal-version-student@example.invalid','Student','fixture') RETURNING id::text").Scan(&student); err != nil {
		t.Fatal(err)
	}
	const goal = "00000000-0000-4000-8000-000000000065"
	exec(`INSERT INTO readiness_goal_versions(goal_id,version,path_id,policy_version,minimum_evidence,max_evidence_age_days)
	VALUES ($1,'v1',$2,'pilot-policy',3,30)`, goal, path)
	// PostgreSQL timestamptz stores microseconds; truncate so Equal(at)
	// compares the same instant the database round-trips.
	at := time.Now().UTC().Truncate(time.Microsecond)
	if _, _, err := readPublishedCoverageGoal(ctx, tx, goal, "v1", at); !errors.Is(err, ErrCoverageGoalUnavailable) {
		t.Fatalf("draft must be unavailable: %v", err)
	}
	const publish = "UPDATE readiness_goal_versions SET published_by=$2,published_at=$3 WHERE goal_id=$1 AND version='v1'"
	reject(publish, goal, admin, at)
	const insertSkill = "INSERT INTO readiness_goal_skills(goal_id,version,skill_id,weight) VALUES ($1,'v1',$2,2)"
	reject(insertSkill, goal, otherSkill)
	exec(insertSkill, goal, skill)
	reject(publish, goal, student, at)
	exec(publish, goal, admin, at)
	set, policy, err := readPublishedCoverageGoal(ctx, tx, goal, "v1", at.Add(time.Second))
	if err != nil || set.PathID != path || len(set.Skills) != 1 || set.Skills[0].SubjectID != subject ||
		set.Skills[0].SkillID != skill || set.Skills[0].Weight != 2 || policy.Version != "pilot-policy" ||
		policy.MinimumEvidence != 3 || policy.MaxEvidenceAgeDays != 30 {
		t.Fatalf("wrong published snapshot: %+v %+v %v", set, policy, err)
	}
	if _, _, err := readPublishedCoverageGoal(ctx, tx, goal, "v1", at.Add(-time.Second)); !errors.Is(err, ErrCoverageGoalUnavailable) {
		t.Fatalf("future publication must be unavailable: %v", err)
	}
	exec("INSERT INTO skill_progress(student_id,path_id,subject_id,skill_id,mastery,evidence_count,last_evidence_at) VALUES ($1,$2,$3,$4,100,3,$5)",
		student, path, subject, skill, at)
	comparison, err := comparePublishedCoverageGoal(ctx, tx, learning.GoalReadinessInput{
		StudentID: student, EvaluatedAt: at.Add(time.Second), DataRevision: "fixture",
		Goal: learning.GoalSkillSet{ID: goal, Version: "v1"},
	})
	if err != nil || comparison.CurrentPath.Coverage != 1 || comparison.GoalCoverage.Coverage != 0 ||
		len(comparison.GoalCoverage.MissingSkills) != 1 || comparison.GoalCoverage.MissingSkills[0].Reason != "NOT_MEASURED" {
		t.Fatalf("current progress and eligible goal evidence must remain distinct: %+v %v", comparison, err)
	}
	reject("UPDATE readiness_goal_skills SET weight=9 WHERE goal_id=$1 AND version='v1'", goal)
	reject("UPDATE readiness_goal_versions SET minimum_evidence=9 WHERE goal_id=$1 AND version='v1'", goal)
	// A second version fixes the goal denominator at ten. The same database
	// snapshot has progress for three skills and three qualified answers each.
	exec(`INSERT INTO readiness_goal_versions(goal_id,version,path_id,policy_version,minimum_evidence,max_evidence_age_days)
	VALUES ($1,'v2',$2,'pilot-policy',3,30)`, goal, path)
	var exam, attempt string
	if err := tx.QueryRow(ctx, "INSERT INTO assessments(assessment_code) VALUES ('goal-version-exam') RETURNING id::text").Scan(&exam); err != nil {
		t.Fatal(err)
	}
	exec(`INSERT INTO assessment_versions(assessment_id,version,title,path_id,subject_id,assessment_kind,normal_mode,version_status,published_at)
	VALUES ($1,1,'Goal exam',$2,$3,'normal','exam','published',$4)`, exam, path, subject, at.Add(-time.Hour))
	if err := tx.QueryRow(ctx, `INSERT INTO assessment_attempts(assessment_id,assessment_version,student_id,attempt_number,status,started_at,submitted_at)
	VALUES ($1,1,$2,1,'submitted',$3,$4) RETURNING id::text`, exam, student, at.Add(-time.Minute), at).Scan(&attempt); err != nil {
		t.Fatal(err)
	}
	for i := 1; i <= 10; i++ {
		var goalSkill, sibling string
		switch i {
		case 1, 4:
			if err := tx.QueryRow(ctx, "INSERT INTO skills(subject_id,parent_skill_id,code,name,kind) VALUES ($1,$2,$3,'Goal child','sub') RETURNING id::text",
				subject, skill, fmt.Sprintf("goal-v2-skill-%d", i)).Scan(&goalSkill); err != nil {
				t.Fatal(err)
			}
			if i == 4 {
				if err := tx.QueryRow(ctx, "INSERT INTO skills(subject_id,parent_skill_id,code,name,kind) VALUES ($1,$2,'goal-v2-sibling','Sibling','sub') RETURNING id::text",
					subject, skill).Scan(&sibling); err != nil {
					t.Fatal(err)
				}
			}
		default:
			if err := tx.QueryRow(ctx, "INSERT INTO skills(subject_id,code,name,kind) VALUES ($1,$2,'Goal skill','main') RETURNING id::text",
				subject, fmt.Sprintf("goal-v2-skill-%d", i)).Scan(&goalSkill); err != nil {
				t.Fatal(err)
			}
		}
		exec("INSERT INTO readiness_goal_skills(goal_id,version,skill_id,weight) VALUES ($1,'v2',$2,1)", goal, goalSkill)
		if i > 4 {
			continue
		}
		if i <= 3 {
			exec("INSERT INTO skill_progress(student_id,path_id,subject_id,skill_id,mastery,evidence_count,last_evidence_at) VALUES ($1,$2,$3,$4,100,3,$5)",
				student, path, subject, goalSkill, at)
		}
		for j := 1; j <= 3; j++ {
			var question, evidence string
			if err := tx.QueryRow(ctx, "INSERT INTO questions(question_code) VALUES ($1) RETURNING id::text", fmt.Sprintf("goal-v2-q-%d-%d", i, j)).Scan(&question); err != nil {
				t.Fatal(err)
			}
			exec("INSERT INTO question_versions(question_id,version,question_type,text_content) VALUES ($1,1,'mcq','Synthetic question')", question)
			if err := tx.QueryRow(ctx, `INSERT INTO mastery_evidence(student_id,evidence_type,source_attempt_id,assessment_id,assessment_version,
				question_id,question_version,path_id,subject_id,answered,is_correct,occurred_at)
				VALUES ($1,'assessment',$2,$3,1,$4,1,$5,$6,true,true,$7) RETURNING id::text`,
				student, attempt, exam, question, path, subject, at).Scan(&evidence); err != nil {
				t.Fatal(err)
			}
			exec("INSERT INTO mastery_evidence_skills(evidence_id,skill_id) VALUES ($1,$2)", evidence, goalSkill)
			if i == 1 || i == 4 {
				exec("INSERT INTO mastery_evidence_skills(evidence_id,skill_id) VALUES ($1,$2)", evidence, skill)
			}
			if sibling != "" {
				exec("INSERT INTO mastery_evidence_skills(evidence_id,skill_id) VALUES ($1,$2)", evidence, sibling)
			}
		}
	}
	exec("DELETE FROM skill_progress WHERE student_id=$1 AND skill_id=$2", student, skill)
	exec("UPDATE readiness_goal_versions SET published_by=$2,published_at=$3 WHERE goal_id=$1 AND version='v2'", goal, admin, at)
	comparison, err = comparePublishedCoverageGoal(ctx, tx, learning.GoalReadinessInput{
		StudentID: student, EvaluatedAt: at.Add(time.Second), DataRevision: "fixture",
		Goal: learning.GoalSkillSet{ID: goal, Version: "v2"},
	})
	// MEAS policy v2: current-path denominator is every active skill in
	// scope (parent + ten goal skills + sibling = 12), not only measured
	// rows, so 3 reliable of 12 = 0.25 while the published goal is 3/10.
	if err != nil || comparison.CurrentPath.Coverage != .25 || comparison.CurrentPath.TotalSkills != 12 ||
		comparison.CurrentPath.ReliableSkills != 3 || comparison.GoalCoverage.Coverage != .3 ||
		comparison.GoalCoverage.CoveredSkills != 3 || comparison.GoalCoverage.TotalSkills != 10 ||
		len(comparison.GoalCoverage.MissingSkills) != 7 {
		t.Fatalf("want current 3/12 vs published 3/10: %+v %v", comparison, err)
	}
	t.Logf("current path %.0f%% vs published goal %.0f%% (%d/%d)", comparison.CurrentPath.Coverage*100, comparison.GoalCoverage.Coverage*100, comparison.GoalCoverage.CoveredSkills, comparison.GoalCoverage.TotalSkills)

	input := learning.GoalReadinessInput{
		StudentID: student, EvaluatedAt: at.Add(time.Second), DataRevision: "fixture",
		Goal: learning.GoalSkillSet{ID: goal, Version: "v2"},
	}
	publishedBefore, policyBefore, err := readPublishedCoverageGoal(ctx, tx, goal, "v2", input.EvaluatedAt)
	if err != nil {
		t.Fatal(err)
	}
	var personalGoalID string
	if err := tx.QueryRow(ctx, `
		INSERT INTO mastery_goals(student_id,created_by_user_id,path_id,target_type,target_id,title,target_mastery)
		VALUES ($1,$1,$2,'path',$2,'Personal goal',60) RETURNING id::text
	`, student, path).Scan(&personalGoalID); err != nil {
		t.Fatal(err)
	}
	exec("UPDATE mastery_goals SET title='Revised personal goal',target_mastery=95 WHERE id=$1 AND student_id=$2", personalGoalID, student)
	var personalMastery int
	if err := tx.QueryRow(ctx, "SELECT target_mastery FROM mastery_goals WHERE id=$1", personalGoalID).Scan(&personalMastery); err != nil || personalMastery != 95 {
		t.Fatalf("personal goal edit did not persist: %d, %v", personalMastery, err)
	}
	publishedAfter, policyAfter, err := readPublishedCoverageGoal(ctx, tx, goal, "v2", input.EvaluatedAt)
	if err != nil || !reflect.DeepEqual(publishedAfter, publishedBefore) || policyAfter != policyBefore {
		t.Fatalf("personal goal edit affected the stored goal or policy: %+v %+v %v", publishedAfter, policyAfter, err)
	}
	afterEdit, err := comparePublishedCoverageGoal(ctx, tx, input)
	if err != nil || !reflect.DeepEqual(afterEdit, comparison) {
		t.Fatalf("personal goal edit affected the platform comparison: %+v, %v", afterEdit, err)
	}
	if _, _, err := readPublishedCoverageGoal(ctx, tx, personalGoalID, "v2", at.Add(time.Second)); !errors.Is(err, ErrCoverageGoalUnavailable) {
		t.Fatalf("personal goal ID must not resolve to a platform target: %v", err)
	}

	// Limit this goal to the three measured skills and simulate zero correct
	// answers and zero mastery in the isolated fixture.
	exec("INSERT INTO readiness_goal_versions(goal_id,version,path_id,policy_version,minimum_evidence,max_evidence_age_days) VALUES ($1,'v3',$2,'pilot-policy',3,30)", goal, path)
	exec(`
		INSERT INTO readiness_goal_skills(goal_id,version,skill_id,weight)
		SELECT $1,'v3',skill_id,1 FROM skill_progress WHERE student_id=$2 AND path_id=$3
	`, goal, student, path)
	exec("UPDATE readiness_goal_versions SET published_by=$2,published_at=$3 WHERE goal_id=$1 AND version='v3'", goal, admin, at)
	exec("UPDATE mastery_evidence SET is_correct=false WHERE student_id=$1 AND source_attempt_id=$2", student, attempt)
	exec("UPDATE skill_progress SET mastery=0 WHERE student_id=$1 AND path_id=$2", student, path)
	input.Goal.Version = "v3"
	allWrong, err := comparePublishedCoverageGoal(ctx, tx, input)
	if err != nil || allWrong.GoalCoverage.Coverage != 1 || allWrong.GoalCoverage.CoveredSkills != 3 ||
		allWrong.GoalCoverage.TotalSkills != 3 || allWrong.CurrentPath.Mastery != 0 ||
		allWrong.CurrentPath.Coverage != .25 || allWrong.CurrentPath.TotalSkills != 12 ||
		allWrong.CurrentPath.Status != "needs_measurement" {
		t.Fatalf("incorrect answers must cover measured skills without indicating mastery or readiness: %+v, %v", allWrong, err)
	}
	t.Logf("all-wrong: %d/%d covered, current mastery %.0f, current status %s; personal goal independent",
		allWrong.GoalCoverage.CoveredSkills, allWrong.GoalCoverage.TotalSkills, allWrong.CurrentPath.Mastery, allWrong.CurrentPath.Status)

	var familySkill string
	if err := tx.QueryRow(ctx, "INSERT INTO skills(subject_id,code,name,kind) VALUES ($1,'goal-family-skill','Family skill','main') RETURNING id::text", subject).Scan(&familySkill); err != nil {
		t.Fatal(err)
	}
	const family = "00000000-0000-4000-8000-000000000066"
	const independent = "00000000-0000-4000-8000-000000000067"
	const mapFamily = "INSERT INTO readiness_goal_question_families(goal_id,version,question_id,question_version,family_id) VALUES ($1,$2,$3,1,$4)"
	for _, version := range []string{"family-v1", "family-v2"} {
		exec("INSERT INTO readiness_goal_versions(goal_id,version,path_id,policy_version,minimum_evidence,max_evidence_age_days,require_reviewed_families) VALUES ($1,$2,$3,'reviewed-families',2,30,true)", goal, version, path)
		exec("INSERT INTO readiness_goal_skills(goal_id,version,skill_id,weight) VALUES ($1,$2,$3,1)", goal, version, familySkill)
	}
	var questions []string
	for i := 1; i <= 4; i++ {
		var question, evidence string
		if err := tx.QueryRow(ctx, "INSERT INTO questions(question_code) VALUES ($1) RETURNING id::text", fmt.Sprintf("goal-family-q-%d", i)).Scan(&question); err != nil {
			t.Fatal(err)
		}
		questions = append(questions, question)
		exec("INSERT INTO question_versions(question_id,version,question_type,text_content) VALUES ($1,1,'mcq','Reviewed fixture')", question)
		exec("INSERT INTO question_version_taxonomy(question_id,question_version,path_id,subject_id) VALUES ($1,1,$2,$3)", question, path, subject)
		if i != 4 {
			exec("INSERT INTO question_version_taxonomy_skills(question_id,question_version,skill_id) VALUES ($1,1,$2)", question, familySkill)
		}
		version := 1
		if i == 4 {
			version = 2
			exec("INSERT INTO question_versions(question_id,version,question_type,text_content) VALUES ($1,2,'mcq','Unreviewed revision')", question)
			exec("INSERT INTO question_version_taxonomy(question_id,question_version,path_id,subject_id) VALUES ($1,2,$2,$3)", question, path, subject)
		}
		if err := tx.QueryRow(ctx, `INSERT INTO mastery_evidence(student_id,evidence_type,source_attempt_id,assessment_id,assessment_version,
			question_id,question_version,path_id,subject_id,answered,is_correct,occurred_at)
			VALUES ($1,'assessment',$2,$3,1,$4,$5,$6,$7,true,true,$8) RETURNING id::text`,
			student, attempt, exam, question, version, path, subject, at).Scan(&evidence); err != nil {
			t.Fatal(err)
		}
		exec("INSERT INTO mastery_evidence_skills(evidence_id,skill_id) VALUES ($1,$2)", evidence, familySkill)
	}
	var foreignQuestion string
	if err := tx.QueryRow(ctx, "INSERT INTO questions(question_code) VALUES ('goal-family-outside') RETURNING id::text").Scan(&foreignQuestion); err != nil {
		t.Fatal(err)
	}
	exec("INSERT INTO question_versions(question_id,version,question_type,text_content) VALUES ($1,1,'mcq','Outside goal path')", foreignQuestion)
	exec("INSERT INTO question_version_taxonomy(question_id,question_version,path_id,subject_id) VALUES ($1,1,$2,$3)", foreignQuestion, otherPath, otherSubject)
	reject(mapFamily, goal, "family-v1", foreignQuestion, independent)
	// Current questions keep their tags on the question row until a later version
	// archives those tags. Curating them must not require a fake archived snapshot.
	var currentQuestion string
	if err := tx.QueryRow(ctx, "INSERT INTO questions(question_code,path_id,subject_id) VALUES ('goal-family-current',$1,$2) RETURNING id::text", path, subject).Scan(&currentQuestion); err != nil {
		t.Fatal(err)
	}
	exec("INSERT INTO question_versions(question_id,version,question_type,text_content) VALUES ($1,1,'mcq','Current reviewed question')", currentQuestion)
	exec("INSERT INTO question_skill_links(question_id,skill_id,relation_type) VALUES ($1,$2,'main')", currentQuestion, familySkill)
	exec(mapFamily, goal, "family-v2", currentQuestion, independent)
	const publishFamily = "UPDATE readiness_goal_versions SET published_by=$3,published_at=$4 WHERE goal_id=$1 AND version=$2"
	reject(publishFamily, goal, "family-v1", admin, at)
	for _, version := range []string{"family-v1", "family-v2"} {
		exec(mapFamily, goal, version, questions[0], family)
		exec(mapFamily, goal, version, questions[1], family)
		exec(mapFamily, goal, version, questions[3], independent)
		reject(publishFamily, goal, version, admin, at)
		exec("DELETE FROM readiness_goal_question_families WHERE goal_id=$1 AND version=$2 AND question_id=$3", goal, version, questions[3])
	}
	exec(mapFamily, goal, "family-v2", questions[2], independent)
	exec(publishFamily, goal, "family-v1", admin, at)
	exec(publishFamily, goal, "family-v2", admin, at)
	reject(mapFamily, goal, "family-v1", questions[2], independent)
	reject("UPDATE readiness_goal_question_families SET family_id=$4 WHERE goal_id=$1 AND version=$2 AND question_id=$3", goal, "family-v1", questions[0], independent)
	reject("DELETE FROM readiness_goal_question_families WHERE goal_id=$1 AND version=$2 AND question_id=$3", goal, "family-v1", questions[0])

	input.Goal.Version = "family-v1"
	sameFamily, err := comparePublishedCoverageGoal(ctx, tx, input)
	if err != nil || sameFamily.GoalCoverage.CoveredSkills != 0 || len(sameFamily.GoalCoverage.MissingSkills) != 1 ||
		sameFamily.GoalCoverage.MissingSkills[0].Reason != "INSUFFICIENT_EVIDENCE" {
		t.Fatalf("same-family variants and unreviewed question versions must not meet the threshold: %+v %v", sameFamily, err)
	}
	input.Goal.Version = "family-v2"
	distinctFamilies, err := comparePublishedCoverageGoal(ctx, tx, input)
	if err != nil || distinctFamilies.GoalCoverage.CoveredSkills != 1 || !reflect.DeepEqual(distinctFamilies.CurrentPath, sameFamily.CurrentPath) {
		t.Fatalf("an additional independent reviewed family should affect only goal coverage: %+v %v", distinctFamilies, err)
	}

	// The smart path must use the canonical linked topic, not an unrelated
	// name-derived guess. Preserve the historical unlinked code fallback only
	// while neither a skill nor its candidate topic has an explicit mapping.
	const legacyTopic = "00000000-0000-4000-8000-000000000081"
	const linkedParent = "00000000-0000-4000-8000-000000000082"
	const linkedTopic = "00000000-0000-4000-8000-000000000083"
	exec("INSERT INTO skill_progress(student_id,path_id,subject_id,skill_id,mastery,evidence_count,last_evidence_at) VALUES ($1,$2,$3,$4,0,3,$5)", student, path, subject, familySkill, at)
	exec("INSERT INTO foundation_topics(id,path_id,subject_id,code,title) VALUES ($1,$3,$4,'top_goal-family-skill','Legacy topic'),($2,$3,$4,'linked-parent','Parent')", legacyTopic, linkedParent, path, subject)
	exec("INSERT INTO foundation_topics(id,path_id,subject_id,parent_topic_id,code,title,is_visible) VALUES ($1,$2,$3,$4,'linked-topic','Canonical linked topic',true)", linkedTopic, path, subject, linkedParent)
	assertTopic := func(want string) {
		t.Helper()
		page, err := listSkillProgress(ctx, tx, student, path, subject, 1, 100)
		if err != nil {
			t.Fatal(err)
		}
		for _, row := range page.Items {
			if row.SkillID == familySkill {
				if row.TopicID != want {
					t.Fatalf("skill topic = %q, want %q", row.TopicID, want)
				}
				return
			}
		}
		t.Fatal("fixture progress missing")
	}
	assertTopic(legacyTopic)
	exec("INSERT INTO topic_skill_links(topic_id,skill_id,relation_type) VALUES ($1,$2,'primary')", linkedTopic, familySkill)
	assertTopic(linkedTopic)
	exec("UPDATE foundation_topics SET is_visible=false WHERE id=$1", linkedParent)
	assertTopic("")
	exec("UPDATE foundation_topics SET is_visible=true WHERE id=$1", linkedParent)
	assertTopic(linkedTopic)
	exec("UPDATE foundation_topics SET is_visible=false WHERE id=$1", linkedTopic)
	assertTopic("")

	// Future-dated source evidence must not raise current-path mastery or
	// confidence, and recomputing as-of must preserve the valid past mixed
	// into the same stored aggregate.
	exec("UPDATE mastery_evidence SET is_correct=false WHERE student_id=$1 AND question_id=$2", student, questions[0])
	futureRow := []learning.SkillProgress{{
		PathID: path, SubjectID: subject, SkillID: familySkill,
		Mastery: 100, EvidenceCount: 99, LastEvidenceAt: at.Add(5 * 24 * time.Hour),
	}}
	pastOnly, err := skillProgressAsOf(ctx, tx, student, path, subject, futureRow, at.Add(time.Second))
	if err != nil || len(pastOnly) != 1 || pastOnly[0].Mastery != 75 || pastOnly[0].EvidenceCount != 4 ||
		!pastOnly[0].LastEvidenceAt.Equal(at) {
		t.Fatalf("as-of source aggregate must keep only valid past: %+v %v", pastOnly, err)
	}
	var futureEvidence string
	if err := tx.QueryRow(ctx, `INSERT INTO mastery_evidence(student_id,evidence_type,source_attempt_id,assessment_id,assessment_version,
		question_id,question_version,path_id,subject_id,answered,is_correct,occurred_at)
		VALUES ($1,'practice',$2,$3,1,$4,1,$5,$6,true,true,$7) RETURNING id::text`,
		student, attempt, exam, questions[0], path, subject, at.Add(5*24*time.Hour)).Scan(&futureEvidence); err != nil {
		t.Fatal(err)
	}
	exec("INSERT INTO mastery_evidence_skills(evidence_id,skill_id) VALUES ($1,$2)", futureEvidence, familySkill)
	withFuture, err := skillProgressAsOf(ctx, tx, student, path, subject, futureRow, at.Add(time.Second))
	if err != nil || !reflect.DeepEqual(withFuture, pastOnly) {
		t.Fatalf("future source evidence changed as-of progress: past=%+v future=%+v err=%v", pastOnly, withFuture, err)
	}
	baselineReadiness := learning.MasteryReadinessInScope(pastOnly, 1, at.Add(time.Second))
	futureReadiness := learning.MasteryReadinessInScope(withFuture, 1, at.Add(time.Second))
	if futureReadiness != baselineReadiness {
		t.Fatalf("future source evidence changed readiness decision: %+v vs %+v", baselineReadiness, futureReadiness)
	}

	// A populated goal must not be destroyed by rolling the migration back.
	down, err := os.ReadFile("../../../../migrations/000105_published_coverage_goals.down.sql")
	if err != nil {
		t.Fatal(err)
	}
	body := strings.TrimSuffix(strings.TrimPrefix(strings.TrimSpace(string(down)), "BEGIN;"), "COMMIT;")
	probe, err := tx.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	_, err = probe.Exec(ctx, body)
	rollbackErr := probe.Rollback(ctx)
	if err == nil || !strings.Contains(err.Error(), "cannot discard stored goal revisions") || rollbackErr != nil {
		t.Fatalf("populated rollback must be blocked and the savepoint restored: %v, rollback: %v", err, rollbackErr)
	}
}
