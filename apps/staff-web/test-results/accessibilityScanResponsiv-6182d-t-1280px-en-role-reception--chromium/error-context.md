# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: accessibilityScanResponsive.spec.ts >> WCAG 2.2 AA: pharmacy-item /pharmacy/prescription-00000000-0000-0000-0000-000000000001 at 1280px (en) [role reception]
- Location: e2e/accessibilityScanResponsive.spec.ts:453:7

# Error details

```
Error: serious/critical WCAG 2.2 AA violations at route /pharmacy/prescription-00000000-0000-0000-0000-000000000001 | desktop 1280px | en-ltr | project chromium | role reception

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
      - heading "Today" [level=2] [ref=e19]
      - list [ref=e20]:
        - listitem [ref=e21]:
          - link "Today" [ref=e22] [cursor=pointer]:
            - /url: /
    - region "Scheduling" [ref=e23]:
      - heading "Scheduling" [level=2] [ref=e24]
      - list [ref=e25]:
        - listitem [ref=e26]:
          - link "Schedule" [ref=e27] [cursor=pointer]:
            - /url: /schedule
        - listitem [ref=e28]:
          - link "Book appointment" [ref=e29] [cursor=pointer]:
            - /url: /schedule/book
    - region "Clinic" [ref=e30]:
      - heading "Clinic" [level=2] [ref=e31]
      - list [ref=e32]:
        - listitem [ref=e33]:
          - link "Check-in" [ref=e34] [cursor=pointer]:
            - /url: /checkin
    - region "Patients" [ref=e35]:
      - heading "Patients" [level=2] [ref=e36]
      - list [ref=e37]:
        - listitem [ref=e38]:
          - link "Patients" [ref=e39] [cursor=pointer]:
            - /url: /patients
    - region "Account" [ref=e40]:
      - heading "Account" [level=2] [ref=e41]
      - list [ref=e42]:
        - listitem [ref=e43]:
          - link "Sessions" [ref=e44] [cursor=pointer]:
            - /url: /account/sessions
  - generic [ref=e45]:
    - status "Notifications"
    - main [active] [ref=e46]:
      - generic [ref=e47]:
        - generic [ref=e48]:
          - heading "Prescription detail" [level=2] [ref=e49]
          - paragraph [ref=e50]: Synthetic data only. Prescriptions are read from and written to the connected API.
        - region "Prescription detail" [ref=e51]:
          - heading "Prescription detail" [level=3] [ref=e52]
          - generic [ref=e53]:
            - term [ref=e54]: Patient
            - definition [ref=e55]: synthetic-dispensing-reference
            - term [ref=e56]: Medication
            - definition [ref=e57]: Synthetic medication
            - term [ref=e58]: Dose
            - definition [ref=e59]: 1 tablet
            - term [ref=e60]: Quantity
            - definition [ref=e61]: "10"
            - term [ref=e62]: Instructions
            - definition [ref=e63]: 10 mg; oral; daily
            - term [ref=e64]: Prescriber
            - definition [ref=e65]: synthetic.prescriber
            - term [ref=e66]: Submission
            - definition [ref=e67]:
              - code [ref=e68]: synthetic-submission-0001
            - term [ref=e69]: State
            - definition [ref=e70]: Submitted
        - region "Accepted" [ref=e71]:
          - paragraph [ref=e72]: "Accepted: No"
          - paragraph [ref=e73]: "Dispensed: No"
        - region "Status history" [ref=e74]:
          - heading "Status history" [level=3] [ref=e75]
          - paragraph [ref=e76]: No status facts recorded.
        - region "Review and respond" [ref=e77]:
          - heading "Review and respond" [level=3] [ref=e78]
          - button "Accept" [ref=e79] [cursor=pointer]
          - generic [ref=e80]:
            - generic [ref=e81]: Reason (required)
            - textbox "Reason (required)" [ref=e82]
          - button "Reject prescription" [ref=e83] [cursor=pointer]
          - generic [ref=e84]:
            - generic [ref=e85]: Question (required)
            - textbox "Question (required)" [ref=e86]
          - button "Send clarification request" [ref=e87] [cursor=pointer]
          - button "Record dispensing evidence" [ref=e88] [cursor=pointer]
  - contentinfo [ref=e89]: Identity provider placeholder. No credentials are collected here.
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
      |           ^ Error: serious/critical WCAG 2.2 AA violations at route /pharmacy/prescription-00000000-0000-0000-0000-000000000001 | desktop 1280px | en-ltr | project chromium | role reception
  513 |       });
  514 |     }
  515 |   }
  516 | }
  517 | 
```