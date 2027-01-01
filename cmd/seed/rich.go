package main

import (
	"context"
	"fmt"
	"log"

	"github.com/jackc/pgx/v5"
)

// Rich deterministic demo data: a second school (subset contract, for
// isolation/module-gate proof), full classes, parents, courses, lessons,
// questions in several workflow states, and entitlements. Every insert is
// an upsert on a fixed ID/code, so re-running the seed is a no-op for
// counts. Any failure is fatal: a partial demo seed must never announce
// success.

func demoID(group, n int) string {
	return fmt.Sprintf("018f0000-0000-7000-8%03d-%012d", group, n)
}

type richSeeder struct {
	ctx context.Context
	tx  pgx.Tx
}

func (s richSeeder) exec(label, sql string, args ...any) {
	if _, err := s.tx.Exec(s.ctx, sql, args...); err != nil {
		log.Fatalf("[seed] %s: %v", label, err)
	}
}

func (s richSeeder) user(id, email, name, phone, role, passwordHash string) {
	s.exec("rich user "+email, `
		INSERT INTO users (id, email, name, phone, password_hash, status, email_verified_at, created_at, updated_at)
		VALUES ($1::uuid, $2, $3, $4, $5, 'active', now(), now(), now())
		ON CONFLICT (lower(email)) WHERE email IS NOT NULL AND btrim(email) <> '' DO UPDATE SET
			name = EXCLUDED.name, phone = EXCLUDED.phone, status = 'active', updated_at = now()
			WHERE users.id = EXCLUDED.id`, id, email, name, phone, passwordHash)
	s.exec("rich role "+email, `
		INSERT INTO user_roles (user_id, role, created_at) VALUES ($1::uuid, $2, now())
		ON CONFLICT (user_id, role) DO NOTHING`, id, role)
}

func (s richSeeder) membership(schoolID, userID, role string) {
	s.exec("rich membership "+role, `
		INSERT INTO school_memberships (id, school_id, user_id, role, status, created_at, updated_at)
		VALUES (uuidv7(), $1::uuid, $2::uuid, $3, 'active', now(), now())
		ON CONFLICT (school_id, user_id, role) DO UPDATE SET status = 'active'`, schoolID, userID, role)
}

