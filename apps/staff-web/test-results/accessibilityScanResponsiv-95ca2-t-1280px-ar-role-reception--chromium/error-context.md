# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: accessibilityScanResponsive.spec.ts >> WCAG 2.2 AA: lab-results-entry /lab/results/entry at 1280px (ar) [role reception]
- Location: e2e/accessibilityScanResponsive.spec.ts:453:7

# Error details

```
Error: serious/critical WCAG 2.2 AA violations at route /lab/results/entry | desktop 1280px | ar-rtl | project chromium | role reception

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
          - heading "إدخال نتائج المختبر والتحقق منها" [level=2] [ref=e49]
          - paragraph [ref=e50]: بيانات توضيحية فقط؛ لا يوجد سجل مريض أو جهاز تحليل متصل.
          - paragraph [ref=e51]: الملاحظات مع الوحدات والنطاقات المرجعية وعلامات الشذوذ
        - table "الملاحظات مع الوحدات والنطاقات المرجعية وعلامات الشذوذ LAB-1042" [ref=e52]:
          - caption [ref=e53]:
            - text: الملاحظات مع الوحدات والنطاقات المرجعية وعلامات الشذوذ
            - code [ref=e54]: LAB-1042
          - rowgroup [ref=e55]:
            - row [ref=e56]:
              - columnheader "الاختبار" [ref=e57]
              - columnheader "القيمة" [ref=e58]
              - columnheader "الوحدة" [ref=e59]
              - columnheader "النطاق المرجعي" [ref=e60]
              - columnheader "العلامة" [ref=e61]
              - columnheader "النتيجة السابقة" [ref=e62]
              - columnheader "فحص التغيّر" [ref=e63]
          - rowgroup [ref=e64]:
            - row [ref=e65]:
              - rowheader "Hemoglobin" [ref=e66]
              - cell [ref=e67]:
                - textbox "قيمة نتيجة Hemoglobin" [ref=e68]: "7.4"
              - cell [ref=e69]:
                - code [ref=e70]: g/dL
              - cell [ref=e71]:
                - code [ref=e72]: 12.0–16.0
              - cell "منخفض" [ref=e73]:
                - generic [ref=e74]:
                  - generic [aria-hidden] [ref=e75]: ▼
                  - generic [ref=e76]: منخفض
              - cell "13.2 g/dL 14 سبتمبر 2026" [ref=e77]:
                - code [ref=e79]: 13.2 g/dL
                - generic [ref=e80]: 14 سبتمبر 2026
              - 'cell "تغيّر كبير عن السابق: 43.9%" [ref=e81]':
                - generic [ref=e82]: "⚠ تغيّر كبير عن السابق: 43.9%"
            - row [ref=e83]:
              - rowheader "Potassium" [ref=e84]
              - cell [ref=e85]:
                - textbox "قيمة نتيجة Potassium" [ref=e86]: "6.8"
              - cell [ref=e87]:
                - code [ref=e88]: mmol/L
              - cell [ref=e89]:
                - code [ref=e90]: 3.5–5.1
              - cell "حرج" [ref=e91]:
                - generic [ref=e92]:
                  - generic [aria-hidden] [ref=e93]: ‼
                  - generic [ref=e94]: حرج
              - cell "4.2 mmol/L 14 سبتمبر 2026" [ref=e95]:
                - code [ref=e97]: 4.2 mmol/L
                - generic [ref=e98]: 14 سبتمبر 2026
              - 'cell "تغيّر كبير عن السابق: 61.9%" [ref=e99]':
                - generic [ref=e100]: "⚠ تغيّر كبير عن السابق: 61.9%"
            - row [ref=e101]:
              - rowheader "Sodium" [ref=e102]
              - cell [ref=e103]:
                - textbox "قيمة نتيجة Sodium" [ref=e104]: "139"
              - cell [ref=e105]:
                - code [ref=e106]: mmol/L
              - cell [ref=e107]:
                - code [ref=e108]: 135–145
              - cell "طبيعي" [ref=e109]:
                - generic [ref=e110]:
                  - generic [aria-hidden] [ref=e111]: ✓
                  - generic [ref=e112]: طبيعي
              - cell "138 mmol/L 14 سبتمبر 2026" [ref=e113]:
                - code [ref=e115]: 138 mmol/L
                - generic [ref=e116]: 14 سبتمبر 2026
              - cell "ضمن حد التغيّر" [ref=e117]
            - row [ref=e118]:
              - rowheader "Blasts" [ref=e119]
              - cell [ref=e120]:
                - textbox "قيمة نتيجة Blasts" [ref=e121]: "0.2"
              - cell [ref=e122]:
                - code [ref=e123]: ×10⁹/L
              - cell [ref=e124]:
                - code [ref=e125]: 0.0–0.1
              - cell "مرتفع" [ref=e126]:
                - generic [ref=e127]:
                  - generic [aria-hidden] [ref=e128]: ▲
                  - generic [ref=e129]: مرتفع
              - cell "0 ×10⁹/L 14 سبتمبر 2026" [ref=e130]:
                - code [ref=e132]: 0 ×10⁹/L
                - generic [ref=e133]: 14 سبتمبر 2026
              - cell "ضمن حد التغيّر" [ref=e134]
            - row [ref=e135]:
              - rowheader "Vitamin D" [ref=e136]
              - cell [ref=e137]:
                - textbox "قيمة نتيجة Vitamin D" [ref=e138]: "22"
              - cell [ref=e139]:
                - code [ref=e140]: ng/mL
              - cell [ref=e141]:
                - code [ref=e142]: 20–50
              - cell "طبيعي" [ref=e143]:
                - generic [ref=e144]:
                  - generic [aria-hidden] [ref=e145]: ✓
                  - generic [ref=e146]: طبيعي
              - cell "لا توجد نتيجة سابقة" [ref=e147]
              - cell "لا توجد قيمة سابقة" [ref=e148]
        - region "التحقق وملخص الإصدار" [ref=e149]:
          - heading "التحقق وملخص الإصدار" [level=3] [ref=e150]
          - paragraph [ref=e151]: تقرير أولي
          - paragraph [ref=e152]: أدخلها synthetic.lab.technician
          - paragraph [ref=e153]: التحقق بصفة synthetic.lab.verifier
          - heading "ما الذي سيتم إصداره" [level=4] [ref=e154]
          - paragraph [ref=e155]: سيتم إصدار 5 من الملاحظات
          - list [ref=e156]:
            - listitem [ref=e157]:
              - text: "النتيجة Hemoglobin: 7.4 g/dL"
              - generic [ref=e158]:
                - generic [aria-hidden] [ref=e159]: ▼
                - generic [ref=e160]: منخفض
            - listitem [ref=e161]:
              - text: "النتيجة Potassium: 6.8 mmol/L"
              - generic [ref=e162]:
                - generic [aria-hidden] [ref=e163]: ‼
                - generic [ref=e164]: حرج
            - listitem [ref=e165]:
              - text: "النتيجة Sodium: 139 mmol/L"
              - generic [ref=e166]:
                - generic [aria-hidden] [ref=e167]: ✓
                - generic [ref=e168]: طبيعي
            - listitem [ref=e169]:
              - text: "النتيجة Blasts: 0.2 ×10⁹/L"
              - generic [ref=e170]:
                - generic [aria-hidden] [ref=e171]: ▲
                - generic [ref=e172]: مرتفع
            - listitem [ref=e173]:
              - text: "النتيجة Vitamin D: 22 ng/mL"
              - generic [ref=e174]:
                - generic [aria-hidden] [ref=e175]: ✓
                - generic [ref=e176]: طبيعي
          - note [ref=e177]:
            - heading "خطوة إشعار النتيجة الحرجة" [level=4] [ref=e178]
            - paragraph [ref=e179]: أبلغ الطبيب المسؤول وسجّل القراءة المتبادلة قبل الإصدار.
          - button "تحقق وجهّز الإصدار" [ref=e180]
  - contentinfo [ref=e181]: نموذج تسجيل الدخول عبر Identity provider؛ لا يتم جمع بيانات الدخول هنا.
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
      |           ^ Error: serious/critical WCAG 2.2 AA violations at route /lab/results/entry | desktop 1280px | ar-rtl | project chromium | role reception
  513 |       });
  514 |     }
  515 |   }
  516 | }
  517 | 
```