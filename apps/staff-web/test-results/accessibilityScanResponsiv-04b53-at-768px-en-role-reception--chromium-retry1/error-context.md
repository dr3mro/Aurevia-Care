# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: accessibilityScanResponsive.spec.ts >> WCAG 2.2 AA: schedule-book /schedule/book at 768px (en) [role reception]
- Location: e2e/accessibilityScanResponsive.spec.ts:453:7

# Error details

```
Error: serious/critical WCAG 2.2 AA violations at route /schedule/book | tablet 768px | en-ltr | project chromium | role reception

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
            - /url: ""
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
        - status [ref=e43]:
          - heading "Nothing to show" [level=2] [ref=e45]
        - region "Scheduling" [ref=e46]:
          - navigation "Reception sections" [ref=e47]:
            - generic [ref=e48]:
              - generic [aria-hidden] [ref=e49]: A
              - strong [ref=e50]: Aurevia Care
            - list [ref=e51]:
              - listitem [ref=e52]:
                - button "Today" [ref=e53] [cursor=pointer]
              - listitem [ref=e55]:
                - button "Patients" [ref=e56] [cursor=pointer]
              - listitem [ref=e58]:
                - button "Schedule" [ref=e59] [cursor=pointer]
              - listitem [ref=e61]:
                - button "Messages 3 unread" [ref=e62] [cursor=pointer]:
                  - generic [ref=e63]: Messages
                  - generic [ref=e64]: 3 unread
              - listitem [ref=e65]:
                - button "Finance" [ref=e66] [cursor=pointer]
            - generic [ref=e68]:
              - generic [ref=e69]: Reception
              - strong [ref=e70]: Synthetic Receptionist
              - generic [ref=e71]: Session ends in 14 min idle
          - generic [ref=e72]:
            - generic [ref=e73]:
              - generic [ref=e74]:
                - heading "Today" [level=1] [ref=e75]
                - paragraph [ref=e76]: March 9, 2026 · Harbor Family Clinic, Brooklyn site · time zone America/New_York
              - generic [ref=e77]:
                - generic [ref=e78]: Facility
                - combobox "Facility" [ref=e79]:
                  - option "Harbor Family Clinic, Brooklyn site" [selected]
                  - option "Harbor Family Clinic, Lab site"
                - group "Language" [ref=e80]:
                  - button "English" [pressed] [ref=e81] [cursor=pointer]
                  - button "العربية" [ref=e82] [cursor=pointer]
                - button "New booking" [ref=e83] [cursor=pointer]
            - heading "Scheduling" [level=2] [ref=e84]
            - paragraph [ref=e85]: Synthetic data only. Appointments are read from and written to the connected API.
            - status "Scheduling status"
            - region "Today state summary" [ref=e86]:
              - generic [ref=e87]:
                - generic [ref=e88]:
                  - generic [ref=e89]: Booked
                  - strong [ref=e90]: "0"
                  - generic [ref=e91]: 0 need check-in
                - generic [ref=e92]:
                  - generic [ref=e93]: Checked in
                  - strong [ref=e94]: "0"
                  - generic [ref=e95]: Longest wait 0 min
                - generic [ref=e96]:
                  - generic [ref=e97]: In progress
                  - strong [ref=e98]: "0"
                  - generic [ref=e99]: 0 rooms in use
                - generic [ref=e100]:
                  - generic [ref=e101]: Completed
                  - strong [ref=e102]: "0"
                  - generic [ref=e103]: "Notes unsigned: 0"
                - generic [ref=e104]:
                  - generic [ref=e105]: No-show
                  - strong [ref=e106]: "0"
                  - generic [ref=e107]: Reason recorded
            - generic [ref=e108]:
              - generic [ref=e109]:
                - heading "Worklist, ordered by scheduled time" [level=3] [ref=e110]
                - group "Worklist range" [ref=e111]:
                  - button "Day" [pressed] [ref=e112] [cursor=pointer]
                  - button "Week" [ref=e113] [cursor=pointer]
                - group "Worklist filters" [ref=e114]:
                  - button "All" [pressed] [ref=e115] [cursor=pointer]
                  - button "Needs check-in" [ref=e116] [cursor=pointer]
                  - button "Waiting over 15 min" [ref=e117] [cursor=pointer]
                - table "Appointments by scheduled time" [ref=e118]:
                  - caption [ref=e119]: Appointments by scheduled time
                  - rowgroup [ref=e120]:
                    - row [ref=e121]:
                      - columnheader "TIME" [ref=e122]
                      - columnheader "PATIENT" [ref=e123]
                      - columnheader "VISIT" [ref=e124]
                      - columnheader "CLINICIAN AND ROOM" [ref=e125]
                      - columnheader "STATE" [ref=e126]
                      - columnheader "ASSIGNED" [ref=e127]
                      - columnheader "ACTIONS" [ref=e128]
                  - rowgroup [ref=e129]:
                    - row [ref=e130]:
                      - cell "No appointments in this range." [ref=e131]
                - generic [ref=e132]:
                  - generic [ref=e133]: Showing 0 rows
                  - generic [ref=e134]: Updated 12 s ago
              - generic [ref=e135]:
                - generic [ref=e136]:
                  - heading "Check in" [level=3] [ref=e137]
                  - paragraph [ref=e138]: Select a booked row to prepare check-in.
                - region "Booking check" [ref=e139]:
                  - heading "Booking check" [level=3] [ref=e140]
                  - alert [ref=e141]:
                    - strong [ref=e142]: Slot just taken
                    - paragraph [ref=e143]: Room 3 at 10:15 AM · another synthetic user
                  - paragraph [ref=e144]: Nearest free slots
                  - generic [ref=e145]:
                    - button "10:30 AM" [ref=e147] [cursor=pointer]
                    - button "10:45 AM" [ref=e149] [cursor=pointer]
                    - button "11:00 AM" [ref=e151] [cursor=pointer]
                  - paragraph [ref=e152]: Overlap on a protected resource is blocked in one transaction.
                - form "Book an appointment" [ref=e153]:
                  - generic [ref=e155]:
                    - generic [ref=e156]:
                      - generic [ref=e157]: Facility code
                      - textbox "Facility code" [ref=e158]:
                        - /placeholder: MAIN
                    - generic [ref=e159]:
                      - generic [ref=e160]: Patient identifier
                      - textbox "Patient identifier" [ref=e161]:
                        - /placeholder: synthetic-patient-001
                    - generic [ref=e162]:
                      - generic [ref=e163]: Visit type
                      - textbox "Visit type" [ref=e164]:
                        - /placeholder: follow-up
                    - generic [ref=e165]:
                      - generic [ref=e166]: Protected resource
                      - textbox "Protected resource" [ref=e167]:
                        - /placeholder: clinician-7
                    - generic [ref=e168]:
                      - generic [ref=e169]: Start instant (UTC ISO)
                      - textbox "Start instant (UTC ISO)" [ref=e170]:
                        - /placeholder: 2026-03-09T07:00:00Z
                    - generic [ref=e171]:
                      - paragraph [ref=e172]: Enter the clinician resource code. The room is not selected in this screen.
                      - status
                  - button "Book" [ref=e174] [cursor=pointer]
  - contentinfo [ref=e175]: Identity provider placeholder. No credentials are collected here.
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
      |           ^ Error: serious/critical WCAG 2.2 AA violations at route /schedule/book | tablet 768px | en-ltr | project chromium | role reception
  513 |       });
  514 |     }
  515 |   }
  516 | }
  517 | 
```