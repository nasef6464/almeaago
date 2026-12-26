import { expect, test } from '@playwright/test';

test('course authoring reuses a saved central assessment and its exact lesson across reload and placement failure', async ({ page }) => {
  const course = {id:'course-1',pathId:'path-1',subjectId:'sub-1',title:'الدورة',workflowStatus:'approved',isPublished:true,isVisible:true,revision:1,level:'beginner',presentation:{},skillIds:[]};
  let assessment: Record<string, unknown> | null = null;
  let placement: Record<string, unknown> | null = null;
  let creates=0, placementAttempts=0;
  await page.route('**/api/v1/taxonomy/bootstrap?phase=full',r=>r.fulfill({json:{paths:[{id:'path-1',name:'مسار'}],subjects:[{id:'sub-1',pathId:'path-1',name:'مادة'}],skills:[]}}));
  await page.route('**/api/v1/courses/course-1',r=>r.fulfill({json:{course}}));
  await page.route('**/api/v1/courses/course-1/modules',r=>r.fulfill({json:{modules:[{id:'m1',courseId:'course-1',title:'قسم',status:'active',sortOrder:1,lessons:[{lessonId:'l1',lessonTitle:'درس أصلي',sortOrder:1,isPreview:false}]}]}}));
  await page.route('**/api/v1/lessons?*',r=>r.fulfill({json:{items:[],hasMore:false}}));
  await page.route('**/api/v1/assessments?*',r=>r.fulfill({json:{items:[],hasMore:false}}));
  await page.route('**/api/v1/assessments',r=>{
    creates++;
    const body=r.request().postDataJSON();
    expect(body.version).toMatchObject({pathId:'path-1',subjectId:'sub-1',normalMode:'practice',accessType:'course_only'});
    assessment={...body,id:'a1',workflowStatus:'draft',isPublished:false,revision:1,currentVersion:1};
    return r.fulfill({status:201,json:{assessment}});
  });
  await page.route('**/api/v1/assessments/a1',r=>r.fulfill({json:{assessment}}));
  await page.route('**/api/v1/assessments/a1/placements*',r=>{
    if(r.request().method()==='GET')return r.fulfill({json:{publishedVersion:1,items:placement?[placement]:[],hasMore:false}});
    placementAttempts++;
    expect(r.request().postDataJSON()).toMatchObject({courseId:'course-1',lessonId:'l1',pathId:'path-1',subjectId:'sub-1',slot:'course'});
    if(placementAttempts===1)return r.fulfill({status:503,json:{message:'تعذر الربط مؤقتًا'}});
    placement={...r.request().postDataJSON(),id:'p1',assessmentId:'a1',assessmentVersion:1,updatedAt:'2026-12-26T00:00:00Z'};
    return r.fulfill({status:201,json:{placement}});
  });
  await page.goto('/tests/e2e/fixtures/course-editor-files.html');
  await page.getByRole('button',{name:'اختبارات وتدريبات: درس أصلي'}).click();
  await page.getByRole('button',{name:'إنشاء تدريب جديد'}).click();
  await expect(page.getByLabel('مسار الاختبار')).toBeDisabled();
  await expect(page.getByLabel('مادة الاختبار')).toBeDisabled();
  await page.getByPlaceholder(/مثال: EXAM-TAH-PHYS-01/).fill('COURSE-PRACTICE');
  await page.getByPlaceholder(/مثال: الاختبار المحاكي الشامل/).fill('تدريب محفوظ');
  await page.getByRole('button',{name:'حفظ الاختبار',exact:true}).click();
  await expect(page.getByText('تدريب محفوظ — مسودة')).toBeVisible();
  await expect(page.getByRole('button',{name:'اختيار الاختبار المنشور للربط'})).toHaveCount(0);
  await page.reload();
  await page.getByRole('button',{name:/الاختبارات المرتبطة/}).click();
  await expect(page.getByText('تدريب محفوظ — مسودة')).toBeVisible();
  assessment={...assessment!,workflowStatus:'pending_review',revision:2};
  await page.getByRole('button',{name:'تحديث حالة الاختبار'}).click();
  await expect(page.getByText('تدريب محفوظ — بانتظار المراجعة')).toBeVisible();
  await expect(page.getByRole('button',{name:'تفعيل التدريب في الدورة'})).toHaveCount(0);
  assessment={...assessment!,workflowStatus:'approved',isPublished:true,isVisible:true,revision:4};
  await page.getByRole('button',{name:'تحديث حالة الاختبار'}).click();
  await page.getByRole('button',{name:'اختيار الاختبار المنشور للربط'}).click();
  await expect(page.getByLabel('مكان الاختبار في الدورة')).toHaveValue('l1');
  await expect(page.getByLabel('اختبار الدورة')).toHaveValue('a1');
  await page.getByRole('button',{name:'تفعيل التدريب في الدورة'}).click();
  await expect(page.getByRole('alert')).toContainText('تعذر الربط مؤقتًا');
  await page.getByRole('button',{name:'تفعيل التدريب في الدورة'}).click();
  await expect(page.getByText('ظاهر للطلاب',{exact:true})).toBeVisible();
  expect(creates).toBe(1);
  expect(placementAttempts).toBe(2);
});

