# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: accessibilityScanResponsive.spec.ts >> WCAG 2.2 AA: lab-release /lab/release at 768px (en) [role reception]
- Location: e2e/accessibilityScanResponsive.spec.ts:453:7

# Error details

```
Error: serious/critical WCAG 2.2 AA violations at route /lab/release | tablet 768px | en-ltr | project chromium | role reception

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
  - link "Skip to main content" [ref=e4] [cursor=pointer]:
    - /url: "#main"
  - banner [ref=e5]:
    - heading "Aurevia Care · Staff Portal" [level=1] [ref=e6]
    - navigation "Staff Portal" [ref=e7]:
      - generic [ref=e8]:
        - generic [ref=e9]:
          - generic [ref=e10]: Organization
          - combobox "Organization" [ref=e11]:
            - option "Synthetic Alpha Clinic" [selected]
            - option "Synthetic Beta Lab"
        - status [ref=e12]: Synthetic Alpha Clinic
    - button "Theme" [ref=e13] [cursor=pointer]
    - button "Language" [ref=e14] [cursor=pointer]
    - group "User menu" [ref=e15]:
      - text: Synthetic Reception
      - button "Sign out" [ref=e16] [cursor=pointer]
  - group "Sections" [ref=e17]:
    - region "Today" [ref=e18]:
      - list [ref=e19]:
        - listitem [ref=e20]:
          - link "Today" [ref=e21] [cursor=pointer]:
            - /url: /
            - text: ◉
    - region "Scheduling" [ref=e22]:
      - list [ref=e23]:
        - listitem [ref=e24]:
          - link "Schedule" [ref=e25] [cursor=pointer]:
            - /url: /schedule
            - text: ▦
        - listitem [ref=e26]:
          - link "Book appointment" [ref=e27] [cursor=pointer]:
            - /url: /schedule/book
            - text: ▦
    - region "Clinic" [ref=e28]:
      - list [ref=e29]:
        - listitem [ref=e30]:
          - link "Check-in" [ref=e31] [cursor=pointer]:
            - /url: /checkin
            - text: ✚
    - region "Patients" [ref=e32]:
      - list [ref=e33]:
        - listitem [ref=e34]:
          - link "Patients" [ref=e35] [cursor=pointer]:
            - /url: /patients
            - text: ☻
    - region "Account" [ref=e36]:
      - list [ref=e37]:
        - listitem [ref=e38]:
          - link "Sessions" [ref=e39] [cursor=pointer]:
            - /url: /account/sessions
            - text: ◍
  - generic [ref=e40]:
    - status "Notifications"
    - main [active] [ref=e41]:
      - generic [ref=e42]:
        - generic [ref=e43]:
          - heading "Laboratory report release and corrections" [level=2] [ref=e44]
          - paragraph [ref=e45]: Synthetic data only. No patient record or analyser is connected.
        - table "Side-by-side revision comparison for accession LAB-1042" [ref=e46]:
          - caption [ref=e47]:
            - text: Side-by-side revision comparison for accession
            - code [ref=e48]: LAB-1042
          - rowgroup [ref=e49]:
            - row [ref=e50]:
              - columnheader "Test" [ref=e51]
              - columnheader "Original (v1)" [ref=e52]
              - columnheader "Corrected (v2)" [ref=e53]
              - columnheader "Change" [ref=e54]
          - rowgroup [ref=e55]:
            - row [ref=e56]:
              - rowheader "Hemoglobin" [ref=e57]
              - cell [ref=e58]:
                - code [ref=e59]: 13.2 g/dL
              - cell [ref=e60]:
                - code [ref=e61]: 7.4 g/dL
              - cell "Changed" [ref=e62]: ✎ Changed
            - row [ref=e63]:
              - rowheader "Potassium" [ref=e64]
              - cell [ref=e65]:
                - code [ref=e66]: 4.2 mmol/L
              - cell [ref=e67]:
                - code [ref=e68]: 4.2 mmol/L
              - cell "Unchanged" [ref=e69]: = Unchanged
            - row [ref=e70]:
              - rowheader "Sodium" [ref=e71]
              - cell [ref=e72]:
                - code [ref=e73]: 139 mmol/L
              - cell "Not present in this revision" [ref=e74]
              - cell "Removed" [ref=e75]: − Removed
            - row [ref=e76]:
              - rowheader "Vitamin D" [ref=e77]
              - cell "Not present in this revision" [ref=e78]
              - cell [ref=e79]:
                - code [ref=e80]: 22 ng/mL
              - cell "Added" [ref=e81]: + Added
        - region "Correction" [ref=e82]:
          - heading "Correction" [level=3] [ref=e83]
          - generic [ref=e84]: What changed
          - textbox "What changed" [ref=e85]: Hemoglobin 13.2 to 7.4 g/dL; Sodium removed; Vitamin D added
          - generic [ref=e86]: Reason for correction (required)
          - textbox "Reason for correction (required)" [invalid] [ref=e87]
          - alert [ref=e88]: State why this correction is needed before recording it.
          - button "Record correction" [disabled] [ref=e89]
        - region "Withdrawal" [ref=e90]:
          - heading "Withdrawal" [level=3] [ref=e91]
          - paragraph [ref=e92]: Withdrawing removes the report from both clinician and patient view and records an entered-in-error state.
          - generic [ref=e93]: Reason for withdrawal (required)
          - textbox "Reason for withdrawal (required)" [invalid] [ref=e94]
          - alert [ref=e95]: State why this report is being withdrawn.
          - button "Withdraw report" [disabled] [ref=e96]
        - region "Release status" [ref=e97]:
          - heading "Release status" [level=3] [ref=e98]
          - paragraph [ref=e99]: "Report state: Final"
          - paragraph [ref=e100]: "Clinician: Released"
          - paragraph [ref=e101]: "Patient: Released"
  - contentinfo [ref=e102]: Identity provider placeholder. No credentials are collected here.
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
      |           ^ Error: serious/critical WCAG 2.2 AA violations at route /lab/release | tablet 768px | en-ltr | project chromium | role reception
  513 |       });
  514 |     }
  515 |   }
  516 | }
  517 | 
```