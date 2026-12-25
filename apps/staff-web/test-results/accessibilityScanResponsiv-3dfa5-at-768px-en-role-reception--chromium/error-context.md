# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: accessibilityScanResponsive.spec.ts >> WCAG 2.2 AA: lab-turnaround-board /lab/turnaround-board at 768px (en) [role reception]
- Location: e2e/accessibilityScanResponsive.spec.ts:453:7

# Error details

```
Error: serious/critical WCAG 2.2 AA violations at route /lab/turnaround-board | tablet 768px | en-ltr | project chromium | role reception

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
          - heading "Laboratory turnaround board" [level=2] [ref=e44]
          - paragraph [ref=e45]: Synthetic data only. No partner is connected; ages and targets are fixtures.
        - alert "Partner interface outage" [ref=e46]:
          - heading "Partner interface down" [level=3] [ref=e47]
          - paragraph [ref=e48]: Electronic transmission to the partner is unavailable. Use the manual route and record verification evidence.
          - link "Open the manual route" [ref=e49] [cursor=pointer]:
            - /url: "#lab-manual-route"
          - generic [ref=e50]:
            - heading "Manual route for laboratory orders" [level=4] [ref=e51]
            - paragraph [ref=e52]: Print the locally approved request form, send it through the approved channel and record delivery and verification evidence.
        - generic [ref=e53]:
          - region "Ordered" [ref=e54]:
            - heading "Ordered 2 orders" [level=3] [ref=e55]
            - list [ref=e56]:
              - listitem [ref=e57]:
                - code [ref=e58]: LB-1042
                - paragraph [ref=e59]: Age 15 min · target 30 min
                - paragraph [ref=e60]: On track
              - listitem [ref=e61]:
                - code [ref=e62]: SYN-LB-1002
                - paragraph [ref=e63]: Age 55 min · target 30 min
                - paragraph [ref=e64]: Overdue by 25 min
          - region "Collected" [ref=e65]:
            - heading "Collected 2 orders" [level=3] [ref=e66]
            - list [ref=e67]:
              - listitem [ref=e68]:
                - code [ref=e69]: LB-1043
                - paragraph [ref=e70]: Age 40 min · target 45 min
                - paragraph [ref=e71]: On track
              - listitem [ref=e72]:
                - code [ref=e73]: LB-1044
                - paragraph [ref=e74]: Age 90 min · target 45 min
                - paragraph [ref=e75]: Overdue by 45 min
          - region "In analysis" [ref=e76]:
            - heading "In analysis 1 orders" [level=3] [ref=e77]
            - list [ref=e78]:
              - listitem [ref=e79]:
                - code [ref=e80]: LB-1045
                - paragraph [ref=e81]: Age 70 min · target 60 min
                - paragraph [ref=e82]: Overdue by 10 min
          - region "Awaiting verification" [ref=e83]:
            - heading "Awaiting verification 1 orders" [level=3] [ref=e84]
            - list [ref=e85]:
              - listitem [ref=e86]:
                - code [ref=e87]: LB-1046
                - paragraph [ref=e88]: Age 50 min · target 90 min
                - paragraph [ref=e89]: On track
          - region "Released" [ref=e90]:
            - heading "Released 1 orders" [level=3] [ref=e91]
            - list [ref=e92]:
              - listitem [ref=e93]:
                - code [ref=e94]: LB-1047
                - paragraph [ref=e95]: Age 120 min · target 120 min
                - paragraph [ref=e96]: On track
  - contentinfo [ref=e97]: Identity provider placeholder. No credentials are collected here.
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
      |           ^ Error: serious/critical WCAG 2.2 AA violations at route /lab/turnaround-board | tablet 768px | en-ltr | project chromium | role reception
  513 |       });
  514 |     }
  515 |   }
  516 | }
  517 | 
```