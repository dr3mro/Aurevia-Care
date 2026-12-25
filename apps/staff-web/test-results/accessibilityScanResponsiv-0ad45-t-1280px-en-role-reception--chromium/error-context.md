# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: accessibilityScanResponsive.spec.ts >> WCAG 2.2 AA: lab-results-entry /lab/results/entry at 1280px (en) [role reception]
- Location: e2e/accessibilityScanResponsive.spec.ts:453:7

# Error details

```
Error: serious/critical WCAG 2.2 AA violations at route /lab/results/entry | desktop 1280px | en-ltr | project chromium | role reception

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
          - heading "Laboratory result entry and verification" [level=2] [ref=e49]
          - paragraph [ref=e50]: Synthetic data only. No patient record or analyser is connected.
          - paragraph [ref=e51]: Observations with units, reference ranges and abnormal flags
        - table "Observations with units, reference ranges and abnormal flags LAB-1042" [ref=e52]:
          - caption [ref=e53]:
            - text: Observations with units, reference ranges and abnormal flags
            - code [ref=e54]: LAB-1042
          - rowgroup [ref=e55]:
            - row [ref=e56]:
              - columnheader "Test" [ref=e57]
              - columnheader "Value" [ref=e58]
              - columnheader "Unit" [ref=e59]
              - columnheader "Reference range" [ref=e60]
              - columnheader "Flag" [ref=e61]
              - columnheader "Previous result" [ref=e62]
              - columnheader "Change check" [ref=e63]
          - rowgroup [ref=e64]:
            - row [ref=e65]:
              - rowheader "Hemoglobin" [ref=e66]
              - cell [ref=e67]:
                - textbox "Result value for Hemoglobin" [ref=e68]: "7.4"
              - cell [ref=e69]:
                - code [ref=e70]: g/dL
              - cell [ref=e71]:
                - code [ref=e72]: 12.0–16.0
              - cell "Low" [ref=e73]:
                - generic [ref=e74]:
                  - generic [aria-hidden] [ref=e75]: ▼
                  - generic [ref=e76]: Low
              - cell "13.2 g/dL September 14, 2026" [ref=e77]:
                - code [ref=e79]: 13.2 g/dL
                - generic [ref=e80]: September 14, 2026
              - 'cell "Large change from previous: 43.9%" [ref=e81]':
                - generic [ref=e82]: "⚠ Large change from previous: 43.9%"
            - row [ref=e83]:
              - rowheader "Potassium" [ref=e84]
              - cell [ref=e85]:
                - textbox "Result value for Potassium" [ref=e86]: "6.8"
              - cell [ref=e87]:
                - code [ref=e88]: mmol/L
              - cell [ref=e89]:
                - code [ref=e90]: 3.5–5.1
              - cell "Critical" [ref=e91]:
                - generic [ref=e92]:
                  - generic [aria-hidden] [ref=e93]: ‼
                  - generic [ref=e94]: Critical
              - cell "4.2 mmol/L September 14, 2026" [ref=e95]:
                - code [ref=e97]: 4.2 mmol/L
                - generic [ref=e98]: September 14, 2026
              - 'cell "Large change from previous: 61.9%" [ref=e99]':
                - generic [ref=e100]: "⚠ Large change from previous: 61.9%"
            - row [ref=e101]:
              - rowheader "Sodium" [ref=e102]
              - cell [ref=e103]:
                - textbox "Result value for Sodium" [ref=e104]: "139"
              - cell [ref=e105]:
                - code [ref=e106]: mmol/L
              - cell [ref=e107]:
                - code [ref=e108]: 135–145
              - cell "Normal" [ref=e109]:
                - generic [ref=e110]:
                  - generic [aria-hidden] [ref=e111]: ✓
                  - generic [ref=e112]: Normal
              - cell "138 mmol/L September 14, 2026" [ref=e113]:
                - code [ref=e115]: 138 mmol/L
                - generic [ref=e116]: September 14, 2026
              - cell "Within change limit" [ref=e117]
            - row [ref=e118]:
              - rowheader "Blasts" [ref=e119]
              - cell [ref=e120]:
                - textbox "Result value for Blasts" [ref=e121]: "0.2"
              - cell [ref=e122]:
                - code [ref=e123]: ×10⁹/L
              - cell [ref=e124]:
                - code [ref=e125]: 0.0–0.1
              - cell "High" [ref=e126]:
                - generic [ref=e127]:
                  - generic [aria-hidden] [ref=e128]: ▲
                  - generic [ref=e129]: High
              - cell "0 ×10⁹/L September 14, 2026" [ref=e130]:
                - code [ref=e132]: 0 ×10⁹/L
                - generic [ref=e133]: September 14, 2026
              - cell "Within change limit" [ref=e134]
            - row [ref=e135]:
              - rowheader "Vitamin D" [ref=e136]
              - cell [ref=e137]:
                - textbox "Result value for Vitamin D" [ref=e138]: "22"
              - cell [ref=e139]:
                - code [ref=e140]: ng/mL
              - cell [ref=e141]:
                - code [ref=e142]: 20–50
              - cell "Normal" [ref=e143]:
                - generic [ref=e144]:
                  - generic [aria-hidden] [ref=e145]: ✓
                  - generic [ref=e146]: Normal
              - cell "No previous result" [ref=e147]
              - cell "No previous value" [ref=e148]
        - region "Verification and release summary" [ref=e149]:
          - heading "Verification and release summary" [level=3] [ref=e150]
          - paragraph [ref=e151]: Preliminary report
          - paragraph [ref=e152]: Entered by synthetic.lab.technician
          - paragraph [ref=e153]: Verifying as synthetic.lab.verifier
          - heading "What will be released" [level=4] [ref=e154]
          - paragraph [ref=e155]: 5 observations will be released
          - list [ref=e156]:
            - listitem [ref=e157]:
              - text: "Hemoglobin: 7.4 g/dL"
              - generic [ref=e158]:
                - generic [aria-hidden] [ref=e159]: ▼
                - generic [ref=e160]: Low
            - listitem [ref=e161]:
              - text: "Potassium: 6.8 mmol/L"
              - generic [ref=e162]:
                - generic [aria-hidden] [ref=e163]: ‼
                - generic [ref=e164]: Critical
            - listitem [ref=e165]:
              - text: "Sodium: 139 mmol/L"
              - generic [ref=e166]:
                - generic [aria-hidden] [ref=e167]: ✓
                - generic [ref=e168]: Normal
            - listitem [ref=e169]:
              - text: "Blasts: 0.2 ×10⁹/L"
              - generic [ref=e170]:
                - generic [aria-hidden] [ref=e171]: ▲
                - generic [ref=e172]: High
            - listitem [ref=e173]:
              - text: "Vitamin D: 22 ng/mL"
              - generic [ref=e174]:
                - generic [aria-hidden] [ref=e175]: ✓
                - generic [ref=e176]: Normal
          - note [ref=e177]:
            - heading "Critical result notification step" [level=4] [ref=e178]
            - paragraph [ref=e179]: Notify the responsible clinician and record read-back before release.
          - button "Verify and prepare release" [ref=e180]
  - contentinfo [ref=e181]: Identity provider placeholder. No credentials are collected here.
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
      |           ^ Error: serious/critical WCAG 2.2 AA violations at route /lab/results/entry | desktop 1280px | en-ltr | project chromium | role reception
  513 |       });
  514 |     }
  515 |   }
  516 | }
  517 | 
```