for (const committed of [true, false]) {
  test(`uncertain central assessment save reconciles the exact code (committed=${committed})`, async ({ page }) => {
    const course = {id:'course-1',pathId:'path-1',subjectId:'sub-1',title:'الدورة',workflowStatus:'approved',isPublished:true,isVisible:true,revision:1,level:'beginner',presentation:{},skillIds:[]};
    let assessment: Record<string, unknown> | null = null;
    let posts = 0;
    await page.route('**/api/v1/taxonomy/bootstrap?phase=full',r=>r.fulfill({json:{paths:[{id:'path-1',name:'مسار'}],subjects:[{id:'sub-1',pathId:'path-1',name:'مادة'}],skills:[]}}));
    await page.route('**/api/v1/courses/course-1',r=>r.fulfill({json:{course}}));
    await page.route('**/api/v1/courses/course-1/modules',r=>r.fulfill({json:{modules:[]}}));
    await page.route('**/api/v1/lessons?*',r=>r.fulfill({json:{items:[],hasMore:false}}));
    await page.route('**/api/v1/assessments?*',r=>{
      const query=new URL(r.request().url()).searchParams;
      if(query.get('search')==='EXACT-CODE') {
        expect(query.get('pathId')).toBe('path-1');
        expect(query.get('subjectId')).toBe('sub-1');
      }
      return r.fulfill({json:{items:query.get('search')==='EXACT-CODE' && assessment?[{...assessment,pathId:'path-1',subjectId:'sub-1',title:'تدريب محفوظ'}]:[],hasMore:false}});
    });
    await page.route('**/api/v1/assessments',r=>{
      posts++;
      const body=r.request().postDataJSON();
      expect(body.code).toBe('EXACT-CODE');
      if(posts===1) {
        if(committed) assessment={...body,id:'a1',workflowStatus:'draft',isPublished:false,revision:1,currentVersion:1};
        return r.fulfill({status:503,json:{message:'تعذر تأكيد الحفظ'}});
      }
      expect(assessment).toBeNull();
      assessment={...body,id:'a1',workflowStatus:'draft',isPublished:false,revision:1,currentVersion:1};
      return r.fulfill({status:201,json:{assessment}});
    });
    await page.route('**/api/v1/assessments/a1',r=>r.fulfill({json:{assessment}}));
    await page.goto('/tests/e2e/fixtures/course-editor-files.html');
    await page.getByRole('button',{name:/الاختبارات المرتبطة/}).click();
    await page.getByRole('button',{name:'إنشاء تدريب جديد'}).click();
    const codeInput=page.getByPlaceholder(/مثال: EXAM-TAH-PHYS-01/);
    await codeInput.fill('EXACT-CODE');
    await page.getByPlaceholder(/مثال: الاختبار المحاكي الشامل/).fill('تدريب محفوظ');
    await page.getByRole('button',{name:'حفظ الاختبار',exact:true}).click();
    await expect(page.getByText(/تعذر تأكيد نتيجة الحفظ/)).toBeVisible();
    await expect(page.getByRole('button',{name:'حفظ الاختبار',exact:true})).toBeDisabled();
    await page.getByRole('button',{name:'العودة إلى اختبارات الدورة'}).click();
    if(committed) {
      await expect(page.getByText('تدريب محفوظ — مسودة')).toBeVisible();
      await expect(page.getByRole('button',{name:'إعادة الإنشاء بالكود نفسه'})).toHaveCount(0);
      expect(posts).toBe(1);
    } else {
      await expect(page.getByText(/لم يعثر المركز على اختبار بهذا الكود/)).toBeVisible();
      await page.getByRole('button',{name:'إعادة الإنشاء بالكود نفسه'}).click();
      await expect(codeInput).toHaveValue('EXACT-CODE');
      await expect(codeInput).toBeDisabled();
      await page.getByPlaceholder(/مثال: الاختبار المحاكي الشامل/).fill('تدريب محفوظ');
      await page.getByRole('button',{name:'حفظ الاختبار',exact:true}).click();
      await expect(page.getByText('تدريب محفوظ — مسودة')).toBeVisible();
      expect(posts).toBe(2);
    }
  });
}

