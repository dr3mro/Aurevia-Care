# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: accessibilityScanResponsive.spec.ts >> WCAG 2.2 AA: critical-results /results/critical at 768px (ar) [role clinician]
- Location: e2e/accessibilityScanResponsive.spec.ts:453:7

# Error details

```
Error: serious/critical WCAG 2.2 AA violations at route /results/critical | tablet 768px | ar-rtl | project chromium | role clinician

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
    - region "المرضى" [ref=e26]:
      - list [ref=e27]:
        - listitem [ref=e28]:
          - link "المرضى" [ref=e29] [cursor=pointer]:
            - /url: /patients
            - text: ☻
        - listitem [ref=e30]:
          - link "نظرة عامة على المريض" [ref=e31] [cursor=pointer]:
            - /url: /patients/:id
            - text: ☻
        - listitem [ref=e32]:
          - link "الملف الطبي" [ref=e33] [cursor=pointer]:
            - /url: /patients/:id/chart
            - text: ☻
        - listitem [ref=e34]:
          - link "محرر الملاحظة" [ref=e35] [cursor=pointer]:
            - /url: /patients/:id/notes/:noteId
            - text: ☻
    - region "الطلبات" [ref=e36]:
      - list [ref=e37]:
        - listitem [ref=e38]:
          - link "الطلبات" [ref=e39] [cursor=pointer]:
            - /url: /orders
            - text: ▤
        - listitem [ref=e40]:
          - link "تفاصيل الطلب" [ref=e41] [cursor=pointer]:
            - /url: /orders/:id
            - text: ▤
    - region "النتائج" [ref=e42]:
      - list [ref=e43]:
        - listitem [ref=e44]:
          - link "النتائج" [ref=e45] [cursor=pointer]:
            - /url: /results
            - text: ◫
        - listitem [ref=e46]:
          - link "النتائج الحرجة" [ref=e47] [cursor=pointer]:
            - /url: ""
            - text: ◫
    - region "التخصصات" [ref=e48]:
      - list [ref=e49]:
        - listitem [ref=e50]:
          - link "الصيدلية" [ref=e51] [cursor=pointer]:
            - /url: /pharmacy
            - text: ⚙
    - region "الحساب" [ref=e52]:
      - list [ref=e53]:
        - listitem [ref=e54]:
          - link "الجلسات" [ref=e55] [cursor=pointer]:
            - /url: /account/sessions
            - text: ◍
  - generic [ref=e56]:
    - status "الإشعارات"
    - main [ref=e57]:
      - region "النتائج" [ref=e58]:
        - generic "النتائج" [ref=e59]:
          - generic [ref=e60]:
            - heading "النتائج" [level=2] [ref=e61]
            - paragraph [ref=e62]: لكل نتيجة نهائية أو نتيجة مصححة أو نتيجة حرجة مالك محدد وقائمة تغطية.
            - paragraph [ref=e63]: بيانات توضيحية فقط؛ لا توجد خدمة نتائج متصلة.
            - group "تصفية النتائج" [ref=e64]:
              - button "خاص بي 2" [pressed] [ref=e65] [cursor=pointer]
              - button "قائمة تغطيتي 1" [ref=e66] [cursor=pointer]
              - button "غير مطابقة 1" [ref=e67] [cursor=pointer]
          - region "النتائج الحرجة" [ref=e68]:
            - status [ref=e69]: "النتائج الحرجة: 2 تحتاج إجراءً"
            - generic [ref=e70]:
              - heading "النتائج الحرجة" [level=3] [ref=e71]:
                - generic [aria-hidden] [ref=e72]: ◆
                - text: النتائج الحرجة
              - generic [ref=e73]: 2 تحتاج إجراءً
              - paragraph [ref=e74]: "سياسة التصعيد: المالك، ثم قائمة التغطية الاحتياطية، ثم المدير الطبي"
            - list [ref=e75]:
              - listitem [ref=e76]:
                - generic [ref=e77]:
                  - generic [ref=e78]:
                    - generic [aria-hidden] [ref=e79]: ▲
                    - generic [ref=e80]: نتيجة حرجة
                  - generic [ref=e81]:
                    - generic [ref=e82]: موعد التسليم
                    - img "متأخرة" [ref=e83]: ⚠
                    - time [ref=e84]: 4:35 ص
                    - strong [ref=e85]: متأخرة بـ 15 دقيقة
                - paragraph [ref=e86]:
                  - strong [ref=e87]: Serum potassium
                  - text: ": 6.4 mmol/L"
                - paragraph [ref=e88]:
                  - text: أميرة بسام · MRN-SYN-4417 ·
                  - code [ref=e89]: ACC-SYN-90031
                  - text: ·
                  - generic [ref=e90]:
                    - text: تم التحقق من المختبر وإرسالها إلى المالك وقائمة التغطية
                    - time [ref=e91]: 4:05 ص
                - list [ref=e92]:
                  - listitem [ref=e93]:
                    - text: •
                    - time [ref=e94]:
                      - strong [ref=e95]: 4:05 ص
                    - text: تم التحقق من المختبر وإرسالها إلى المالك وقائمة التغطية
                  - listitem [ref=e96]:
                    - text: •
                    - time [ref=e97]:
                      - strong [ref=e98]: 4:07 ص
                    - text: أُرسل تنبيه إلى الطبيب المسؤول
                  - listitem [ref=e99]:
                    - text: •
                    - time [ref=e100]:
                      - strong [ref=e101]: 4:22 ص
                    - text: "محاولة اتصال هاتفي بالمريض: لا إجابة"
                  - listitem [ref=e102]:
                    - text: •
                    - time [ref=e103]:
                      - strong [ref=e104]: 4:35 ص
                    - text: انتهى الموعد، تم التصعيد إلى جهة الاتصال الاحتياطية
                - paragraph [ref=e105]: "المالك: Dr Synthetic Oryx · التغطية: Results backup queue"
                - generic [ref=e106]:
                  - button "تسجيل الاتصال والإعادة اللفظية" [ref=e107] [cursor=pointer]
                  - button "إقرار الاستلام" [ref=e108] [cursor=pointer]
                  - button "تصعيد فوري" [ref=e109] [cursor=pointer]
              - listitem [ref=e110]:
                - generic [ref=e111]:
                  - generic [ref=e112]:
                    - generic [aria-hidden] [ref=e113]: ▲
                    - generic [ref=e114]: نتيجة حرجة
                  - generic [ref=e115]:
                    - generic [ref=e116]: موعد التسليم
                    - time [ref=e117]: 5:10 ص
                    - strong [ref=e118]: في الموعد
                - paragraph [ref=e119]:
                  - strong [ref=e120]: Plasma glucose
                  - text: ": 2.9 mmol/L"
                - paragraph [ref=e121]:
                  - text: طارق ناصر · MRN-SYN-6620 ·
                  - code [ref=e122]: ACC-SYN-90044
                  - text: ·
                  - generic [ref=e123]:
                    - text: تم التحقق من المختبر وإرسالها إلى المالك وقائمة التغطية
                    - time [ref=e124]: 4:40 ص
                - list [ref=e125]:
                  - listitem [ref=e126]:
                    - text: •
                    - time [ref=e127]:
                      - strong [ref=e128]: 4:40 ص
                    - text: تم التحقق من المختبر وإرسالها إلى المالك وقائمة التغطية
                  - listitem [ref=e129]:
                    - text: •
                    - time [ref=e130]:
                      - strong [ref=e131]: 4:43 ص
                    - text: أُرسل تنبيه إلى الطبيب المسؤول
                - paragraph [ref=e132]: "المالك: لا يوجد مالك محدد · التغطية: Escalation queue"
                - generic [ref=e133]:
                  - button "تسجيل الاتصال والإعادة اللفظية" [ref=e134] [cursor=pointer]
                  - button "إقرار الاستلام" [ref=e135] [cursor=pointer]
                  - button "تصعيد فوري" [ref=e136] [cursor=pointer]
          - generic [ref=e137]:
            - region "صندوق النتائج" [ref=e138]:
              - heading "صندوق النتائج" [level=3] [ref=e139]
              - paragraph [ref=e140]: حالة المراجعة السريرية مستقلة عن حالة التسليم
              - table "صندوق النتائج" [ref=e141]:
                - caption [ref=e142]: صندوق النتائج
                - rowgroup [ref=e143]:
                  - row [ref=e144]:
                    - columnheader "المريض ورقم الملف" [ref=e145]
                    - columnheader "التقرير والتاريخ" [ref=e146]
                    - columnheader "المصدر" [ref=e147]
                    - columnheader "النوع" [ref=e148]
                    - columnheader "المراجعة" [ref=e149]
                    - columnheader "المالك" [ref=e150]
                - rowgroup [ref=e151]:
                  - row [ref=e152]:
                    - cell "نادية فاروق · MRN-SYN-1138" [ref=e153]
                    - cell "HbA1c assay · 4 مارس 2026" [ref=e154]
                    - cell "Synthetic North Lab" [ref=e155]
                    - cell "● نهائية" [ref=e156]
                    - cell "لم تُراجع" [ref=e157]
                    - cell "staff-synthetic-results-owner" [ref=e158]
                  - row [ref=e159]:
                    - cell "أميرة بسام · MRN-SYN-4417" [ref=e160]
                    - cell "Serum potassium · 9 مارس 2026" [ref=e161]
                    - cell "Synthetic Harbor Lab" [ref=e162]
                    - cell "▲ حرجة" [ref=e163]
                    - cell "إجراء قيد الانتظار" [ref=e164]
                    - cell "staff-synthetic-results-owner" [ref=e165]
            - 'region "التسوية: تقرير غير مطابق" [ref=e166]':
              - 'heading "التسوية: تقرير غير مطابق" [level=3] [ref=e167]'
              - paragraph [ref=e168]: ينتظر التقرير هنا حتى تتطابق هوية المريض والمصدر والرقم والجهة ورقم الطلب.
              - generic [ref=e169]:
                - paragraph [ref=e170]:
                  - text: يقول التقرير لينا فاروق (Lina Farouk) تاريخ الميلاد 12 أبريل 1991
                  - code [ref=e171]: ACC-SYN-90071
                - paragraph [ref=e172]:
                  - text: أقرب طلب لينا فاروق (Lina Farouq) تاريخ الميلاد 12 أبريل 1991
                  - code [ref=e173]: ACC-SYN-90071
                - paragraph [ref=e174]:
                  - strong [ref=e175]: الاسم مختلف. لا تربط قبل تأكيد المختبر.
              - generic [ref=e176]:
                - button "مراسلة المختبر" [ref=e177] [cursor=pointer]
                - button "إسناد مالك" [ref=e178] [cursor=pointer]
  - contentinfo [ref=e179]: نموذج تسجيل الدخول عبر Identity provider؛ لا يتم جمع بيانات الدخول هنا.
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
      |           ^ Error: serious/critical WCAG 2.2 AA violations at route /results/critical | tablet 768px | ar-rtl | project chromium | role clinician
  513 |       });
  514 |     }
  515 |   }
  516 | }
  517 | 
```