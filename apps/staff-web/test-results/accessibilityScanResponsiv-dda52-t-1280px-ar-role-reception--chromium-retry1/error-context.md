# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: accessibilityScanResponsive.spec.ts >> WCAG 2.2 AA: schedule-book /schedule/book at 1280px (ar) [role reception]
- Location: e2e/accessibilityScanResponsive.spec.ts:453:7

# Error details

```
Error: serious/critical WCAG 2.2 AA violations at route /schedule/book | desktop 1280px | ar-rtl | project chromium | role reception

expect(received).toEqual(expected) // deep equality

- Expected  - 1
+ Received  + 3

- Array []
+ Array [
+   "target-size: All touch targets must be 24px large, or leave sufficient space",
+ ]
```

# Page snapshot

```yaml
- generic [ref=e3]:
  - link "تخطَّ إلى المحتوى الرئيسي" [ref=e4] [cursor=pointer]:
    - /url: "#main"
  - banner [ref=e5]:
    - heading "Aurevia Care · بوابة الموظفين" [level=1] [ref=e6]
    - navigation "بوابة الموظفين" [ref=e7]:
      - generic [ref=e8]:
        - generic [ref=e9]:
          - generic [ref=e10]: المؤسسة
          - combobox "المؤسسة" [ref=e11]:
            - option "Synthetic Alpha Clinic" [selected]
            - option "Synthetic Beta Lab"
        - status [ref=e12]: Synthetic Alpha Clinic
    - button "المظهر" [ref=e13] [cursor=pointer]
    - button "اللغة" [active] [pressed] [ref=e14] [cursor=pointer]
    - group "قائمة المستخدم" [ref=e15]:
      - text: Synthetic Reception
      - button "تسجيل الخروج" [ref=e16] [cursor=pointer]
  - group "الأقسام" [ref=e17]:
    - region "اليوم" [ref=e18]:
      - heading "اليوم" [level=2] [ref=e19]
      - list [ref=e20]:
        - listitem [ref=e21]:
          - link "اليوم" [ref=e22] [cursor=pointer]:
            - /url: /
    - region "الجدولة" [ref=e23]:
      - heading "الجدولة" [level=2] [ref=e24]
      - list [ref=e25]:
        - listitem [ref=e26]:
          - link "الجدول" [ref=e27] [cursor=pointer]:
            - /url: /schedule
        - listitem [ref=e28]:
          - link "حجز موعد" [ref=e29] [cursor=pointer]:
            - /url: ""
    - region "العيادة" [ref=e30]:
      - heading "العيادة" [level=2] [ref=e31]
      - list [ref=e32]:
        - listitem [ref=e33]:
          - link "تسجيل الوصول" [ref=e34] [cursor=pointer]:
            - /url: /checkin
    - region "المرضى" [ref=e35]:
      - heading "المرضى" [level=2] [ref=e36]
      - list [ref=e37]:
        - listitem [ref=e38]:
          - link "المرضى" [ref=e39] [cursor=pointer]:
            - /url: /patients
    - region "الحساب" [ref=e40]:
      - heading "الحساب" [level=2] [ref=e41]
      - list [ref=e42]:
        - listitem [ref=e43]:
          - link "الجلسات" [ref=e44] [cursor=pointer]:
            - /url: /account/sessions
  - generic [ref=e45]:
    - status "الإشعارات"
    - main [ref=e46]:
      - generic [ref=e47]:
        - status [ref=e48]:
          - heading "لا يوجد شيء لعرضه" [level=2] [ref=e50]
        - region "جدول المواعيد" [ref=e51]:
          - navigation "أقسام الاستقبال" [ref=e52]:
            - generic [ref=e53]:
              - generic [aria-hidden] [ref=e54]: A
              - strong [ref=e55]: أوريفيا كير
            - list [ref=e56]:
              - listitem [ref=e57]:
                - button "اليوم" [ref=e58] [cursor=pointer]
              - listitem [ref=e60]:
                - button "المرضى" [ref=e61] [cursor=pointer]
              - listitem [ref=e63]:
                - button "الجدول" [ref=e64] [cursor=pointer]
              - listitem [ref=e66]:
                - button "الرسائل 3 غير مقروءة" [ref=e67] [cursor=pointer]:
                  - generic [ref=e68]: الرسائل
                  - generic [ref=e69]: 3 غير مقروءة
              - listitem [ref=e70]:
                - button "المالية" [ref=e71] [cursor=pointer]
            - generic [ref=e73]:
              - generic [ref=e74]: Reception
              - strong [ref=e75]: Synthetic Receptionist
              - generic [ref=e76]: تنتهي الجلسة بعد 14 دقيقة من الخمول
          - generic [ref=e77]:
            - generic [ref=e78]:
              - generic [ref=e79]:
                - heading "اليوم" [level=1] [ref=e80]
                - paragraph [ref=e81]: 9 مارس 2026 · Harbor Family Clinic, Brooklyn site · المنطقة الزمنية America/New_York
              - generic [ref=e82]:
                - generic [ref=e83]: المرفق
                - combobox "المرفق" [ref=e84]:
                  - option "Harbor Family Clinic, Brooklyn site" [selected]
                  - option "Harbor Family Clinic, Lab site"
                - group "اللغة" [ref=e85]:
                  - button "الإنجليزية (English)" [ref=e86] [cursor=pointer]
                  - button "العربية" [pressed] [ref=e87] [cursor=pointer]
                - button "حجز جديد" [ref=e88] [cursor=pointer]
            - heading "جدول المواعيد" [level=2] [ref=e89]
            - paragraph [ref=e90]: بيانات توضيحية فقط؛ تُقرأ المواعيد من الخدمة المتصلة ويُكتب إليها.
            - status "حالة جدول المواعيد"
            - region "ملخص حالات اليوم" [ref=e91]:
              - generic [ref=e92]:
                - generic [ref=e93]:
                  - generic [ref=e94]: محجوز
                  - strong [ref=e95]: "0"
                  - generic [ref=e96]: 0 بانتظار تسجيل الوصول
                - generic [ref=e97]:
                  - generic [ref=e98]: تم تسجيل الوصول
                  - strong [ref=e99]: "0"
                  - generic [ref=e100]: أطول انتظار 0 دقيقة
                - generic [ref=e101]:
                  - generic [ref=e102]: قيد التنفيذ
                  - strong [ref=e103]: "0"
                  - generic [ref=e104]: 0 غرف مستخدمة
                - generic [ref=e105]:
                  - generic [ref=e106]: مكتمل
                  - strong [ref=e107]: "0"
                  - generic [ref=e108]: "ملاحظات غير موقعة: 0"
                - generic [ref=e109]:
                  - generic [ref=e110]: لم يحضر
                  - strong [ref=e111]: "0"
                  - generic [ref=e112]: تم تسجيل السبب
            - generic [ref=e113]:
              - generic [ref=e114]:
                - heading "قائمة العمل، مرتبة حسب الموعد" [level=3] [ref=e115]
                - group "نطاق قائمة العمل" [ref=e116]:
                  - button "يوم" [pressed] [ref=e117] [cursor=pointer]
                  - button "أسبوع" [ref=e118] [cursor=pointer]
                - group "مرشحات قائمة العمل" [ref=e119]:
                  - button "الكل" [pressed] [ref=e120] [cursor=pointer]
                  - button "يحتاج تسجيل وصول" [ref=e121] [cursor=pointer]
                  - button "انتظار أكثر من ١٥ دقيقة" [ref=e122] [cursor=pointer]
                - table "المواعيد مرتبة حسب موعدها" [ref=e123]:
                  - caption [ref=e124]: المواعيد مرتبة حسب موعدها
                  - rowgroup [ref=e125]:
                    - row [ref=e126]:
                      - columnheader "الوقت" [ref=e127]
                      - columnheader "المريض" [ref=e128]
                      - columnheader "الزيارة" [ref=e129]
                      - columnheader "الطبيب والغرفة" [ref=e130]
                      - columnheader "الحالة" [ref=e131]
                      - columnheader "المسند" [ref=e132]
                      - columnheader "الإجراءات" [ref=e133]
                  - rowgroup [ref=e134]:
                    - row [ref=e135]:
                      - cell "لا توجد مواعيد في هذا النطاق." [ref=e136]
                - generic [ref=e137]:
                  - generic [ref=e138]: عرض 0 صفًا
                  - generic [ref=e139]: آخر تحديث قبل 12 ث
              - generic [ref=e140]:
                - generic [ref=e141]:
                  - heading "تسجيل الوصول" [level=3] [ref=e142]
                  - paragraph [ref=e143]: اختر صفًا محجوزًا لتجهيز تسجيل الوصول.
                - region "فحص الحجز" [ref=e144]:
                  - heading "فحص الحجز" [level=3] [ref=e145]
                  - alert [ref=e146]:
                    - strong [ref=e147]: تم حجز الموعد للتو
                    - paragraph [ref=e148]: Room 3 at 10:15 AM · another synthetic user
                  - paragraph [ref=e149]: أقرب المواعيد المتاحة
                  - generic [ref=e150]:
                    - button "10:30 AM" [ref=e152] [cursor=pointer]
                    - button "10:45 AM" [ref=e154] [cursor=pointer]
                    - button "11:00 AM" [ref=e156] [cursor=pointer]
                  - paragraph [ref=e157]: يُمنع التداخل على مورد محمي في معاملة واحدة.
                - form "حجز موعد" [ref=e158]:
                  - generic [ref=e160]:
                    - generic [ref=e161]:
                      - generic [ref=e162]: رمز المرفق
                      - textbox "رمز المرفق" [ref=e163]:
                        - /placeholder: MAIN
                    - generic [ref=e164]:
                      - generic [ref=e165]: معرّف المريض
                      - textbox "معرّف المريض" [ref=e166]:
                        - /placeholder: synthetic-patient-001
                    - generic [ref=e167]:
                      - generic [ref=e168]: نوع الزيارة
                      - textbox "نوع الزيارة" [ref=e169]:
                        - /placeholder: follow-up
                    - generic [ref=e170]:
                      - generic [ref=e171]: المورد المحمي
                      - textbox "المورد المحمي" [ref=e172]:
                        - /placeholder: clinician-7
                    - generic [ref=e173]:
                      - generic [ref=e174]: وقت البداية (بتوقيت UTC)
                      - textbox "وقت البداية (بتوقيت UTC)" [ref=e175]:
                        - /placeholder: 2026-03-09T07:00:00Z
                    - generic [ref=e176]:
                      - paragraph [ref=e177]: أدخل رمز مورد الطبيب. لم يتم اختيار الغرفة في هذه الشاشة.
                      - status
                  - button "حجز" [ref=e179] [cursor=pointer]
  - contentinfo [ref=e180]: نموذج تسجيل الدخول عبر Identity provider؛ لا يتم جمع بيانات الدخول هنا.
```

