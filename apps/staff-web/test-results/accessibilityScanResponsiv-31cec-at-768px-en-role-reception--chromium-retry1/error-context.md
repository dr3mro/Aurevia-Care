# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: accessibilityScanResponsive.spec.ts >> WCAG 2.2 AA: partner-board /operations/partner-board at 768px (en) [role reception]
- Location: e2e/accessibilityScanResponsive.spec.ts:453:7

# Error details

```
Error: serious/critical WCAG 2.2 AA violations at route /operations/partner-board | tablet 768px | en-ltr | project chromium | role reception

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
          - heading "Partner interface and outage board" [level=2] [ref=e44]
          - paragraph [ref=e45]: Synthetic data only. No partner is connected; health and backlog are fixtures.
        - 'region "Partner board: مختبر النور" [ref=e46]':
          - generic [ref=e47]:
            - heading "مختبر النور" [level=3] [ref=e48]
            - paragraph [ref=e49]: "Interface health: Degraded"
            - paragraph [ref=e50]: "Last checked: Nov 21, 2026, 10:15 AM"
            - paragraph [ref=e51]: "Waiting: 3"
            - paragraph [ref=e52]: "Stuck: 2"
          - table "Waiting orders and prescriptions" [ref=e53]:
            - caption [ref=e54]: Waiting orders and prescriptions
            - rowgroup [ref=e55]:
              - row [ref=e56]:
                - columnheader "Reference" [ref=e57]
                - columnheader "Type" [ref=e58]
                - columnheader "How long" [ref=e59]
                - columnheader "Workflow" [ref=e60]
                - columnheader "Transmission" [ref=e61]
                - columnheader "Clinical review" [ref=e62]
                - columnheader "Recipient" [ref=e63]
                - columnheader "Status" [ref=e64]
            - rowgroup [ref=e65]:
              - row [ref=e66]:
                - cell [ref=e67]:
                  - code [ref=e68]: LAB-1042
                - cell "Order" [ref=e69]
                - cell "Waiting 47 min" [ref=e70]
                - cell "Accepted" [ref=e71]
                - cell "Failed" [ref=e72]
                - cell "Unreviewed" [ref=e73]
                - cell "No response yet" [ref=e74]
                - cell "Stuck" [ref=e75]
              - row [ref=e76]:
                - cell [ref=e77]:
                  - code [ref=e78]: LAB-1043
                - cell "Order" [ref=e79]
                - cell "Waiting 12 min" [ref=e80]
                - cell "Requested" [ref=e81]
                - cell "Sent" [ref=e82]
                - cell "Unreviewed" [ref=e83]
                - cell "No response yet" [ref=e84]
                - cell "Stuck" [ref=e85]
              - row [ref=e86]:
                - cell [ref=e87]:
                  - code [ref=e88]: LAB-1044
                - cell "Order" [ref=e89]
                - cell "Waiting 6 min" [ref=e90]
                - cell "Completed" [ref=e91]
                - cell "Delivered" [ref=e92]
                - cell "Resolved" [ref=e93]
                - cell "Accepted" [ref=e94]
                - cell "On track" [ref=e95]
          - region "Fallback procedure for مختبر النور" [ref=e96]:
            - heading "Manual fallback procedure" [level=4] [ref=e97]
            - 'link "Manual fallback: Manual upload" [ref=e98] [cursor=pointer]':
              - /url: "#fallback-lab"
            - generic [ref=e99]:
              - paragraph [ref=e100]: Upload the partner file through the approved channel and record verification evidence before use.
              - paragraph [ref=e101]: Manual workflows must record delivery and verification evidence.
        - 'region "Partner board: Synthetic Imaging Partner" [ref=e102]':
          - generic [ref=e103]:
            - heading "Synthetic Imaging Partner" [level=3] [ref=e104]
            - paragraph [ref=e105]: "Interface health: Down"
            - paragraph [ref=e106]: "Last checked: Nov 21, 2026, 10:15 AM"
            - paragraph [ref=e107]: "Waiting: 2"
            - paragraph [ref=e108]: "Stuck: 1"
          - table "Waiting orders and prescriptions" [ref=e109]:
            - caption [ref=e110]: Waiting orders and prescriptions
            - rowgroup [ref=e111]:
              - row [ref=e112]:
                - columnheader "Reference" [ref=e113]
                - columnheader "Type" [ref=e114]
                - columnheader "How long" [ref=e115]
                - columnheader "Workflow" [ref=e116]
                - columnheader "Transmission" [ref=e117]
                - columnheader "Clinical review" [ref=e118]
                - columnheader "Recipient" [ref=e119]
                - columnheader "Status" [ref=e120]
            - rowgroup [ref=e121]:
              - row [ref=e122]:
                - cell [ref=e123]:
                  - code [ref=e124]: RAD-2201
                - cell "Order" [ref=e125]
                - cell "Waiting 95 min" [ref=e126]
                - cell "Processing" [ref=e127]
                - cell "Pending" [ref=e128]
                - cell "Action pending" [ref=e129]
                - cell "Clarification requested" [ref=e130]
                - cell "Stuck" [ref=e131]
              - row [ref=e132]:
                - cell [ref=e133]:
                  - code [ref=e134]: RAD-2202
                - cell "Order" [ref=e135]
                - cell "Waiting 8 min" [ref=e136]
                - cell "Accepted" [ref=e137]
                - cell "Delivered" [ref=e138]
                - cell "Acknowledged" [ref=e139]
                - cell "Accepted" [ref=e140]
                - cell "On track" [ref=e141]
          - region "Fallback procedure for Synthetic Imaging Partner" [ref=e142]:
            - heading "Manual fallback procedure" [level=4] [ref=e143]
            - 'link "Manual fallback: Call" [ref=e144] [cursor=pointer]':
              - /url: "#fallback-imaging"
            - generic [ref=e145]:
              - paragraph [ref=e146]: Call the approved partner contact, record read-back and verification evidence.
              - paragraph [ref=e147]: Manual workflows must record delivery and verification evidence.
        - 'region "Partner board: Synthetic Pharmacy Partner" [ref=e148]':
          - generic [ref=e149]:
            - heading "Synthetic Pharmacy Partner" [level=3] [ref=e150]
            - paragraph [ref=e151]: "Interface health: Healthy"
            - paragraph [ref=e152]: "Last checked: Nov 21, 2026, 10:15 AM"
            - paragraph [ref=e153]: "Waiting: 2"
            - paragraph [ref=e154]: "Stuck: 1"
          - table "Waiting orders and prescriptions" [ref=e155]:
            - caption [ref=e156]: Waiting orders and prescriptions
            - rowgroup [ref=e157]:
              - row [ref=e158]:
                - columnheader "Reference" [ref=e159]
                - columnheader "Type" [ref=e160]
                - columnheader "How long" [ref=e161]
                - columnheader "Workflow" [ref=e162]
                - columnheader "Transmission" [ref=e163]
                - columnheader "Clinical review" [ref=e164]
                - columnheader "Recipient" [ref=e165]
                - columnheader "Status" [ref=e166]
            - rowgroup [ref=e167]:
              - row [ref=e168]:
                - cell [ref=e169]:
                  - code [ref=e170]: RX-3301
                - cell "Prescription" [ref=e171]
                - cell "Waiting 33 min" [ref=e172]
                - cell "Accepted" [ref=e173]
                - cell "Delivered" [ref=e174]
                - cell "Unreviewed" [ref=e175]
                - cell "Accepted" [ref=e176]
                - cell "Stuck" [ref=e177]
              - row [ref=e178]:
                - cell [ref=e179]:
                  - code [ref=e180]: RX-3302
                - cell "Prescription" [ref=e181]
                - cell "Waiting 4 min" [ref=e182]
                - cell "Processing" [ref=e183]
                - cell "Delivered" [ref=e184]
                - cell "Acknowledged" [ref=e185]
                - cell "Accepted" [ref=e186]
                - cell "On track" [ref=e187]
          - region "Fallback procedure for Synthetic Pharmacy Partner" [ref=e188]:
            - heading "Manual fallback procedure" [level=4] [ref=e189]
            - 'link "Manual fallback: Print" [ref=e190] [cursor=pointer]':
              - /url: "#fallback-pharmacy"
            - generic [ref=e191]:
              - paragraph [ref=e192]: Print the locally approved form and record delivery and verification evidence.
              - paragraph [ref=e193]: Manual workflows must record delivery and verification evidence.
  - contentinfo [ref=e194]: Identity provider placeholder. No credentials are collected here.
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
      |           ^ Error: serious/critical WCAG 2.2 AA violations at route /operations/partner-board | tablet 768px | en-ltr | project chromium | role reception
  513 |       });
  514 |     }
  515 |   }
  516 | }
  517 | 
```