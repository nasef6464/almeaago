package postgres

import org "github.com/nasef6464/almeaago/internal/organizations/domain"

// All dimensions derive from the same latest school-assigned submitted result.
// Distinct subject/skill classification is persisted mastery evidence, never the
// mutable today-question taxonomy. The attempt's pinned revision supplies only
// section membership and a version integrity check. Missing evidence remains
// missing and does not count as either an incorrect or unanswered response.
const directorAssessmentEvidenceSQL = `
, expected_sections AS (
    SELECT l.attempt_id,count(q.question_id) FILTER (WHERE q.section_id IS NOT NULL)::int AS expected
    FROM latest l LEFT JOIN assessment_version_questions q ON q.assessment_id=l.assessment_id
      AND q.assessment_version=l.assessment_version
    GROUP BY l.attempt_id
), evidence AS MATERIALIZED (
    SELECT e.id,l.attempt_id,e.subject_id,sub.name AS subject_name,q.section_id,s.title AS section_name,
       e.answered,e.is_correct
    FROM latest l JOIN mastery_evidence e ON e.source_attempt_id=l.attempt_id
      AND e.student_id=l.student_id AND e.assessment_id=l.assessment_id
      AND e.assessment_version=l.assessment_version AND e.evidence_type='assessment'
      AND e.self_attempt_id IS NULL AND e.review_submission_id IS NULL
    JOIN assessment_versions v ON v.assessment_id=l.assessment_id AND v.version=l.assessment_version
    JOIN assessment_version_questions q ON q.assessment_id=l.assessment_id
      AND q.assessment_version=l.assessment_version AND q.question_id=e.question_id
    LEFT JOIN assessment_attempt_question_overrides qo ON qo.attempt_id=l.attempt_id
      AND qo.assessment_id=q.assessment_id AND qo.assessment_version=q.assessment_version AND qo.question_id=q.question_id
    JOIN subjects sub ON sub.id=e.subject_id AND sub.path_id=e.path_id
    LEFT JOIN assessment_sections s ON s.id=q.section_id AND s.assessment_id=q.assessment_id
      AND s.assessment_version=q.assessment_version
    WHERE e.question_version=COALESCE(qo.question_version,q.question_version)
      AND e.path_id=v.path_id AND (v.subject_id IS NULL OR v.subject_id=e.subject_id)
), evidenced_skills AS MATERIALIZED (
    SELECT e.*,sk.id AS skill_id,sk.name AS skill_name
    FROM evidence e JOIN mastery_evidence_skills links ON links.evidence_id=e.id
    JOIN skills sk ON sk.id=links.skill_id AND sk.subject_id=e.subject_id
), skill_questions AS (
    SELECT DISTINCT id FROM evidenced_skills
), evidence_by_attempt AS (
    SELECT l.attempt_id,l.total_questions,l.correct_answers,l.wrong_answers,l.unanswered,x.expected AS sections_expected,
      count(e.id)::int AS measured,
      count(e.id) FILTER (WHERE e.answered AND e.is_correct)::int AS measured_correct,
      count(e.id) FILTER (WHERE e.answered AND NOT e.is_correct)::int AS measured_wrong,
      count(e.id) FILTER (WHERE NOT e.answered)::int AS measured_unanswered,
      count(e.id) FILTER (WHERE e.section_id IS NOT NULL)::int AS measured_sections,
      count(sk.id)::int AS measured_skills
    FROM latest l JOIN expected_sections x ON x.attempt_id=l.attempt_id
    LEFT JOIN evidence e ON e.attempt_id=l.attempt_id LEFT JOIN skill_questions sk ON sk.id=e.id
    GROUP BY l.attempt_id,l.total_questions,l.correct_answers,l.wrong_answers,l.unanswered,x.expected
), coverage_payload AS (
    SELECT jsonb_build_object(
      'subjects',jsonb_build_object(
        'completed',count(*),'withEvidence',count(*) FILTER (WHERE measured>0),
        'complete',COALESCE(bool_and(measured=total_questions AND measured_correct=correct_answers AND measured_wrong=wrong_answers AND measured_unanswered=unanswered),true),
        'questionsExpected',COALESCE(sum(total_questions),0),'questionsWithEvidence',COALESCE(sum(measured),0)),
      'sections',jsonb_build_object(
        'completed',count(*) FILTER (WHERE sections_expected>0),
        'withEvidence',count(*) FILTER (WHERE measured_sections>0),
        'complete',COALESCE(bool_and(measured_sections=sections_expected),true),
        'questionsExpected',COALESCE(sum(sections_expected),0),'questionsWithEvidence',COALESCE(sum(measured_sections),0)),
      'skills',jsonb_build_object(
        'completed',count(*),'withEvidence',count(*) FILTER (WHERE measured_skills>0),
        'complete',COALESCE(bool_and(measured_skills=total_questions),true),
        'questionsExpected',COALESCE(sum(total_questions),0),'questionsWithEvidence',COALESCE(sum(measured_skills),0))
    ) AS payload FROM evidence_by_attempt
), classified AS (
    SELECT 'subjects'::text AS kind,subject_id AS id,subject_name AS name,
       subject_id,attempt_id,answered,is_correct FROM evidence
    UNION ALL
    SELECT 'sections',section_id,section_name,subject_id,attempt_id,answered,is_correct
      FROM evidence WHERE section_id IS NOT NULL
    UNION ALL
    SELECT 'skills',skill_id,skill_name,subject_id,attempt_id,answered,is_correct FROM evidenced_skills
), grouped AS (
    SELECT kind,id,name,subject_id,count(DISTINCT attempt_id)::int AS evidence_attempts,
       count(*)::int AS total_questions,count(*) FILTER (WHERE answered)::int AS answered,
       count(*) FILTER(WHERE answered AND is_correct)::int AS correct,
       count(*) FILTER(WHERE answered AND NOT is_correct)::int AS wrong,
       count(*) FILTER(WHERE NOT answered)::int AS unanswered
    FROM classified GROUP BY kind,id,name,subject_id
), rendered AS (
    SELECT kind,id,name,subject_id,jsonb_build_object(
      'id',id::text,'name',name,'subjectId',subject_id::text,'evidenceAttempts',evidence_attempts,
      'totalQuestions',total_questions,'answered',answered,'correctAnswers',correct,
      'wrongAnswers',wrong,'unanswered',unanswered,
      'accuracy',round(correct::numeric*100/NULLIF(answered,0),2)
    ) AS item FROM grouped
), dimension_payload AS (
    SELECT jsonb_build_object('coverage',c.payload,
      'subjects',COALESCE((SELECT jsonb_agg(item ORDER BY name,id) FROM rendered WHERE kind='subjects'),'[]'::jsonb),
      'sections',COALESCE((SELECT jsonb_agg(item ORDER BY name,id,subject_id) FROM rendered WHERE kind='sections'),'[]'::jsonb),
      'skills',COALESCE((SELECT jsonb_agg(item ORDER BY name,id,subject_id) FROM rendered WHERE kind='skills'),'[]'::jsonb)
    ) AS payload FROM coverage_payload c
)
`

