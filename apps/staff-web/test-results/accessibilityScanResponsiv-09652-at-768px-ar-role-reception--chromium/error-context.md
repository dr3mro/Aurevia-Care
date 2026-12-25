# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: accessibilityScanResponsive.spec.ts >> WCAG 2.2 AA: partner-board /operations/partner-board at 768px (ar) [role reception]
- Location: e2e/accessibilityScanResponsive.spec.ts:453:7

# Error details

```
Error: serious/critical WCAG 2.2 AA violations at route /operations/partner-board | tablet 768px | ar-rtl | project chromium | role reception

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
          - heading "لوحة واجهات الشركاء وانقطاع الخدمة" [level=2] [ref=e44]
          - paragraph [ref=e45]: بيانات توضيحية فقط؛ لا يوجد شريك متصل، والحالة وقائمة الانتظار أمثلة توضيحية.
        - 'region "لوحة الشريك: مختبر النور" [ref=e46]':
          - generic [ref=e47]:
            - heading "مختبر النور" [level=3] [ref=e48]
            - paragraph [ref=e49]: "حالة الواجهة: متدنٍ"
            - paragraph [ref=e50]: "آخر فحص: 21‏/11‏/2026، 10:15 ص"
            - paragraph [ref=e51]: "قيد الانتظار: 3"
            - paragraph [ref=e52]: "متعثر: 2"
          - table "الطلبات والوصفات قيد الانتظار" [ref=e53]:
            - caption [ref=e54]: الطلبات والوصفات قيد الانتظار
            - rowgroup [ref=e55]:
              - row [ref=e56]:
                - columnheader "المرجع" [ref=e57]
                - columnheader "النوع" [ref=e58]
                - columnheader "المدة" [ref=e59]
                - columnheader "سير العمل" [ref=e60]
                - columnheader "الإرسال" [ref=e61]
                - columnheader "المراجعة السريرية" [ref=e62]
                - columnheader "الجهة المستلمة" [ref=e63]
                - columnheader "الحالة" [ref=e64]
            - rowgroup [ref=e65]:
              - row [ref=e66]:
                - cell [ref=e67]:
                  - code [ref=e68]: LAB-1042
                - cell "طلب" [ref=e69]
                - cell "بانتظار 47 دقيقة" [ref=e70]
                - cell "مقبول" [ref=e71]
                - cell "فشل" [ref=e72]
                - cell "لم تُراجع" [ref=e73]
                - cell "لا توجد استجابة بعد" [ref=e74]
                - cell "متعثر" [ref=e75]
              - row [ref=e76]:
                - cell [ref=e77]:
                  - code [ref=e78]: LAB-1043
                - cell "طلب" [ref=e79]
                - cell "بانتظار 12 دقيقة" [ref=e80]
                - cell "مطلوب" [ref=e81]
                - cell "أُرسل" [ref=e82]
                - cell "لم تُراجع" [ref=e83]
                - cell "لا توجد استجابة بعد" [ref=e84]
                - cell "متعثر" [ref=e85]
              - row [ref=e86]:
                - cell [ref=e87]:
                  - code [ref=e88]: LAB-1044
                - cell "طلب" [ref=e89]
                - cell "بانتظار 6 دقيقة" [ref=e90]
                - cell "مكتمل" [ref=e91]
                - cell "تم التسليم" [ref=e92]
                - cell "تم الحسم" [ref=e93]
                - cell "مقبول" [ref=e94]
                - cell "في المسار" [ref=e95]
          - region "إجراء الاحتياط لـ مختبر النور" [ref=e96]:
            - heading "إجراء الاحتياط اليدوي" [level=4] [ref=e97]
            - 'link "الإجراء اليدوي: رفع يدوي" [ref=e98] [cursor=pointer]':
              - /url: "#fallback-lab"
            - generic [ref=e99]:
              - paragraph [ref=e100]: ارفع ملف الشريك عبر القناة المعتمدة وسجّل دليل التحقق قبل استخدامه.
              - paragraph [ref=e101]: يجب أن تسجّل الإجراءات اليدوية دليل التسليم والتحقق.
        - 'region "لوحة الشريك: Synthetic Imaging Partner" [ref=e102]':
          - generic [ref=e103]:
            - heading "Synthetic Imaging Partner" [level=3] [ref=e104]
            - paragraph [ref=e105]: "حالة الواجهة: معطل"
            - paragraph [ref=e106]: "آخر فحص: 21‏/11‏/2026، 10:15 ص"
            - paragraph [ref=e107]: "قيد الانتظار: 2"
            - paragraph [ref=e108]: "متعثر: 1"
          - table "الطلبات والوصفات قيد الانتظار" [ref=e109]:
            - caption [ref=e110]: الطلبات والوصفات قيد الانتظار
            - rowgroup [ref=e111]:
              - row [ref=e112]:
                - columnheader "المرجع" [ref=e113]
                - columnheader "النوع" [ref=e114]
                - columnheader "المدة" [ref=e115]
                - columnheader "سير العمل" [ref=e116]
                - columnheader "الإرسال" [ref=e117]
                - columnheader "المراجعة السريرية" [ref=e118]
                - columnheader "الجهة المستلمة" [ref=e119]
                - columnheader "الحالة" [ref=e120]
            - rowgroup [ref=e121]:
              - row [ref=e122]:
                - cell [ref=e123]:
                  - code [ref=e124]: RAD-2201
                - cell "طلب" [ref=e125]
                - cell "بانتظار 95 دقيقة" [ref=e126]
                - cell "قيد المعالجة" [ref=e127]
                - cell "قيد الانتظار" [ref=e128]
                - cell "إجراء مطلوب" [ref=e129]
                - cell "طلب توضيح" [ref=e130]
                - cell "متعثر" [ref=e131]
              - row [ref=e132]:
                - cell [ref=e133]:
                  - code [ref=e134]: RAD-2202
                - cell "طلب" [ref=e135]
                - cell "بانتظار 8 دقيقة" [ref=e136]
                - cell "مقبول" [ref=e137]
                - cell "تم التسليم" [ref=e138]
                - cell "أُقرّ" [ref=e139]
                - cell "مقبول" [ref=e140]
                - cell "في المسار" [ref=e141]
          - region "إجراء الاحتياط لـ Synthetic Imaging Partner" [ref=e142]:
            - heading "إجراء الاحتياط اليدوي" [level=4] [ref=e143]
            - 'link "الإجراء اليدوي: اتصال" [ref=e144] [cursor=pointer]':
              - /url: "#fallback-imaging"
            - generic [ref=e145]:
              - paragraph [ref=e146]: اتصل بجهة الاتصال المعتمدة لدى الشريك وسجّل القراءة المتبادلة ودليل التحقق.
              - paragraph [ref=e147]: يجب أن تسجّل الإجراءات اليدوية دليل التسليم والتحقق.
        - 'region "لوحة الشريك: Synthetic Pharmacy Partner" [ref=e148]':
          - generic [ref=e149]:
            - heading "Synthetic Pharmacy Partner" [level=3] [ref=e150]
            - paragraph [ref=e151]: "حالة الواجهة: سليم"
            - paragraph [ref=e152]: "آخر فحص: 21‏/11‏/2026، 10:15 ص"
            - paragraph [ref=e153]: "قيد الانتظار: 2"
            - paragraph [ref=e154]: "متعثر: 1"
          - table "الطلبات والوصفات قيد الانتظار" [ref=e155]:
            - caption [ref=e156]: الطلبات والوصفات قيد الانتظار
            - rowgroup [ref=e157]:
              - row [ref=e158]:
                - columnheader "المرجع" [ref=e159]
                - columnheader "النوع" [ref=e160]
                - columnheader "المدة" [ref=e161]
                - columnheader "سير العمل" [ref=e162]
                - columnheader "الإرسال" [ref=e163]
                - columnheader "المراجعة السريرية" [ref=e164]
                - columnheader "الجهة المستلمة" [ref=e165]
                - columnheader "الحالة" [ref=e166]
            - rowgroup [ref=e167]:
              - row [ref=e168]:
                - cell [ref=e169]:
                  - code [ref=e170]: RX-3301
                - cell "وصفة" [ref=e171]
                - cell "بانتظار 33 دقيقة" [ref=e172]
                - cell "مقبول" [ref=e173]
                - cell "تم التسليم" [ref=e174]
                - cell "لم تُراجع" [ref=e175]
                - cell "مقبول" [ref=e176]
                - cell "متعثر" [ref=e177]
              - row [ref=e178]:
                - cell [ref=e179]:
                  - code [ref=e180]: RX-3302
                - cell "وصفة" [ref=e181]
                - cell "بانتظار 4 دقيقة" [ref=e182]
                - cell "قيد المعالجة" [ref=e183]
                - cell "تم التسليم" [ref=e184]
                - cell "أُقرّ" [ref=e185]
                - cell "مقبول" [ref=e186]
                - cell "في المسار" [ref=e187]
          - region "إجراء الاحتياط لـ Synthetic Pharmacy Partner" [ref=e188]:
            - heading "إجراء الاحتياط اليدوي" [level=4] [ref=e189]
            - 'link "الإجراء اليدوي: طباعة" [ref=e190] [cursor=pointer]':
              - /url: "#fallback-pharmacy"
            - generic [ref=e191]:
              - paragraph [ref=e192]: اطبع النموذج المعتمد محليًا وسجّل دليل التسليم والتحقق.
              - paragraph [ref=e193]: يجب أن تسجّل الإجراءات اليدوية دليل التسليم والتحقق.
  - contentinfo [ref=e194]: نموذج تسجيل الدخول عبر Identity provider؛ لا يتم جمع بيانات الدخول هنا.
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
      |           ^ Error: serious/critical WCAG 2.2 AA violations at route /operations/partner-board | tablet 768px | ar-rtl | project chromium | role reception
  513 |       });
  514 |     }
  515 |   }
  516 | }
  517 | 
```