# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: accessibilityScanResponsive.spec.ts >> WCAG 2.2 AA: critical-results /results/critical at 1280px (en) [role clinician]
- Location: e2e/accessibilityScanResponsive.spec.ts:453:7

# Error details

```
Error: serious/critical WCAG 2.2 AA violations at route /results/critical | desktop 1280px | en-ltr | project chromium | role clinician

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
    - region "Patients" [ref=e28]:
      - heading "Patients" [level=2] [ref=e29]
      - list [ref=e30]:
        - listitem [ref=e31]:
          - link "Patients" [ref=e32] [cursor=pointer]:
            - /url: /patients
        - listitem [ref=e33]:
          - link "Patient overview" [ref=e34] [cursor=pointer]:
            - /url: /patients/:id
        - listitem [ref=e35]:
          - link "Chart" [ref=e36] [cursor=pointer]:
            - /url: /patients/:id/chart
        - listitem [ref=e37]:
          - link "Note editor" [ref=e38] [cursor=pointer]:
            - /url: /patients/:id/notes/:noteId
    - region "Orders" [ref=e39]:
      - heading "Orders" [level=2] [ref=e40]
      - list [ref=e41]:
        - listitem [ref=e42]:
          - link "Orders" [ref=e43] [cursor=pointer]:
            - /url: /orders
        - listitem [ref=e44]:
          - link "Order detail" [ref=e45] [cursor=pointer]:
            - /url: /orders/:id
    - region "Results" [ref=e46]:
      - heading "Results" [level=2] [ref=e47]
      - list [ref=e48]:
        - listitem [ref=e49]:
          - link "Results" [ref=e50] [cursor=pointer]:
            - /url: /results
        - listitem [ref=e51]:
          - link "Critical results" [ref=e52] [cursor=pointer]:
            - /url: ""
    - region "Specialty" [ref=e53]:
      - heading "Specialty" [level=2] [ref=e54]
      - list [ref=e55]:
        - listitem [ref=e56]:
          - link "Pharmacy" [ref=e57] [cursor=pointer]:
            - /url: /pharmacy
    - region "Account" [ref=e58]:
      - heading "Account" [level=2] [ref=e59]
      - list [ref=e60]:
        - listitem [ref=e61]:
          - link "Sessions" [ref=e62] [cursor=pointer]:
            - /url: /account/sessions
  - generic [ref=e63]:
    - status "Notifications"
    - main [active] [ref=e64]:
      - region "Results" [ref=e65]:
        - generic "Results" [ref=e66]:
          - generic [ref=e67]:
            - heading "Results" [level=2] [ref=e68]
            - paragraph [ref=e69]: Every final, corrected and critical result has a named owner and a coverage queue.
            - paragraph [ref=e70]: Synthetic data only. No results service is connected.
            - group "Filter results" [ref=e71]:
              - button "Mine 2" [pressed] [ref=e72] [cursor=pointer]
              - button "My coverage queue 1" [ref=e73] [cursor=pointer]
              - button "Unmatched 1" [ref=e74] [cursor=pointer]
          - region "Critical findings" [ref=e75]:
            - status [ref=e76]: "Critical findings: 2 need action"
            - generic [ref=e77]:
              - heading "Critical findings" [level=3] [ref=e78]:
                - generic [aria-hidden] [ref=e79]: ◆
                - text: Critical findings
              - generic [ref=e80]: 2 need action
              - paragraph [ref=e81]: "Escalation policy: owner, then backup queue, then medical director"
            - list [ref=e82]:
              - listitem [ref=e83]:
                - generic [ref=e84]:
                  - generic [ref=e85]:
                    - generic [aria-hidden] [ref=e86]: ▲
                    - generic [ref=e87]: Critical result
                  - generic [ref=e88]:
                    - generic [ref=e89]: Due
                    - img "Overdue" [ref=e90]: ⚠
                    - time [ref=e91]: 4:35 AM
                    - strong [ref=e92]: Overdue by 15 min
                - paragraph [ref=e93]:
                  - strong [ref=e94]: Serum potassium
                  - text: ": 6.4 mmol/L"
                - paragraph [ref=e95]:
                  - text: Amira Bassam · MRN-SYN-4417 ·
                  - code [ref=e96]: ACC-SYN-90031
                  - text: ·
                  - generic [ref=e97]:
                    - text: Verified by lab, routed to owner and coverage queue
                    - time [ref=e98]: 4:05 AM
                - list [ref=e99]:
                  - listitem [ref=e100]:
                    - text: •
                    - time [ref=e101]:
                      - strong [ref=e102]: 4:05 AM
                    - text: Verified by lab, routed to owner and coverage queue
                  - listitem [ref=e103]:
                    - text: •
                    - time [ref=e104]:
                      - strong [ref=e105]: 4:07 AM
                    - text: Alert sent to the responsible clinician
                  - listitem [ref=e106]:
                    - text: •
                    - time [ref=e107]:
                      - strong [ref=e108]: 4:22 AM
                    - text: "Phone attempt to patient: no answer"
                  - listitem [ref=e109]:
                    - text: •
                    - time [ref=e110]:
                      - strong [ref=e111]: 4:35 AM
                    - text: Deadline passed, escalated to the backup contact
                - paragraph [ref=e112]: "Owner: Dr Synthetic Oryx · Coverage: Results backup queue"
                - generic [ref=e113]:
                  - button "Record contact and read-back" [ref=e114] [cursor=pointer]
                  - button "Acknowledge" [ref=e115] [cursor=pointer]
                  - button "Escalate now" [ref=e116] [cursor=pointer]
              - listitem [ref=e117]:
                - generic [ref=e118]:
                  - generic [ref=e119]:
                    - generic [aria-hidden] [ref=e120]: ▲
                    - generic [ref=e121]: Critical result
                  - generic [ref=e122]:
                    - generic [ref=e123]: Due
                    - time [ref=e124]: 5:10 AM
                    - strong [ref=e125]: On time
                - paragraph [ref=e126]:
                  - strong [ref=e127]: Plasma glucose
                  - text: ": 2.9 mmol/L"
                - paragraph [ref=e128]:
                  - text: Tariq Nasser · MRN-SYN-6620 ·
                  - code [ref=e129]: ACC-SYN-90044
                  - text: ·
                  - generic [ref=e130]:
                    - text: Verified by lab, routed to owner and coverage queue
                    - time [ref=e131]: 4:40 AM
                - list [ref=e132]:
                  - listitem [ref=e133]:
                    - text: •
                    - time [ref=e134]:
                      - strong [ref=e135]: 4:40 AM
                    - text: Verified by lab, routed to owner and coverage queue
                  - listitem [ref=e136]:
                    - text: •
                    - time [ref=e137]:
                      - strong [ref=e138]: 4:43 AM
                    - text: Alert sent to the responsible clinician
                - paragraph [ref=e139]: "Owner: No named owner staffed · Coverage: Escalation queue"
                - generic [ref=e140]:
                  - button "Record contact and read-back" [ref=e141] [cursor=pointer]
                  - button "Acknowledge" [ref=e142] [cursor=pointer]
                  - button "Escalate now" [ref=e143] [cursor=pointer]
          - generic [ref=e144]:
            - region "Inbox" [ref=e145]:
              - heading "Inbox" [level=3] [ref=e146]
              - paragraph [ref=e147]: Clinical review state is separate from delivery state
              - table "Inbox" [ref=e148]:
                - caption [ref=e149]: Inbox
                - rowgroup [ref=e150]:
                  - row [ref=e151]:
                    - columnheader "Patient and MRN" [ref=e152]
                    - columnheader "Report and date" [ref=e153]
                    - columnheader "Source" [ref=e154]
                    - columnheader "Kind" [ref=e155]
                    - columnheader "Review" [ref=e156]
                    - columnheader "Owner" [ref=e157]
                - rowgroup [ref=e158]:
                  - row [ref=e159]:
                    - cell "Nadia Farouk · MRN-SYN-1138" [ref=e160]
                    - cell "HbA1c assay · March 4, 2026" [ref=e161]
                    - cell "Synthetic North Lab" [ref=e162]
                    - cell "● Final" [ref=e163]
                    - cell "Unreviewed" [ref=e164]
                    - cell "staff-synthetic-results-owner" [ref=e165]
                  - row [ref=e166]:
                    - cell "Amira Bassam · MRN-SYN-4417" [ref=e167]
                    - cell "Serum potassium · March 9, 2026" [ref=e168]
                    - cell "Synthetic Harbor Lab" [ref=e169]
                    - cell "▲ Critical" [ref=e170]
                    - cell "Action pending" [ref=e171]
                    - cell "staff-synthetic-results-owner" [ref=e172]
            - 'region "Reconciliation: unmatched report" [ref=e173]':
              - 'heading "Reconciliation: unmatched report" [level=3] [ref=e174]'
              - paragraph [ref=e175]: A report waits here until patient, source, accession, destination and order identifiers match.
              - generic [ref=e176]:
                - paragraph [ref=e177]:
                  - text: Report says Lina Farouk DOB April 12, 1991
                  - code [ref=e178]: ACC-SYN-90071
                - paragraph [ref=e179]:
                  - text: Closest order Lina Farouq DOB April 12, 1991
                  - code [ref=e180]: ACC-SYN-90071
                - paragraph [ref=e181]:
                  - strong [ref=e182]: Name differs. Do not link until the lab confirms.
              - generic [ref=e183]:
                - button "Ask the lab" [ref=e184] [cursor=pointer]
                - button "Assign owner" [ref=e185] [cursor=pointer]
  - contentinfo [ref=e186]: Identity provider placeholder. No credentials are collected here.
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
      |           ^ Error: serious/critical WCAG 2.2 AA violations at route /results/critical | desktop 1280px | en-ltr | project chromium | role clinician
  513 |       });
  514 |     }
  515 |   }
  516 | }
  517 | 
```