type directorAssessmentEvidence struct {
	Coverage struct {
		Subjects org.DirectorAssessmentEvidenceCoverage
		Sections org.DirectorAssessmentEvidenceCoverage
		Skills   org.DirectorAssessmentEvidenceCoverage
	}
	Subjects []org.DirectorAssessmentMeasuredDimension
	Sections []org.DirectorAssessmentMeasuredDimension
	Skills   []org.DirectorAssessmentMeasuredDimension
}

func applyDirectorAssessmentEvidence(report *org.DirectorAssessmentReport, evidence directorAssessmentEvidence) {
	report.Coverage.Subjects = evidence.Coverage.Subjects
	report.Coverage.Sections = evidence.Coverage.Sections
	report.Coverage.Skills = evidence.Coverage.Skills
	report.Coverage.MissingEvidence = []string{}
	if !report.Coverage.Subjects.Complete {
		report.Coverage.MissingEvidence = append(report.Coverage.MissingEvidence, "subject_totals")
	}
	if !report.Coverage.Sections.Complete {
		report.Coverage.MissingEvidence = append(report.Coverage.MissingEvidence, "section_totals")
	}
	if !report.Coverage.Skills.Complete {
		report.Coverage.MissingEvidence = append(report.Coverage.MissingEvidence, "skill_totals")
	}
	report.Coverage.Complete = len(report.Coverage.MissingEvidence) == 0
	report.Subjects = evidence.Subjects
	report.Sections = evidence.Sections
	report.Skills = evidence.Skills
	report.SubjectBreakdowns = make([]org.DirectorAssessmentSubjectBreakdown, 0, len(evidence.Subjects))
	bySubject := map[string]int{}
	for _, subject := range evidence.Subjects {
		bySubject[subject.ID] = len(report.SubjectBreakdowns)
		report.SubjectBreakdowns = append(report.SubjectBreakdowns, org.DirectorAssessmentSubjectBreakdown{Subject: subject, Sections: []org.DirectorAssessmentMeasuredDimension{}, Skills: []org.DirectorAssessmentMeasuredDimension{}})
	}
	for _, section := range evidence.Sections {
		if i, ok := bySubject[section.SubjectID]; ok {
			report.SubjectBreakdowns[i].Sections = append(report.SubjectBreakdowns[i].Sections, section)
		}
	}
	for _, skill := range evidence.Skills {
		if i, ok := bySubject[skill.SubjectID]; ok {
			report.SubjectBreakdowns[i].Skills = append(report.SubjectBreakdowns[i].Skills, skill)
		}
	}
}
