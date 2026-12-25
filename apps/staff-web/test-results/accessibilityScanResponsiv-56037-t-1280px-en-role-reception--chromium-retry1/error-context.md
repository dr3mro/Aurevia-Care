# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: accessibilityScanResponsive.spec.ts >> WCAG 2.2 AA: schedule-book /schedule/book at 1280px (en) [role reception]
- Location: e2e/accessibilityScanResponsive.spec.ts:453:7

# Error details

```
Error: serious/critical WCAG 2.2 AA violations at route /schedule/book | desktop 1280px | en-ltr | project chromium | role reception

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
            - /url: ""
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
        - status [ref=e48]:
          - heading "Nothing to show" [level=2] [ref=e50]
        - region "Scheduling" [ref=e51]:
          - navigation "Reception sections" [ref=e52]:
            - generic [ref=e53]:
              - generic [aria-hidden] [ref=e54]: A
              - strong [ref=e55]: Aurevia Care
            - list [ref=e56]:
              - listitem [ref=e57]:
                - button "Today" [ref=e58] [cursor=pointer]
              - listitem [ref=e60]:
                - button "Patients" [ref=e61] [cursor=pointer]
              - listitem [ref=e63]:
                - button "Schedule" [ref=e64] [cursor=pointer]
              - listitem [ref=e66]:
                - button "Messages 3 unread" [ref=e67] [cursor=pointer]:
                  - generic [ref=e68]: Messages
                  - generic [ref=e69]: 3 unread
              - listitem [ref=e70]:
                - button "Finance" [ref=e71] [cursor=pointer]
            - generic [ref=e73]:
              - generic [ref=e74]: Reception
              - strong [ref=e75]: Synthetic Receptionist
              - generic [ref=e76]: Session ends in 14 min idle
          - generic [ref=e77]:
            - generic [ref=e78]:
              - generic [ref=e79]:
                - heading "Today" [level=1] [ref=e80]
                - paragraph [ref=e81]: March 9, 2026 · Harbor Family Clinic, Brooklyn site · time zone America/New_York
              - generic [ref=e82]:
                - generic [ref=e83]: Facility
                - combobox "Facility" [ref=e84]:
                  - option "Harbor Family Clinic, Brooklyn site" [selected]
                  - option "Harbor Family Clinic, Lab site"
                - group "Language" [ref=e85]:
                  - button "English" [pressed] [ref=e86] [cursor=pointer]
                  - button "العربية" [ref=e87] [cursor=pointer]
                - button "New booking" [ref=e88] [cursor=pointer]
            - heading "Scheduling" [level=2] [ref=e89]
            - paragraph [ref=e90]: Synthetic data only. Appointments are read from and written to the connected API.
            - status "Scheduling status"
            - region "Today state summary" [ref=e91]:
              - generic [ref=e92]:
                - generic [ref=e93]:
                  - generic [ref=e94]: Booked
                  - strong [ref=e95]: "0"
                  - generic [ref=e96]: 0 need check-in
                - generic [ref=e97]:
                  - generic [ref=e98]: Checked in
                  - strong [ref=e99]: "0"
                  - generic [ref=e100]: Longest wait 0 min
                - generic [ref=e101]:
                  - generic [ref=e102]: In progress
                  - strong [ref=e103]: "0"
                  - generic [ref=e104]: 0 rooms in use
                - generic [ref=e105]:
                  - generic [ref=e106]: Completed
                  - strong [ref=e107]: "0"
                  - generic [ref=e108]: "Notes unsigned: 0"
                - generic [ref=e109]:
                  - generic [ref=e110]: No-show
                  - strong [ref=e111]: "0"
                  - generic [ref=e112]: Reason recorded
            - generic [ref=e113]:
              - generic [ref=e114]:
                - heading "Worklist, ordered by scheduled time" [level=3] [ref=e115]
                - group "Worklist range" [ref=e116]:
                  - button "Day" [pressed] [ref=e117] [cursor=pointer]
                  - button "Week" [ref=e118] [cursor=pointer]
                - group "Worklist filters" [ref=e119]:
                  - button "All" [pressed] [ref=e120] [cursor=pointer]
                  - button "Needs check-in" [ref=e121] [cursor=pointer]
                  - button "Waiting over 15 min" [ref=e122] [cursor=pointer]
                - table "Appointments by scheduled time" [ref=e123]:
                  - caption [ref=e124]: Appointments by scheduled time
                  - rowgroup [ref=e125]:
                    - row [ref=e126]:
                      - columnheader "TIME" [ref=e127]
                      - columnheader "PATIENT" [ref=e128]
                      - columnheader "VISIT" [ref=e129]
                      - columnheader "CLINICIAN AND ROOM" [ref=e130]
                      - columnheader "STATE" [ref=e131]
                      - columnheader "ASSIGNED" [ref=e132]
                      - columnheader "ACTIONS" [ref=e133]
                  - rowgroup [ref=e134]:
                    - row [ref=e135]:
                      - cell "No appointments in this range." [ref=e136]
                - generic [ref=e137]:
                  - generic [ref=e138]: Showing 0 rows
                  - generic [ref=e139]: Updated 12 s ago
              - generic [ref=e140]:
                - generic [ref=e141]:
                  - heading "Check in" [level=3] [ref=e142]
                  - paragraph [ref=e143]: Select a booked row to prepare check-in.
                - region "Booking check" [ref=e144]:
                  - heading "Booking check" [level=3] [ref=e145]
                  - alert [ref=e146]:
                    - strong [ref=e147]: Slot just taken
                    - paragraph [ref=e148]: Room 3 at 10:15 AM · another synthetic user
                  - paragraph [ref=e149]: Nearest free slots
                  - generic [ref=e150]:
                    - button "10:30 AM" [ref=e152] [cursor=pointer]
                    - button "10:45 AM" [ref=e154] [cursor=pointer]
                    - button "11:00 AM" [ref=e156] [cursor=pointer]
                  - paragraph [ref=e157]: Overlap on a protected resource is blocked in one transaction.
                - form "Book an appointment" [ref=e158]:
                  - generic [ref=e160]:
                    - generic [ref=e161]:
                      - generic [ref=e162]: Facility code
                      - textbox "Facility code" [ref=e163]:
                        - /placeholder: MAIN
                    - generic [ref=e164]:
                      - generic [ref=e165]: Patient identifier
                      - textbox "Patient identifier" [ref=e166]:
                        - /placeholder: synthetic-patient-001
                    - generic [ref=e167]:
                      - generic [ref=e168]: Visit type
                      - textbox "Visit type" [ref=e169]:
                        - /placeholder: follow-up
                    - generic [ref=e170]:
                      - generic [ref=e171]: Protected resource
                      - textbox "Protected resource" [ref=e172]:
                        - /placeholder: clinician-7
                    - generic [ref=e173]:
                      - generic [ref=e174]: Start instant (UTC ISO)
                      - textbox "Start instant (UTC ISO)" [ref=e175]:
                        - /placeholder: 2026-03-09T07:00:00Z
                    - generic [ref=e176]:
                      - paragraph [ref=e177]: Enter the clinician resource code. The room is not selected in this screen.
                      - status
                  - button "Book" [ref=e179] [cursor=pointer]
  - contentinfo [ref=e180]: Identity provider placeholder. No credentials are collected here.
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
      |           ^ Error: serious/critical WCAG 2.2 AA violations at route /schedule/book | desktop 1280px | en-ltr | project chromium | role reception
  513 |       });
  514 |     }
  515 |   }
  516 | }
  517 | 
```