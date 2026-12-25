# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: accessibilityScanResponsive.spec.ts >> WCAG 2.2 AA: partner-board /operations/partner-board at 1280px (en) [role reception]
- Location: e2e/accessibilityScanResponsive.spec.ts:453:7

# Error details

```
Error: serious/critical WCAG 2.2 AA violations at route /operations/partner-board | desktop 1280px | en-ltr | project chromium | role reception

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
          - heading "Partner interface and outage board" [level=2] [ref=e49]
          - paragraph [ref=e50]: Synthetic data only. No partner is connected; health and backlog are fixtures.
        - 'region "Partner board: مختبر النور" [ref=e51]':
          - generic [ref=e52]:
            - heading "مختبر النور" [level=3] [ref=e53]
            - paragraph [ref=e54]: "Interface health: Degraded"
            - paragraph [ref=e55]: "Last checked: Nov 21, 2026, 10:15 AM"
            - paragraph [ref=e56]: "Waiting: 3"
            - paragraph [ref=e57]: "Stuck: 2"
          - table "Waiting orders and prescriptions" [ref=e58]:
            - caption [ref=e59]: Waiting orders and prescriptions
            - rowgroup [ref=e60]:
              - row [ref=e61]:
                - columnheader "Reference" [ref=e62]
                - columnheader "Type" [ref=e63]
                - columnheader "How long" [ref=e64]
                - columnheader "Workflow" [ref=e65]
                - columnheader "Transmission" [ref=e66]
                - columnheader "Clinical review" [ref=e67]
                - columnheader "Recipient" [ref=e68]
                - columnheader "Status" [ref=e69]
            - rowgroup [ref=e70]:
              - row [ref=e71]:
                - cell [ref=e72]:
                  - code [ref=e73]: LAB-1042
                - cell "Order" [ref=e74]
                - cell "Waiting 47 min" [ref=e75]
                - cell "Accepted" [ref=e76]
                - cell "Failed" [ref=e77]
                - cell "Unreviewed" [ref=e78]
                - cell "No response yet" [ref=e79]
                - cell "Stuck" [ref=e80]
              - row [ref=e81]:
                - cell [ref=e82]:
                  - code [ref=e83]: LAB-1043
                - cell "Order" [ref=e84]
                - cell "Waiting 12 min" [ref=e85]
                - cell "Requested" [ref=e86]
                - cell "Sent" [ref=e87]
                - cell "Unreviewed" [ref=e88]
                - cell "No response yet" [ref=e89]
                - cell "Stuck" [ref=e90]
              - row [ref=e91]:
                - cell [ref=e92]:
                  - code [ref=e93]: LAB-1044
                - cell "Order" [ref=e94]
                - cell "Waiting 6 min" [ref=e95]
                - cell "Completed" [ref=e96]
                - cell "Delivered" [ref=e97]
                - cell "Resolved" [ref=e98]
                - cell "Accepted" [ref=e99]
                - cell "On track" [ref=e100]
          - region "Fallback procedure for مختبر النور" [ref=e101]:
            - heading "Manual fallback procedure" [level=4] [ref=e102]
            - 'link "Manual fallback: Manual upload" [ref=e103] [cursor=pointer]':
              - /url: "#fallback-lab"
            - generic [ref=e104]:
              - paragraph [ref=e105]: Upload the partner file through the approved channel and record verification evidence before use.
              - paragraph [ref=e106]: Manual workflows must record delivery and verification evidence.
        - 'region "Partner board: Synthetic Imaging Partner" [ref=e107]':
          - generic [ref=e108]:
            - heading "Synthetic Imaging Partner" [level=3] [ref=e109]
            - paragraph [ref=e110]: "Interface health: Down"
            - paragraph [ref=e111]: "Last checked: Nov 21, 2026, 10:15 AM"
            - paragraph [ref=e112]: "Waiting: 2"
            - paragraph [ref=e113]: "Stuck: 1"
          - table "Waiting orders and prescriptions" [ref=e114]:
            - caption [ref=e115]: Waiting orders and prescriptions
            - rowgroup [ref=e116]:
              - row [ref=e117]:
                - columnheader "Reference" [ref=e118]
                - columnheader "Type" [ref=e119]
                - columnheader "How long" [ref=e120]
                - columnheader "Workflow" [ref=e121]
                - columnheader "Transmission" [ref=e122]
                - columnheader "Clinical review" [ref=e123]
                - columnheader "Recipient" [ref=e124]
                - columnheader "Status" [ref=e125]
            - rowgroup [ref=e126]:
              - row [ref=e127]:
                - cell [ref=e128]:
                  - code [ref=e129]: RAD-2201
                - cell "Order" [ref=e130]
                - cell "Waiting 95 min" [ref=e131]
                - cell "Processing" [ref=e132]
                - cell "Pending" [ref=e133]
                - cell "Action pending" [ref=e134]
                - cell "Clarification requested" [ref=e135]
                - cell "Stuck" [ref=e136]
              - row [ref=e137]:
                - cell [ref=e138]:
                  - code [ref=e139]: RAD-2202
                - cell "Order" [ref=e140]
                - cell "Waiting 8 min" [ref=e141]
                - cell "Accepted" [ref=e142]
                - cell "Delivered" [ref=e143]
                - cell "Acknowledged" [ref=e144]
                - cell "Accepted" [ref=e145]
                - cell "On track" [ref=e146]
          - region "Fallback procedure for Synthetic Imaging Partner" [ref=e147]:
            - heading "Manual fallback procedure" [level=4] [ref=e148]
            - 'link "Manual fallback: Call" [ref=e149] [cursor=pointer]':
              - /url: "#fallback-imaging"
            - generic [ref=e150]:
              - paragraph [ref=e151]: Call the approved partner contact, record read-back and verification evidence.
              - paragraph [ref=e152]: Manual workflows must record delivery and verification evidence.
        - 'region "Partner board: Synthetic Pharmacy Partner" [ref=e153]':
          - generic [ref=e154]:
            - heading "Synthetic Pharmacy Partner" [level=3] [ref=e155]
            - paragraph [ref=e156]: "Interface health: Healthy"
            - paragraph [ref=e157]: "Last checked: Nov 21, 2026, 10:15 AM"
            - paragraph [ref=e158]: "Waiting: 2"
            - paragraph [ref=e159]: "Stuck: 1"
          - table "Waiting orders and prescriptions" [ref=e160]:
            - caption [ref=e161]: Waiting orders and prescriptions
            - rowgroup [ref=e162]:
              - row [ref=e163]:
                - columnheader "Reference" [ref=e164]
                - columnheader "Type" [ref=e165]
                - columnheader "How long" [ref=e166]
                - columnheader "Workflow" [ref=e167]
                - columnheader "Transmission" [ref=e168]
                - columnheader "Clinical review" [ref=e169]
                - columnheader "Recipient" [ref=e170]
                - columnheader "Status" [ref=e171]
            - rowgroup [ref=e172]:
              - row [ref=e173]:
                - cell [ref=e174]:
                  - code [ref=e175]: RX-3301
                - cell "Prescription" [ref=e176]
                - cell "Waiting 33 min" [ref=e177]
                - cell "Accepted" [ref=e178]
                - cell "Delivered" [ref=e179]
                - cell "Unreviewed" [ref=e180]
                - cell "Accepted" [ref=e181]
                - cell "Stuck" [ref=e182]
              - row [ref=e183]:
                - cell [ref=e184]:
                  - code [ref=e185]: RX-3302
                - cell "Prescription" [ref=e186]
                - cell "Waiting 4 min" [ref=e187]
                - cell "Processing" [ref=e188]
                - cell "Delivered" [ref=e189]
                - cell "Acknowledged" [ref=e190]
                - cell "Accepted" [ref=e191]
                - cell "On track" [ref=e192]
          - region "Fallback procedure for Synthetic Pharmacy Partner" [ref=e193]:
            - heading "Manual fallback procedure" [level=4] [ref=e194]
            - 'link "Manual fallback: Print" [ref=e195] [cursor=pointer]':
              - /url: "#fallback-pharmacy"
            - generic [ref=e196]:
              - paragraph [ref=e197]: Print the locally approved form and record delivery and verification evidence.
              - paragraph [ref=e198]: Manual workflows must record delivery and verification evidence.
  - contentinfo [ref=e199]: Identity provider placeholder. No credentials are collected here.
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
      |           ^ Error: serious/critical WCAG 2.2 AA violations at route /operations/partner-board | desktop 1280px | en-ltr | project chromium | role reception
  513 |       });
  514 |     }
  515 |   }
  516 | }
  517 | 
```