func seedRichDemo(ctx context.Context, tx pgx.Tx, passwordHash string) {
	s := richSeeder{ctx: ctx, tx: tx}
	school1 := "018f0000-0000-7000-9000-000000000001"
	school2 := demoID(900, 2)
	admin := "018f0000-0000-7000-8000-000000000001"
	teacher1 := "018f0000-0000-7000-8000-000000000004"
	qudratPath := "018f0000-0000-7000-a000-000000000001"
	quantSubject := "018f0000-0000-7000-b000-000000000001"
	verbalSubject := "018f0000-0000-7000-b000-000000000002"
	numSkill := "018f0000-0000-7000-c000-000000000001"
	geoSkill := "018f0000-0000-7000-c000-000000000002"

	// Second school with a subset contract (module gates + isolation).
	s.exec("school2", `
		INSERT INTO schools (id, code, name, status, created_at, updated_at)
		VALUES ($1::uuid, 'SCH-DEMO-02', 'مدارس الأفق التجريبية', 'active', now(), now())
		ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, status = 'active'`, school2)
	director2, supervisor2, teacher2 := demoID(801, 1), demoID(801, 2), demoID(801, 3)
	s.user(director2, "director2@demo.almeaa.local", "مدير مدرسة الأفق التجريبي", "966500000101", "school_admin", passwordHash)
	s.user(supervisor2, "supervisor2@demo.almeaa.local", "مشرف مدرسة الأفق التجريبي", "966500000102", "supervisor", passwordHash)
	s.user(teacher2, "teacher2@demo.almeaa.local", "معلم مدرسة الأفق التجريبي", "966500000103", "teacher", passwordHash)
	s.membership(school2, director2, "school_admin")
	s.membership(school2, supervisor2, "supervisor")
	s.membership(school2, teacher2, "teacher")
	s.exec("school2 contract", `
		INSERT INTO school_contracts (id, school_id, status, valid_from, valid_until, revision, created_by, updated_by, created_at, updated_at)
		VALUES ($1::uuid, $2::uuid, 'active', now() - interval '1 day', now() + interval '180 days', 1, $3::uuid, $3::uuid, now(), now())
		ON CONFLICT (school_id) DO UPDATE SET status = 'active'`, demoID(910, 2), school2, admin)
	for _, mod := range []string{"SCHOOL_CORE", "QUESTION_BANK", "SCHOOL_ASSESSMENTS"} {
		s.exec("school2 module "+mod, `
			INSERT INTO school_contract_modules (contract_id, module_code, enabled)
			SELECT id, $2, true FROM school_contracts WHERE school_id = $1::uuid
			ON CONFLICT (contract_id, module_code) DO UPDATE SET enabled = true`, school2, mod)
	}
	s.exec("director2 permissions", `
		INSERT INTO school_membership_permissions (membership_id, permission)
		SELECT sm.id, permission FROM school_memberships sm
		CROSS JOIN unnest(ARRAY['SCHOOL_OVERVIEW_VIEW','SCHOOL_REPORTS_AGGREGATE_VIEW','SCHOOL_STUDENTS_VIEW','SCHOOL_CLASSES_MANAGE','SCHOOL_TEACHERS_ASSIGN']) AS permission
		WHERE sm.school_id = $1::uuid AND sm.user_id = $2::uuid AND sm.role = 'school_admin' AND sm.status = 'active'
		ON CONFLICT (membership_id, permission) DO NOTHING`, school2, director2)
	s.exec("supervisor2 scope", `
		INSERT INTO school_supervisor_scopes (school_id, supervisor_user_id, scope_type, status)
		SELECT $1::uuid, $2::uuid, 'school', 'active'
		WHERE NOT EXISTS (SELECT 1 FROM school_supervisor_scopes
			WHERE school_id = $1::uuid AND supervisor_user_id = $2::uuid AND scope_type = 'school' AND status = 'active')`, school2, supervisor2)

	// Classes: school1 gets a second class; school2 gets one.
	class1 := "018f0000-0000-7000-9200-000000000001"
	class1b, class2 := demoID(920, 2), demoID(920, 3)
	for _, c := range []struct{ id, school, code, name string }{
		{class1b, school1, "CLS-VRB-01", "فصل اللفظي الأول"},
		{class2, school2, "CLS-DEMO-01", "فصل الأفق الأول"},
	} {
		s.exec("class "+c.code, `
			INSERT INTO classes (id, school_id, code, name, status, created_at, updated_at)
			VALUES ($1::uuid, $2::uuid, $3, $4, 'active', now(), now())
			ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, status = 'active'`, c.id, c.school, c.code, c.name)
	}
	s.exec("teacher2 assignment", `
		INSERT INTO teaching_assignments (school_id, teacher_id, class_id, subject_id, status)
		VALUES ($1::uuid, $2::uuid, $3::uuid, $4::uuid, 'active')
		ON CONFLICT (school_id, teacher_id, class_id, subject_id) DO UPDATE SET status = 'active'`,
		school2, teacher2, class2, quantSubject)
	s.exec("teacher1 verbal assignment", `
		INSERT INTO teaching_assignments (school_id, teacher_id, class_id, subject_id, status)
		VALUES ($1::uuid, $2::uuid, $3::uuid, $4::uuid, 'active')
		ON CONFLICT (school_id, teacher_id, class_id, subject_id) DO UPDATE SET status = 'active'`,
		school1, teacher1, class1b, verbalSubject)

	// Students: 29 more in school1 class1 (30 total with the base student,
	// enough for report aggregation/pagination), 12 in school2.
	studentIDs := []string{"018f0000-0000-7000-8000-000000000005"}
	for i := 1; i <= 29; i++ {
		id := demoID(810, i)
		s.user(id, fmt.Sprintf("student%02d@demo.almeaa.local", i),
			fmt.Sprintf("طالب تجريبي %02d", i), fmt.Sprintf("966500001%03d", i), "student", passwordHash)
		s.membership(school1, id, "student")
		s.exec("class membership", `
			INSERT INTO class_memberships (class_id, user_id, status) VALUES ($1::uuid, $2::uuid, 'active')
			ON CONFLICT (class_id, user_id) DO UPDATE SET status = 'active'`, class1, id)
		studentIDs = append(studentIDs, id)
	}
	for i := 1; i <= 12; i++ {
		id := demoID(820, i)
		s.user(id, fmt.Sprintf("horizon%02d@demo.almeaa.local", i),
			fmt.Sprintf("طالب أفق تجريبي %02d", i), fmt.Sprintf("966500002%03d", i), "student", passwordHash)
		s.membership(school2, id, "student")
		s.exec("class2 membership", `
			INSERT INTO class_memberships (class_id, user_id, status) VALUES ($1::uuid, $2::uuid, 'active')
			ON CONFLICT (class_id, user_id) DO UPDATE SET status = 'active'`, class2, id)
	}

	// Parents: one with two children in school1, one in school2.
	parent2, parent3 := demoID(830, 1), demoID(830, 2)
	s.user(parent2, "parent2@demo.almeaa.local", "ولي أمر تجريبي لطالبين", "966500000201", "parent", passwordHash)
	s.user(parent3, "parent3@demo.almeaa.local", "ولي أمر أفق تجريبي", "966500000202", "parent", passwordHash)
	for _, rel := range []struct{ parent, student, school string }{
		{parent2, demoID(810, 1), school1},
		{parent2, demoID(810, 2), school1},
		{parent3, demoID(820, 1), school2},
	} {
		s.exec("parent relationship", `
			INSERT INTO parent_student_relationships (id, parent_user_id, student_user_id, school_id, status, source, created_at, updated_at)
			VALUES (uuidv7(), $1::uuid, $2::uuid, $3::uuid, 'active', 'admin', now(), now())
			ON CONFLICT DO NOTHING`, rel.parent, rel.student, rel.school)
	}

	// Demo main skills with sub-skills. They must not hang under the core
	// seeded mains (NUM/GEO/RC): taxonomy validation requires a sub link
	// whenever the chosen main has active sub-skills, and the core mains
	// are the main-only fixture contract for authoring journeys and for
	// the demo questions below.
	for _, sk := range []struct{ id, subject, code, name string }{
		{demoID(841, 1), quantSubject, "DEMO-QNT-SKILL", "مهارة كمية تجريبية"},
		{demoID(841, 2), verbalSubject, "DEMO-VRB-SKILL", "مهارة لفظية تجريبية"},
	} {
		s.exec("demo main skill "+sk.code, `
			INSERT INTO skills (id, subject_id, code, name, description, kind, status, sort_order, created_at, updated_at)
			VALUES ($1::uuid, $2::uuid, $3, $4, $4, 'main', 'active', 9, now(), now())
			ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, status = 'active'`,
			sk.id, sk.subject, sk.code, sk.name)
	}
	for _, sk := range []struct{ id, subject, parent, code, name string }{
		{demoID(840, 1), quantSubject, demoID(841, 1), "NUM-ADD", "الجمع والطرح"},
		{demoID(840, 2), quantSubject, demoID(841, 1), "GEO-TRI", "المثلثات"},
		{demoID(840, 3), verbalSubject, demoID(841, 2), "RC-MAIN", "الفكرة الرئيسة"},
	} {
		s.exec("subskill "+sk.code, `
			INSERT INTO skills (id, subject_id, parent_skill_id, code, name, description, kind, status, sort_order, created_at, updated_at)
			VALUES ($1::uuid, $2::uuid, $3::uuid, $4, $5, $5, 'sub', 'active', 1, now(), now())
			ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, subject_id = EXCLUDED.subject_id, parent_skill_id = EXCLUDED.parent_skill_id, status = 'active'`,
			sk.id, sk.subject, sk.parent, sk.code, sk.name)
	}

	// Courses + modules + lessons (approved/visible and one draft).
	course1, course2 := demoID(850, 1), demoID(850, 2)
	for _, c := range []struct {
		id, subject, title, status string
		visible                    bool
	}{
		{course1, quantSubject, "تأسيس الكمي التجريبي", "approved", true},
		{course2, verbalSubject, "تأسيس اللفظي التجريبي (مسودة)", "draft", false},
	} {
		s.exec("course "+c.title, `
			INSERT INTO courses (id, path_id, subject_id, title, description, instructor_name, duration_minutes, level,
				owner_type, created_by, assigned_teacher_id, workflow_status, approved_by, approved_at, is_visible, is_published, published_by, published_at, created_at, updated_at)
			VALUES ($1::uuid, $2::uuid, $3::uuid, $4, 'دورة بيانات تجريبية محلية', 'معلم تجريبي', 120, 'beginner',
				'platform', $5::uuid, $6::uuid, $7, $5::uuid, now(), $8, $8, $5::uuid, CASE WHEN $8 THEN now() END, now(), now())
			ON CONFLICT (id) DO UPDATE SET title = EXCLUDED.title, workflow_status = EXCLUDED.workflow_status, is_visible = EXCLUDED.is_visible, is_published = EXCLUDED.is_published, published_at = EXCLUDED.published_at`,
			c.id, qudratPath, c.subject, c.title, admin, teacher1, c.status, c.visible)
		moduleID := demoID(851, 1)
		if c.id == course2 {
			moduleID = demoID(851, 2)
		}
		s.exec("course module", `
			INSERT INTO course_modules (id, course_id, title, sort_order, status, created_at, updated_at)
			VALUES ($1::uuid, $2::uuid, 'الوحدة الأولى', 1, 'active', now(), now())
			ON CONFLICT (id) DO UPDATE SET title = EXCLUDED.title`, moduleID, c.id)
		for i := 1; i <= 3; i++ {
			lessonID := demoID(852, i)
			if c.id == course2 {
				lessonID = demoID(853, i)
			}
			s.exec("lesson", `
				INSERT INTO lessons (id, path_id, subject_id, title, lesson_type, content_text, duration_seconds,
					owner_type, created_by, assigned_teacher_id, workflow_status, approved_by, approved_at, is_visible, created_at, updated_at)
				VALUES ($1::uuid, $2::uuid, $3::uuid, $4, 'text', 'محتوى درس تجريبي محلي', 600,
					'platform', $5::uuid, $6::uuid, $7, $5::uuid, now(), $8, now(), now())
				ON CONFLICT (id) DO UPDATE SET title = EXCLUDED.title, workflow_status = EXCLUDED.workflow_status`,
				lessonID, qudratPath, c.subject, fmt.Sprintf("درس تجريبي %d", i), admin, teacher1, c.status, c.visible)
			s.exec("course lesson link", `
				INSERT INTO course_lessons (module_id, lesson_id, sort_order, is_preview, created_at)
				VALUES ($1::uuid, $2::uuid, $3, $4, now())
				ON CONFLICT (module_id, lesson_id) DO UPDATE SET sort_order = EXCLUDED.sort_order`,
				moduleID, lessonID, i, i == 1)
		}
	}

	// Questions: 10 approved, 1 pending, 1 draft. Synthetic arithmetic only.
	statuses := []string{"approved", "approved", "approved", "approved", "approved", "approved", "approved", "approved", "approved", "approved", "pending_review", "draft"}
	for i, status := range statuses {
		n := i + 1
		qid := demoID(860, n)
		code := fmt.Sprintf("DEMO-QNT-%03d", n)
		skill := numSkill
		if n%3 == 0 {
			skill = geoSkill
		}
		published := "NULL"
		if status == "approved" {
			published = "1"
		}
		s.exec("question "+code, fmt.Sprintf(`
			INSERT INTO questions (id, question_code, current_version, published_version, workflow_status, owner_type,
				created_by, path_id, subject_id, assigned_teacher_id, approved_by, approved_at, created_at, updated_at)
			VALUES ($1::uuid, $2, 1, %s, $3, 'platform', $4::uuid, $5::uuid, $6::uuid, $7::uuid, $4::uuid, now(), now(), now())
			ON CONFLICT (id) DO UPDATE SET workflow_status = EXCLUDED.workflow_status, published_version = EXCLUDED.published_version`, published),
			qid, code, status, admin, qudratPath, quantSubject, teacher1)
		s.exec("question version "+code, `
			INSERT INTO question_versions (question_id, version, question_type, text_content, correct_option_index,
				explanation, hint, solving_strategy, difficulty, exam_type, created_by, created_at)
			VALUES ($1::uuid, 1, 'mcq', $2, 0, 'شرح تجريبي', 'تلميح تجريبي', 'طريقة حل تجريبية', 'easy', 'qudrat', $3::uuid, now())
			ON CONFLICT (question_id, version) DO UPDATE SET text_content = EXCLUDED.text_content`,
			qid, fmt.Sprintf("ما ناتج %d + %d؟", n, n), admin)
		for opt := 0; opt < 4; opt++ {
			s.exec("question option", `
				INSERT INTO question_options (question_id, version, option_index, option_text)
				VALUES ($1::uuid, 1, $2, $3)
				ON CONFLICT (question_id, version, option_index) DO UPDATE SET option_text = EXCLUDED.option_text`,
				qid, opt, fmt.Sprintf("%d", 2*n+opt))
		}
		s.exec("question skill link", `
			INSERT INTO question_skill_links (question_id, skill_id, relation_type, created_at)
			VALUES ($1::uuid, $2::uuid, 'main', now())
			ON CONFLICT (question_id, skill_id) DO NOTHING`, qid, skill)
	}

	// Entitlements: real commerce product + entitlements for five students.
	product1 := demoID(860, 1)
	s.exec("commerce product", `
		INSERT INTO commerce_products (id, code, product_type, name, description, status, access_mode, price_minor, currency, course_id, is_visible, created_by, created_at, updated_at)
		VALUES ($1::uuid, 'DEMO-QNT-001', 'course', 'تأسيس الكمي التجريبي', 'منتج بيانات تجريبية محلية', 'active', 'free', 0, 'SAR', $2::uuid, true, $3::uuid, now(), now())
		ON CONFLICT (id) DO UPDATE SET status = 'active', is_visible = true, updated_at = now()`, product1, course1, admin)
	for i := 0; i < 5; i++ {
		s.exec("commerce entitlement", `
			INSERT INTO commerce_entitlements (id, subject_type, user_id, product_id, source_type, source_id, status, granted_by_user_id, starts_at, expires_at, idempotency_key, created_at, updated_at)
			VALUES ($1::uuid, 'user', $2::uuid, $3::uuid, 'admin_manual', 'demo-seed', 'active', $4::uuid, now(), now() + interval '365 days', $5, now(), now())
			ON CONFLICT (idempotency_key) DO UPDATE SET status = 'active', starts_at = LEAST(commerce_entitlements.starts_at, now()), expires_at = now() + interval '365 days', revoked_at = NULL, updated_at = now()`,
			demoID(870, i+1), studentIDs[i], product1, admin, fmt.Sprintf("demo-seed-course1-student-%d", i+1))
	}

	fmt.Println("[seed] Rich demo data seeded: 2 schools, 30+12 students, courses/lessons, 12 questions (10 approved).")
}
