# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: accessibilityScanResponsive.spec.ts >> WCAG 2.2 AA: partner-board /operations/partner-board at 1280px (ar) [role reception]
- Location: e2e/accessibilityScanResponsive.spec.ts:453:7

# Error details

```
Error: serious/critical WCAG 2.2 AA violations at route /operations/partner-board | desktop 1280px | ar-rtl | project chromium | role reception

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
          - heading "لوحة واجهات الشركاء وانقطاع الخدمة" [level=2] [ref=e49]
          - paragraph [ref=e50]: بيانات توضيحية فقط؛ لا يوجد شريك متصل، والحالة وقائمة الانتظار أمثلة توضيحية.
        - 'region "لوحة الشريك: مختبر النور" [ref=e51]':
          - generic [ref=e52]:
            - heading "مختبر النور" [level=3] [ref=e53]
            - paragraph [ref=e54]: "حالة الواجهة: متدنٍ"
            - paragraph [ref=e55]: "آخر فحص: 21‏/11‏/2026، 10:15 ص"
            - paragraph [ref=e56]: "قيد الانتظار: 3"
            - paragraph [ref=e57]: "متعثر: 2"
          - table "الطلبات والوصفات قيد الانتظار" [ref=e58]:
            - caption [ref=e59]: الطلبات والوصفات قيد الانتظار
            - rowgroup [ref=e60]:
              - row [ref=e61]:
                - columnheader "المرجع" [ref=e62]
                - columnheader "النوع" [ref=e63]
                - columnheader "المدة" [ref=e64]
                - columnheader "سير العمل" [ref=e65]
                - columnheader "الإرسال" [ref=e66]
                - columnheader "المراجعة السريرية" [ref=e67]
                - columnheader "الجهة المستلمة" [ref=e68]
                - columnheader "الحالة" [ref=e69]
            - rowgroup [ref=e70]:
              - row [ref=e71]:
                - cell [ref=e72]:
                  - code [ref=e73]: LAB-1042
                - cell "طلب" [ref=e74]
                - cell "بانتظار 47 دقيقة" [ref=e75]
                - cell "مقبول" [ref=e76]
                - cell "فشل" [ref=e77]
                - cell "لم تُراجع" [ref=e78]
                - cell "لا توجد استجابة بعد" [ref=e79]
                - cell "متعثر" [ref=e80]
              - row [ref=e81]:
                - cell [ref=e82]:
                  - code [ref=e83]: LAB-1043
                - cell "طلب" [ref=e84]
                - cell "بانتظار 12 دقيقة" [ref=e85]
                - cell "مطلوب" [ref=e86]
                - cell "أُرسل" [ref=e87]
                - cell "لم تُراجع" [ref=e88]
                - cell "لا توجد استجابة بعد" [ref=e89]
                - cell "متعثر" [ref=e90]
              - row [ref=e91]:
                - cell [ref=e92]:
                  - code [ref=e93]: LAB-1044
                - cell "طلب" [ref=e94]
                - cell "بانتظار 6 دقيقة" [ref=e95]
                - cell "مكتمل" [ref=e96]
                - cell "تم التسليم" [ref=e97]
                - cell "تم الحسم" [ref=e98]
                - cell "مقبول" [ref=e99]
                - cell "في المسار" [ref=e100]
          - region "إجراء الاحتياط لـ مختبر النور" [ref=e101]:
            - heading "إجراء الاحتياط اليدوي" [level=4] [ref=e102]
            - 'link "الإجراء اليدوي: رفع يدوي" [ref=e103] [cursor=pointer]':
              - /url: "#fallback-lab"
            - generic [ref=e104]:
              - paragraph [ref=e105]: ارفع ملف الشريك عبر القناة المعتمدة وسجّل دليل التحقق قبل استخدامه.
              - paragraph [ref=e106]: يجب أن تسجّل الإجراءات اليدوية دليل التسليم والتحقق.
        - 'region "لوحة الشريك: Synthetic Imaging Partner" [ref=e107]':
          - generic [ref=e108]:
            - heading "Synthetic Imaging Partner" [level=3] [ref=e109]
            - paragraph [ref=e110]: "حالة الواجهة: معطل"
            - paragraph [ref=e111]: "آخر فحص: 21‏/11‏/2026، 10:15 ص"
            - paragraph [ref=e112]: "قيد الانتظار: 2"
            - paragraph [ref=e113]: "متعثر: 1"
          - table "الطلبات والوصفات قيد الانتظار" [ref=e114]:
            - caption [ref=e115]: الطلبات والوصفات قيد الانتظار
            - rowgroup [ref=e116]:
              - row [ref=e117]:
                - columnheader "المرجع" [ref=e118]
                - columnheader "النوع" [ref=e119]
                - columnheader "المدة" [ref=e120]
                - columnheader "سير العمل" [ref=e121]
                - columnheader "الإرسال" [ref=e122]
                - columnheader "المراجعة السريرية" [ref=e123]
                - columnheader "الجهة المستلمة" [ref=e124]
                - columnheader "الحالة" [ref=e125]
            - rowgroup [ref=e126]:
              - row [ref=e127]:
                - cell [ref=e128]:
                  - code [ref=e129]: RAD-2201
                - cell "طلب" [ref=e130]
                - cell "بانتظار 95 دقيقة" [ref=e131]
                - cell "قيد المعالجة" [ref=e132]
                - cell "قيد الانتظار" [ref=e133]
                - cell "إجراء مطلوب" [ref=e134]
                - cell "طلب توضيح" [ref=e135]
                - cell "متعثر" [ref=e136]
              - row [ref=e137]:
                - cell [ref=e138]:
                  - code [ref=e139]: RAD-2202
                - cell "طلب" [ref=e140]
                - cell "بانتظار 8 دقيقة" [ref=e141]
                - cell "مقبول" [ref=e142]
                - cell "تم التسليم" [ref=e143]
                - cell "أُقرّ" [ref=e144]
                - cell "مقبول" [ref=e145]
                - cell "في المسار" [ref=e146]
          - region "إجراء الاحتياط لـ Synthetic Imaging Partner" [ref=e147]:
            - heading "إجراء الاحتياط اليدوي" [level=4] [ref=e148]
            - 'link "الإجراء اليدوي: اتصال" [ref=e149] [cursor=pointer]':
              - /url: "#fallback-imaging"
            - generic [ref=e150]:
              - paragraph [ref=e151]: اتصل بجهة الاتصال المعتمدة لدى الشريك وسجّل القراءة المتبادلة ودليل التحقق.
              - paragraph [ref=e152]: يجب أن تسجّل الإجراءات اليدوية دليل التسليم والتحقق.
        - 'region "لوحة الشريك: Synthetic Pharmacy Partner" [ref=e153]':
          - generic [ref=e154]:
            - heading "Synthetic Pharmacy Partner" [level=3] [ref=e155]
            - paragraph [ref=e156]: "حالة الواجهة: سليم"
            - paragraph [ref=e157]: "آخر فحص: 21‏/11‏/2026، 10:15 ص"
            - paragraph [ref=e158]: "قيد الانتظار: 2"
            - paragraph [ref=e159]: "متعثر: 1"
          - table "الطلبات والوصفات قيد الانتظار" [ref=e160]:
            - caption [ref=e161]: الطلبات والوصفات قيد الانتظار
            - rowgroup [ref=e162]:
              - row [ref=e163]:
                - columnheader "المرجع" [ref=e164]
                - columnheader "النوع" [ref=e165]
                - columnheader "المدة" [ref=e166]
                - columnheader "سير العمل" [ref=e167]
                - columnheader "الإرسال" [ref=e168]
                - columnheader "المراجعة السريرية" [ref=e169]
                - columnheader "الجهة المستلمة" [ref=e170]
                - columnheader "الحالة" [ref=e171]
            - rowgroup [ref=e172]:
              - row [ref=e173]:
                - cell [ref=e174]:
                  - code [ref=e175]: RX-3301
                - cell "وصفة" [ref=e176]
                - cell "بانتظار 33 دقيقة" [ref=e177]
                - cell "مقبول" [ref=e178]
                - cell "تم التسليم" [ref=e179]
                - cell "لم تُراجع" [ref=e180]
                - cell "مقبول" [ref=e181]
                - cell "متعثر" [ref=e182]
              - row [ref=e183]:
                - cell [ref=e184]:
                  - code [ref=e185]: RX-3302
                - cell "وصفة" [ref=e186]
                - cell "بانتظار 4 دقيقة" [ref=e187]
                - cell "قيد المعالجة" [ref=e188]
                - cell "تم التسليم" [ref=e189]
                - cell "أُقرّ" [ref=e190]
                - cell "مقبول" [ref=e191]
                - cell "في المسار" [ref=e192]
          - region "إجراء الاحتياط لـ Synthetic Pharmacy Partner" [ref=e193]:
            - heading "إجراء الاحتياط اليدوي" [level=4] [ref=e194]
            - 'link "الإجراء اليدوي: طباعة" [ref=e195] [cursor=pointer]':
              - /url: "#fallback-pharmacy"
            - generic [ref=e196]:
              - paragraph [ref=e197]: اطبع النموذج المعتمد محليًا وسجّل دليل التسليم والتحقق.
              - paragraph [ref=e198]: يجب أن تسجّل الإجراءات اليدوية دليل التسليم والتحقق.
  - contentinfo [ref=e199]: نموذج تسجيل الدخول عبر Identity provider؛ لا يتم جمع بيانات الدخول هنا.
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
      |           ^ Error: serious/critical WCAG 2.2 AA violations at route /operations/partner-board | desktop 1280px | ar-rtl | project chromium | role reception
  513 |       });
  514 |     }
  515 |   }
  516 | }
  517 | 
```