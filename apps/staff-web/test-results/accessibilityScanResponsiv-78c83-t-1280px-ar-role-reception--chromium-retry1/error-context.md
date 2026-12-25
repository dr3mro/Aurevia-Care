# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: accessibilityScanResponsive.spec.ts >> WCAG 2.2 AA: lab-release /lab/release at 1280px (ar) [role reception]
- Location: e2e/accessibilityScanResponsive.spec.ts:453:7

# Error details

```
Error: serious/critical WCAG 2.2 AA violations at route /lab/release | desktop 1280px | ar-rtl | project chromium | role reception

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
            - /url: /schedule/book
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
        - generic [ref=e48]:
          - heading "إصدار تقارير المختبر والتصحيحات" [level=2] [ref=e49]
          - paragraph [ref=e50]: بيانات توضيحية فقط؛ لا يوجد سجل مريض أو جهاز تحليل متصل.
        - table "مقارنة المراجعات جنبًا إلى جنب للوصول LAB-1042" [ref=e51]:
          - caption [ref=e52]:
            - text: مقارنة المراجعات جنبًا إلى جنب للوصول
            - code [ref=e53]: LAB-1042
          - rowgroup [ref=e54]:
            - row [ref=e55]:
              - columnheader "الاختبار" [ref=e56]
              - columnheader "الأصلي (إصدار 1)" [ref=e57]
              - columnheader "المُصحّح (إصدار 2)" [ref=e58]
              - columnheader "التغيّر" [ref=e59]
          - rowgroup [ref=e60]:
            - row [ref=e61]:
              - rowheader "Hemoglobin" [ref=e62]
              - cell [ref=e63]:
                - code [ref=e64]: 13.2 g/dL
              - cell [ref=e65]:
                - code [ref=e66]: 7.4 g/dL
              - cell "مُغيّر" [ref=e67]: ✎ مُغيّر
            - row [ref=e68]:
              - rowheader "Potassium" [ref=e69]
              - cell [ref=e70]:
                - code [ref=e71]: 4.2 mmol/L
              - cell [ref=e72]:
                - code [ref=e73]: 4.2 mmol/L
              - cell "بدون تغيّر" [ref=e74]: = بدون تغيّر
            - row [ref=e75]:
              - rowheader "Sodium" [ref=e76]
              - cell [ref=e77]:
                - code [ref=e78]: 139 mmol/L
              - cell "غير موجود في هذه المراجعة" [ref=e79]
              - cell "مُحذوف" [ref=e80]: − مُحذوف
            - row [ref=e81]:
              - rowheader "Vitamin D" [ref=e82]
              - cell "غير موجود في هذه المراجعة" [ref=e83]
              - cell [ref=e84]:
                - code [ref=e85]: 22 ng/mL
              - cell "مُضاف" [ref=e86]: + مُضاف
        - region "التصحيح" [ref=e87]:
          - heading "التصحيح" [level=3] [ref=e88]
          - generic [ref=e89]: ما الذي تغيّر
          - textbox "ما الذي تغيّر" [ref=e90]: Hemoglobin 13.2 to 7.4 g/dL; Sodium removed; Vitamin D added
          - generic [ref=e91]: سبب التصحيح (مطلوب)
          - textbox "سبب التصحيح (مطلوب)" [invalid] [ref=e92]
          - alert [ref=e93]: اذكر سبب التصحيح قبل تسجيله.
          - button "تسجيل التصحيح" [disabled] [ref=e94]
        - region "السحب" [ref=e95]:
          - heading "السحب" [level=3] [ref=e96]
          - paragraph [ref=e97]: يؤدي السحب إلى إخفاء التقرير عن الطبيب والمريض وتسجيل حالة خطأ طبي.
          - generic [ref=e98]: سبب السحب (مطلوب)
          - textbox "سبب السحب (مطلوب)" [invalid] [ref=e99]
          - alert [ref=e100]: اذكر سبب سحب هذا التقرير.
          - button "سحب التقرير" [disabled] [ref=e101]
        - region "حالة الإصدار" [ref=e102]:
          - heading "حالة الإصدار" [level=3] [ref=e103]
          - paragraph [ref=e104]: "حالة التقرير: نهائي"
          - paragraph [ref=e105]: "الطبيب: تم الإصدار"
          - paragraph [ref=e106]: "المريض: تم الإصدار"
  - contentinfo [ref=e107]: نموذج تسجيل الدخول عبر Identity provider؛ لا يتم جمع بيانات الدخول هنا.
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
      |           ^ Error: serious/critical WCAG 2.2 AA violations at route /lab/release | desktop 1280px | ar-rtl | project chromium | role reception
  513 |       });
  514 |     }
  515 |   }
  516 | }
  517 | 
```