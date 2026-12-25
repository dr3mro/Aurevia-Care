# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: accessibilityScanResponsive.spec.ts >> WCAG 2.2 AA: lab-results-entry /lab/results/entry at 768px (ar) [role reception]
- Location: e2e/accessibilityScanResponsive.spec.ts:453:7

# Error details

```
Error: serious/critical WCAG 2.2 AA violations at route /lab/results/entry | tablet 768px | ar-rtl | project chromium | role reception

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
      - list [ref=e19]:
        - listitem [ref=e20]:
          - link "اليوم" [ref=e21] [cursor=pointer]:
            - /url: /
            - text: ◉
    - region "الجدولة" [ref=e22]:
      - list [ref=e23]:
        - listitem [ref=e24]:
          - link "الجدول" [ref=e25] [cursor=pointer]:
            - /url: /schedule
            - text: ▦
        - listitem [ref=e26]:
          - link "حجز موعد" [ref=e27] [cursor=pointer]:
            - /url: /schedule/book
            - text: ▦
    - region "العيادة" [ref=e28]:
      - list [ref=e29]:
        - listitem [ref=e30]:
          - link "تسجيل الوصول" [ref=e31] [cursor=pointer]:
            - /url: /checkin
            - text: ✚
    - region "المرضى" [ref=e32]:
      - list [ref=e33]:
        - listitem [ref=e34]:
          - link "المرضى" [ref=e35] [cursor=pointer]:
            - /url: /patients
            - text: ☻
    - region "الحساب" [ref=e36]:
      - list [ref=e37]:
        - listitem [ref=e38]:
          - link "الجلسات" [ref=e39] [cursor=pointer]:
            - /url: /account/sessions
            - text: ◍
  - generic [ref=e40]:
    - status "الإشعارات"
    - main [ref=e41]:
      - generic [ref=e42]:
        - generic [ref=e43]:
          - heading "إدخال نتائج المختبر والتحقق منها" [level=2] [ref=e44]
          - paragraph [ref=e45]: بيانات توضيحية فقط؛ لا يوجد سجل مريض أو جهاز تحليل متصل.
          - paragraph [ref=e46]: الملاحظات مع الوحدات والنطاقات المرجعية وعلامات الشذوذ
        - table "الملاحظات مع الوحدات والنطاقات المرجعية وعلامات الشذوذ LAB-1042" [ref=e47]:
          - caption [ref=e48]:
            - text: الملاحظات مع الوحدات والنطاقات المرجعية وعلامات الشذوذ
            - code [ref=e49]: LAB-1042
          - rowgroup [ref=e50]:
            - row [ref=e51]:
              - columnheader "الاختبار" [ref=e52]
              - columnheader "القيمة" [ref=e53]
              - columnheader "الوحدة" [ref=e54]
              - columnheader "النطاق المرجعي" [ref=e55]
              - columnheader "العلامة" [ref=e56]
              - columnheader "النتيجة السابقة" [ref=e57]
              - columnheader "فحص التغيّر" [ref=e58]
          - rowgroup [ref=e59]:
            - row [ref=e60]:
              - rowheader "Hemoglobin" [ref=e61]
              - cell [ref=e62]:
                - textbox "قيمة نتيجة Hemoglobin" [ref=e63]: "7.4"
              - cell [ref=e64]:
                - code [ref=e65]: g/dL
              - cell [ref=e66]:
                - code [ref=e67]: 12.0–16.0
              - cell "منخفض" [ref=e68]:
                - generic [ref=e69]:
                  - generic [aria-hidden] [ref=e70]: ▼
                  - generic [ref=e71]: منخفض
              - cell "13.2 g/dL 14 سبتمبر 2026" [ref=e72]:
                - code [ref=e74]: 13.2 g/dL
                - generic [ref=e75]: 14 سبتمبر 2026
              - 'cell "تغيّر كبير عن السابق: 43.9%" [ref=e76]':
                - generic [ref=e77]: "⚠ تغيّر كبير عن السابق: 43.9%"
            - row [ref=e78]:
              - rowheader "Potassium" [ref=e79]
              - cell [ref=e80]:
                - textbox "قيمة نتيجة Potassium" [ref=e81]: "6.8"
              - cell [ref=e82]:
                - code [ref=e83]: mmol/L
              - cell [ref=e84]:
                - code [ref=e85]: 3.5–5.1
              - cell "حرج" [ref=e86]:
                - generic [ref=e87]:
                  - generic [aria-hidden] [ref=e88]: ‼
                  - generic [ref=e89]: حرج
              - cell "4.2 mmol/L 14 سبتمبر 2026" [ref=e90]:
                - code [ref=e92]: 4.2 mmol/L
                - generic [ref=e93]: 14 سبتمبر 2026
              - 'cell "تغيّر كبير عن السابق: 61.9%" [ref=e94]':
                - generic [ref=e95]: "⚠ تغيّر كبير عن السابق: 61.9%"
            - row [ref=e96]:
              - rowheader "Sodium" [ref=e97]
              - cell [ref=e98]:
                - textbox "قيمة نتيجة Sodium" [ref=e99]: "139"
              - cell [ref=e100]:
                - code [ref=e101]: mmol/L
              - cell [ref=e102]:
                - code [ref=e103]: 135–145
              - cell "طبيعي" [ref=e104]:
                - generic [ref=e105]:
                  - generic [aria-hidden] [ref=e106]: ✓
                  - generic [ref=e107]: طبيعي
              - cell "138 mmol/L 14 سبتمبر 2026" [ref=e108]:
                - code [ref=e110]: 138 mmol/L
                - generic [ref=e111]: 14 سبتمبر 2026
              - cell "ضمن حد التغيّر" [ref=e112]
            - row [ref=e113]:
              - rowheader "Blasts" [ref=e114]
              - cell [ref=e115]:
                - textbox "قيمة نتيجة Blasts" [ref=e116]: "0.2"
              - cell [ref=e117]:
                - code [ref=e118]: ×10⁹/L
              - cell [ref=e119]:
                - code [ref=e120]: 0.0–0.1
              - cell "مرتفع" [ref=e121]:
                - generic [ref=e122]:
                  - generic [aria-hidden] [ref=e123]: ▲
                  - generic [ref=e124]: مرتفع
              - cell "0 ×10⁹/L 14 سبتمبر 2026" [ref=e125]:
                - code [ref=e127]: 0 ×10⁹/L
                - generic [ref=e128]: 14 سبتمبر 2026
              - cell "ضمن حد التغيّر" [ref=e129]
            - row [ref=e130]:
              - rowheader "Vitamin D" [ref=e131]
              - cell [ref=e132]:
                - textbox "قيمة نتيجة Vitamin D" [ref=e133]: "22"
              - cell [ref=e134]:
                - code [ref=e135]: ng/mL
              - cell [ref=e136]:
                - code [ref=e137]: 20–50
              - cell "طبيعي" [ref=e138]:
                - generic [ref=e139]:
                  - generic [aria-hidden] [ref=e140]: ✓
                  - generic [ref=e141]: طبيعي
              - cell "لا توجد نتيجة سابقة" [ref=e142]
              - cell "لا توجد قيمة سابقة" [ref=e143]
        - region "التحقق وملخص الإصدار" [ref=e144]:
          - heading "التحقق وملخص الإصدار" [level=3] [ref=e145]
          - paragraph [ref=e146]: تقرير أولي
          - paragraph [ref=e147]: أدخلها synthetic.lab.technician
          - paragraph [ref=e148]: التحقق بصفة synthetic.lab.verifier
          - heading "ما الذي سيتم إصداره" [level=4] [ref=e149]
          - paragraph [ref=e150]: سيتم إصدار 5 من الملاحظات
          - list [ref=e151]:
            - listitem [ref=e152]:
              - text: "النتيجة Hemoglobin: 7.4 g/dL"
              - generic [ref=e153]:
                - generic [aria-hidden] [ref=e154]: ▼
                - generic [ref=e155]: منخفض
            - listitem [ref=e156]:
              - text: "النتيجة Potassium: 6.8 mmol/L"
              - generic [ref=e157]:
                - generic [aria-hidden] [ref=e158]: ‼
                - generic [ref=e159]: حرج
            - listitem [ref=e160]:
              - text: "النتيجة Sodium: 139 mmol/L"
              - generic [ref=e161]:
                - generic [aria-hidden] [ref=e162]: ✓
                - generic [ref=e163]: طبيعي
            - listitem [ref=e164]:
              - text: "النتيجة Blasts: 0.2 ×10⁹/L"
              - generic [ref=e165]:
                - generic [aria-hidden] [ref=e166]: ▲
                - generic [ref=e167]: مرتفع
            - listitem [ref=e168]:
              - text: "النتيجة Vitamin D: 22 ng/mL"
              - generic [ref=e169]:
                - generic [aria-hidden] [ref=e170]: ✓
                - generic [ref=e171]: طبيعي
          - note [ref=e172]:
            - heading "خطوة إشعار النتيجة الحرجة" [level=4] [ref=e173]
            - paragraph [ref=e174]: أبلغ الطبيب المسؤول وسجّل القراءة المتبادلة قبل الإصدار.
          - button "تحقق وجهّز الإصدار" [ref=e175]
  - contentinfo [ref=e176]: نموذج تسجيل الدخول عبر Identity provider؛ لا يتم جمع بيانات الدخول هنا.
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
      |           ^ Error: serious/critical WCAG 2.2 AA violations at route /lab/results/entry | tablet 768px | ar-rtl | project chromium | role reception
  513 |       });
  514 |     }
  515 |   }
  516 | }
  517 | 
```