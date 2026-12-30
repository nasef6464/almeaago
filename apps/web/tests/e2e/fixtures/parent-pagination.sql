-- Synthetic accepted-result history for the disposable parent browser fixture only.
-- Not a production data migration. Run after seed and other role journeys.
BEGIN;
DO $$
BEGIN
  IF current_database() NOT IN ('qf_factory_isolated', 'almeaa_parent_pagination_test') THEN
    RAISE EXCEPTION 'Parent pagination fixture requires a dedicated disposable test DB';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM users u JOIN parent_student_relationships r ON r.student_user_id=u.id
    JOIN users p ON p.id=r.parent_user_id
    WHERE u.id='018f0000-0000-7000-8000-000000000005' AND u.email='student@almeaa.com'
      AND p.email='parent@almeaa.com' AND r.status='active'
  ) THEN
    RAISE EXCEPTION 'Expected synthetic test relationship not present';
  END IF;
  IF EXISTS(SELECT 1 FROM assessments WHERE assessment_code='T4-PARENT-HISTORY-TEST') THEN
    RAISE EXCEPTION 'Fixture already present; use a fresh test DB';
  END IF;
END $$;
INSERT INTO paths(code,name) VALUES('T4-PARENT-HISTORY-TEST','مسار اصطناعي لاختبار الصفحات');
INSERT INTO subjects(path_id,code,name)
SELECT id,'T4-PARENT-HISTORY-TEST','مادة اصطناعية' FROM paths WHERE code='T4-PARENT-HISTORY-TEST';
INSERT INTO assessments(assessment_code,is_visible) VALUES('T4-PARENT-HISTORY-TEST',false);
INSERT INTO assessment_versions(assessment_id,version,title,path_id,subject_id,assessment_kind,normal_mode,max_attempts)
SELECT a.id,1,'نتيجة اصطناعية لاختبار الصفحات',p.id,s.id,'normal','exam',25
FROM assessments a, paths p JOIN subjects s ON s.path_id=p.id
WHERE a.assessment_code='T4-PARENT-HISTORY-TEST' AND p.code='T4-PARENT-HISTORY-TEST';
WITH inserted AS (
  INSERT INTO assessment_attempts(assessment_id,assessment_version,student_id,attempt_number,status,started_at,submitted_at)
  SELECT a.id,1,'018f0000-0000-7000-8000-000000000005',n,'submitted',
    now() - (32-n)*interval '1 day' - interval '5 min',now() - (32-n)*interval '1 day'
  FROM assessments a CROSS JOIN generate_series(1,21) AS n
  WHERE a.assessment_code='T4-PARENT-HISTORY-TEST'
  RETURNING id,assessment_id,assessment_version,student_id,submitted_at
)
INSERT INTO assessment_results(attempt_id,assessment_id,assessment_version,student_id,score,total_questions,correct_answers,wrong_answers,unanswered,passed,time_spent_seconds,finalized_at)
SELECT id,assessment_id,assessment_version,student_id,80,10,8,2,0,true,300,submitted_at FROM inserted;
COMMIT;