for (const status of [503,409]) {
  test(`placement response ${status} reconciles a persisted exact current placement without a second write`, async ({ page }) => {
    const course={id:'course-1',pathId:'path-1',subjectId:'sub-1',title:'دورة',workflowStatus:'approved',isPublished:true,isVisible:true,revision:1,level:'beginner',presentation:{},skillIds:[]};
    const old={id:'old',assessmentId:'a1',assessmentVersion:1,slot:'course',courseId:'course-1',pathId:'path-1',subjectId:'sub-1',lessonId:'',topicId:'',accessType:'inherit',isVisible:true,sortOrder:0};
    const rows=[old];
    let posts=0;
    await page.route('**/api/v1/taxonomy/bootstrap?phase=full',r=>r.fulfill({json:{paths:[{id:'path-1',name:'مسار'}],subjects:[{id:'sub-1',pathId:'path-1',name:'مادة'}],skills:[]}}));
    await page.route('**/api/v1/courses/course-1',r=>r.fulfill({json:{course}}));
    await page.route('**/api/v1/courses/course-1/modules',r=>r.fulfill({json:{modules:[]}}));
    await page.route('**/api/v1/lessons?*',r=>r.fulfill({json:{items:[],hasMore:false}}));
    await page.route('**/api/v1/assessments?*',r=>r.fulfill({json:{items:[{id:'a1',title:'اختبار',pathId:'path-1',subjectId:'sub-1',workflowStatus:'approved',isPublished:true,isVisible:true,kind:'normal',normalMode:'exam'}],hasMore:false}}));
    await page.route('**/api/v1/assessments/a1/placements*',r=>{
      if(r.request().method()==='GET')return r.fulfill({json:{publishedVersion:2,items:rows,hasMore:false}});
      posts++;
      rows.push({...old,...r.request().postDataJSON(),id:'new',assessmentVersion:2});
      return r.fulfill({status,json:{message:'تعذر تأكيد الربط'}});
    });
    await page.goto('/tests/e2e/fixtures/course-editor-files.html');
    await page.getByRole('button',{name:/الاختبارات المرتبطة/}).click();
    await page.getByLabel('اختبار الدورة').selectOption('a1');
    await expect(page.getByText(/الإصدار السابق 1/)).toBeVisible();
    await page.getByRole('button',{name:'تفعيل الاختبار في الدورة'}).click();
    await expect(page.getByText('تم تأكيد ربط الاختبار من الموضع المحفوظ.')).toBeVisible();
    await expect(page.getByText('ظاهر للطلاب',{exact:true})).toBeVisible();
    await expect(page.getByText(/الإصدار السابق 1/)).toBeVisible();
    await expect(page.getByRole('button',{name:'تفعيل الاختبار في الدورة'})).toHaveCount(0);
    expect(posts).toBe(1);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toEqual(old);
  });
}