# Test source

```ts
  412 |   );
  413 | }
  414 | 
  415 | /**
  416 |  * Answer every versioned API request from this page with deterministic, empty
  417 |  * synthetic JSON so a loader reaches its `ready` state on the real transport
  418 |  * path without a backend or a network timeout (WEB-10).
  419 |  *
  420 |  * @param route intercepted API request
  421 |  */
  422 | async function answerSyntheticApi(route: Route): Promise<void> {
  423 |   const url = new URL(route.request().url());
  424 |   await route.fulfill({
  425 |     status: 200,
  426 |     contentType: 'application/json',
  427 |     body: JSON.stringify(syntheticBody(url)),
  428 |   });
  429 | }
  430 | 
  431 | /**
  432 |  * Switch the document to Arabic through the supported in-page control. The
  433 |  * compact band hides that control behind the user menu; the medium and expanded
  434 |  * bands expose it in the header, so the locator must follow the width band
  435 |  * (WEB-07, UX-01).
  436 |  *
  437 |  * @param page browser page already showing the English document
  438 |  * @param bandWidth measured viewport width that decides the control's location
  439 |  */
  440 | async function switchToArabic(page: Page, bandWidth: number): Promise<void> {
  441 |   if (bandWidth < COMPACT_MAX_WIDTH) {
  442 |     await page.getByRole('button', { name: 'User menu' }).click();
  443 |   }
  444 |   await page.getByRole('button', { name: 'Language' }).click();
  445 | }
  446 | 
  447 | for (const target of SCAN_TARGETS) {
  448 |   const pattern = target.pattern ?? target.path;
  449 |   const role = roleForPattern(pattern);
  450 |   for (const band of VIEWPORT_BANDS) {
  451 |     for (const localeCase of LOCALES) {
  452 |       const title = `WCAG 2.2 AA: ${target.name} ${target.path} at ${band.width}px (${localeCase.locale}) [role ${role}]`;
  453 |       test(title, async ({ page }: { page: Page }): Promise<void> => {
  454 |         const project = test.info().project.name;
  455 |         const context = `route ${target.path} | ${band.name} ${band.width}px | ${localeCase.locale}-${localeCase.direction} | project ${project} | role ${role}`;
  456 |         await page.addInitScript(
  457 |           ({ key, value }: { key: string; value: string }) => {
  458 |             (globalThis as unknown as Record<string, unknown>)[key] = value;
  459 |           },
  460 |           { key: E2E_ROLE_GLOBAL, value: role },
  461 |         );
  462 |         await page.route('**/api/v1/**', answerSyntheticApi);
  463 | 
  464 |         await page.setViewportSize({ width: band.width, height: band.height });
  465 |         await page.goto(target.path);
  466 | 
  467 |         await expect(page.locator('html'), context).toHaveAttribute('lang', 'en');
  468 |         await expect(page.locator('html'), context).toHaveAttribute('dir', 'ltr');
  469 |         if (localeCase.locale === 'ar') {
  470 |           await switchToArabic(page, band.width);
  471 |           await expect(page.locator('html'), context).toHaveAttribute('lang', 'ar');
  472 |           await expect(page.locator('html'), context).toHaveAttribute('dir', 'rtl');
  473 |         }
  474 | 
  475 |         const pathname = await page.evaluate(() => window.location.pathname);
  476 |         expect(pathname, `rendered path at ${context}`).toBe(target.path);
  477 |         const measuredWidth = await page.evaluate(() => window.innerWidth);
  478 |         expect(measuredWidth, `measured width at ${context}`).toBe(band.width);
  479 | 
  480 |         await expect(page.locator('main#main'), context).toBeVisible();
  481 |         // System notice pages expose an h1 and every state panel an h2, so
  482 |         // accept either as the screen title. For ordinary routes, wait until a
  483 |         // transient loading or error heading has been replaced before scanning;
  484 |         // a state panel is never a result for a different route.
  485 |         const heading = page.locator('main#main h1, main#main h2').first();
  486 |         await expect(heading, context).toBeVisible();
  487 |         if (target.isStateScreen !== true) {
  488 |           const substituteHeadings = [...SUBSTITUTE_HEADINGS];
  489 |           await expect
  490 |             .poll(
  491 |               async () => {
  492 |                 const isStateHeading = await heading.evaluate(
  493 |                   (element, headings) =>
  494 |                     element.tagName === 'H2' &&
  495 |                     headings.includes(element.textContent.trim()),
  496 |                   substituteHeadings,
  497 |                 );
  498 |                 return !isStateHeading;
  499 |               },
  500 |               { message: `settled screen at ${context}` },
  501 |             )
  502 |             .toBe(true);
  503 |         }
  504 | 
  505 |         const results = await new AxeBuilder({ page }).withTags([...WCAG_22_AA_TAGS]).analyze();
  506 |         const blocking = results.violations.filter(
  507 |           (violation) => violation.impact === 'serious' || violation.impact === 'critical',
  508 |         );
  509 |         expect(
  510 |           blocking.map((violation) => `${violation.id}: ${violation.help}`),
  511 |           `serious/critical WCAG 2.2 AA violations at ${context}`,
> 512 |         ).toEqual([]);
      |           ^ Error: serious/critical WCAG 2.2 AA violations at route /schedule/book | desktop 1280px | ar-rtl | project chromium | role reception
  513 |       });
  514 |     }
  515 |   }
  516 | }
  517 | 
```