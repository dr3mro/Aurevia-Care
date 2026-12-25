# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: accessibilityScanResponsive.spec.ts >> WCAG 2.2 AA: critical-results /results/critical at 1280px (ar) [role clinician]
- Location: e2e/accessibilityScanResponsive.spec.ts:453:7

# Error details

```
Error: serious/critical WCAG 2.2 AA violations at route /results/critical | desktop 1280px | ar-rtl | project chromium | role clinician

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
    - region "المرضى" [ref=e28]:
      - heading "المرضى" [level=2] [ref=e29]
      - list [ref=e30]:
        - listitem [ref=e31]:
          - link "المرضى" [ref=e32] [cursor=pointer]:
            - /url: /patients
        - listitem [ref=e33]:
          - link "نظرة عامة على المريض" [ref=e34] [cursor=pointer]:
            - /url: /patients/:id
        - listitem [ref=e35]:
          - link "الملف الطبي" [ref=e36] [cursor=pointer]:
            - /url: /patients/:id/chart
        - listitem [ref=e37]:
          - link "محرر الملاحظة" [ref=e38] [cursor=pointer]:
            - /url: /patients/:id/notes/:noteId
    - region "الطلبات" [ref=e39]:
      - heading "الطلبات" [level=2] [ref=e40]
      - list [ref=e41]:
        - listitem [ref=e42]:
          - link "الطلبات" [ref=e43] [cursor=pointer]:
            - /url: /orders
        - listitem [ref=e44]:
          - link "تفاصيل الطلب" [ref=e45] [cursor=pointer]:
            - /url: /orders/:id
    - region "النتائج" [ref=e46]:
      - heading "النتائج" [level=2] [ref=e47]
      - list [ref=e48]:
        - listitem [ref=e49]:
          - link "النتائج" [ref=e50] [cursor=pointer]:
            - /url: /results
        - listitem [ref=e51]:
          - link "النتائج الحرجة" [ref=e52] [cursor=pointer]:
            - /url: ""
    - region "التخصصات" [ref=e53]:
      - heading "التخصصات" [level=2] [ref=e54]
      - list [ref=e55]:
        - listitem [ref=e56]:
          - link "الصيدلية" [ref=e57] [cursor=pointer]:
            - /url: /pharmacy
    - region "الحساب" [ref=e58]:
      - heading "الحساب" [level=2] [ref=e59]
      - list [ref=e60]:
        - listitem [ref=e61]:
          - link "الجلسات" [ref=e62] [cursor=pointer]:
            - /url: /account/sessions
  - generic [ref=e63]:
    - status "الإشعارات"
    - main [ref=e64]:
      - region "النتائج" [ref=e65]:
        - generic "النتائج" [ref=e66]:
          - generic [ref=e67]:
            - heading "النتائج" [level=2] [ref=e68]
            - paragraph [ref=e69]: لكل نتيجة نهائية أو نتيجة مصححة أو نتيجة حرجة مالك محدد وقائمة تغطية.
            - paragraph [ref=e70]: بيانات توضيحية فقط؛ لا توجد خدمة نتائج متصلة.
            - group "تصفية النتائج" [ref=e71]:
              - button "خاص بي 2" [pressed] [ref=e72] [cursor=pointer]
              - button "قائمة تغطيتي 1" [ref=e73] [cursor=pointer]
              - button "غير مطابقة 1" [ref=e74] [cursor=pointer]
          - region "النتائج الحرجة" [ref=e75]:
            - status [ref=e76]: "النتائج الحرجة: 2 تحتاج إجراءً"
            - generic [ref=e77]:
              - heading "النتائج الحرجة" [level=3] [ref=e78]:
                - generic [aria-hidden] [ref=e79]: ◆
                - text: النتائج الحرجة
              - generic [ref=e80]: 2 تحتاج إجراءً
              - paragraph [ref=e81]: "سياسة التصعيد: المالك، ثم قائمة التغطية الاحتياطية، ثم المدير الطبي"
            - list [ref=e82]:
              - listitem [ref=e83]:
                - generic [ref=e84]:
                  - generic [ref=e85]:
                    - generic [aria-hidden] [ref=e86]: ▲
                    - generic [ref=e87]: نتيجة حرجة
                  - generic [ref=e88]:
                    - generic [ref=e89]: موعد التسليم
                    - img "متأخرة" [ref=e90]: ⚠
                    - time [ref=e91]: 4:35 ص
                    - strong [ref=e92]: متأخرة بـ 15 دقيقة
                - paragraph [ref=e93]:
                  - strong [ref=e94]: Serum potassium
                  - text: ": 6.4 mmol/L"
                - paragraph [ref=e95]:
                  - text: أميرة بسام · MRN-SYN-4417 ·
                  - code [ref=e96]: ACC-SYN-90031
                  - text: ·
                  - generic [ref=e97]:
                    - text: تم التحقق من المختبر وإرسالها إلى المالك وقائمة التغطية
                    - time [ref=e98]: 4:05 ص
                - list [ref=e99]:
                  - listitem [ref=e100]:
                    - text: •
                    - time [ref=e101]:
                      - strong [ref=e102]: 4:05 ص
                    - text: تم التحقق من المختبر وإرسالها إلى المالك وقائمة التغطية
                  - listitem [ref=e103]:
                    - text: •
                    - time [ref=e104]:
                      - strong [ref=e105]: 4:07 ص
                    - text: أُرسل تنبيه إلى الطبيب المسؤول
                  - listitem [ref=e106]:
                    - text: •
                    - time [ref=e107]:
                      - strong [ref=e108]: 4:22 ص
                    - text: "محاولة اتصال هاتفي بالمريض: لا إجابة"
                  - listitem [ref=e109]:
                    - text: •
                    - time [ref=e110]:
                      - strong [ref=e111]: 4:35 ص
                    - text: انتهى الموعد، تم التصعيد إلى جهة الاتصال الاحتياطية
                - paragraph [ref=e112]: "المالك: Dr Synthetic Oryx · التغطية: Results backup queue"
                - generic [ref=e113]:
                  - button "تسجيل الاتصال والإعادة اللفظية" [ref=e114] [cursor=pointer]
                  - button "إقرار الاستلام" [ref=e115] [cursor=pointer]
                  - button "تصعيد فوري" [ref=e116] [cursor=pointer]
              - listitem [ref=e117]:
                - generic [ref=e118]:
                  - generic [ref=e119]:
                    - generic [aria-hidden] [ref=e120]: ▲
                    - generic [ref=e121]: نتيجة حرجة
                  - generic [ref=e122]:
                    - generic [ref=e123]: موعد التسليم
                    - time [ref=e124]: 5:10 ص
                    - strong [ref=e125]: في الموعد
                - paragraph [ref=e126]:
                  - strong [ref=e127]: Plasma glucose
                  - text: ": 2.9 mmol/L"
                - paragraph [ref=e128]:
                  - text: طارق ناصر · MRN-SYN-6620 ·
                  - code [ref=e129]: ACC-SYN-90044
                  - text: ·
                  - generic [ref=e130]:
                    - text: تم التحقق من المختبر وإرسالها إلى المالك وقائمة التغطية
                    - time [ref=e131]: 4:40 ص
                - list [ref=e132]:
                  - listitem [ref=e133]:
                    - text: •
                    - time [ref=e134]:
                      - strong [ref=e135]: 4:40 ص
                    - text: تم التحقق من المختبر وإرسالها إلى المالك وقائمة التغطية
                  - listitem [ref=e136]:
                    - text: •
                    - time [ref=e137]:
                      - strong [ref=e138]: 4:43 ص
                    - text: أُرسل تنبيه إلى الطبيب المسؤول
                - paragraph [ref=e139]: "المالك: لا يوجد مالك محدد · التغطية: Escalation queue"
                - generic [ref=e140]:
                  - button "تسجيل الاتصال والإعادة اللفظية" [ref=e141] [cursor=pointer]
                  - button "إقرار الاستلام" [ref=e142] [cursor=pointer]
                  - button "تصعيد فوري" [ref=e143] [cursor=pointer]
          - generic [ref=e144]:
            - region "صندوق النتائج" [ref=e145]:
              - heading "صندوق النتائج" [level=3] [ref=e146]
              - paragraph [ref=e147]: حالة المراجعة السريرية مستقلة عن حالة التسليم
              - table "صندوق النتائج" [ref=e148]:
                - caption [ref=e149]: صندوق النتائج
                - rowgroup [ref=e150]:
                  - row [ref=e151]:
                    - columnheader "المريض ورقم الملف" [ref=e152]
                    - columnheader "التقرير والتاريخ" [ref=e153]
                    - columnheader "المصدر" [ref=e154]
                    - columnheader "النوع" [ref=e155]
                    - columnheader "المراجعة" [ref=e156]
                    - columnheader "المالك" [ref=e157]
                - rowgroup [ref=e158]:
                  - row [ref=e159]:
                    - cell "نادية فاروق · MRN-SYN-1138" [ref=e160]
                    - cell "HbA1c assay · 4 مارس 2026" [ref=e161]
                    - cell "Synthetic North Lab" [ref=e162]
                    - cell "● نهائية" [ref=e163]
                    - cell "لم تُراجع" [ref=e164]
                    - cell "staff-synthetic-results-owner" [ref=e165]
                  - row [ref=e166]:
                    - cell "أميرة بسام · MRN-SYN-4417" [ref=e167]
                    - cell "Serum potassium · 9 مارس 2026" [ref=e168]
                    - cell "Synthetic Harbor Lab" [ref=e169]
                    - cell "▲ حرجة" [ref=e170]
                    - cell "إجراء قيد الانتظار" [ref=e171]
                    - cell "staff-synthetic-results-owner" [ref=e172]
            - 'region "التسوية: تقرير غير مطابق" [ref=e173]':
              - 'heading "التسوية: تقرير غير مطابق" [level=3] [ref=e174]'
              - paragraph [ref=e175]: ينتظر التقرير هنا حتى تتطابق هوية المريض والمصدر والرقم والجهة ورقم الطلب.
              - generic [ref=e176]:
                - paragraph [ref=e177]:
                  - text: يقول التقرير لينا فاروق (Lina Farouk) تاريخ الميلاد 12 أبريل 1991
                  - code [ref=e178]: ACC-SYN-90071
                - paragraph [ref=e179]:
                  - text: أقرب طلب لينا فاروق (Lina Farouq) تاريخ الميلاد 12 أبريل 1991
                  - code [ref=e180]: ACC-SYN-90071
                - paragraph [ref=e181]:
                  - strong [ref=e182]: الاسم مختلف. لا تربط قبل تأكيد المختبر.
              - generic [ref=e183]:
                - button "مراسلة المختبر" [ref=e184] [cursor=pointer]
                - button "إسناد مالك" [ref=e185] [cursor=pointer]
  - contentinfo [ref=e186]: نموذج تسجيل الدخول عبر Identity provider؛ لا يتم جمع بيانات الدخول هنا.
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
      |           ^ Error: serious/critical WCAG 2.2 AA violations at route /results/critical | desktop 1280px | ar-rtl | project chromium | role clinician
  513 |       });
  514 |     }
  515 |   }
  516 | }
  517 | 
```