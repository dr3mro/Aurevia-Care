# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: accessibilityScanResponsive.spec.ts >> WCAG 2.2 AA: patient-note /patients/patient-00000000-0000-0000-0000-000000000001/notes/note-00000000-0000-0000-0000-000000000001 at 1280px (en) [role clinician]
- Location: e2e/accessibilityScanResponsive.spec.ts:453:7

# Error details

```
Error: route /patients/patient-00000000-0000-0000-0000-000000000001/notes/note-00000000-0000-0000-0000-000000000001 | desktop 1280px | en-ltr | project phone-portrait-390x844 | role clinician

expect(locator).toBeVisible() failed

Locator: locator('main#main')
Expected: visible
Timeout: 5000ms
Error: element(s) not found

Call log:
  - route /patients/patient-00000000-0000-0000-0000-000000000001/notes/note-00000000-0000-0000-0000-000000000001 | desktop 1280px | en-ltr | project phone-portrait-390x844 | role clinician locator('main#main') with timeout 5000ms
  - waiting for locator('main#main')

```

```yaml
- region "Unsupported browser or screen size":
  - heading "Unsupported browser or screen size" [level=1]
  - paragraph: This portal needs a supported desktop browser at least 768 pixels wide. No patient information is shown here.
  - button "Go home"
```

# Test source

```ts
  380 |   if (pathname.includes('/api/v1/lab/accessions')) {
  381 |     return EMPTY_PAGE;
  382 |   }
  383 |   if (pathname.endsWith('/api/v1/operations/queues')) {
  384 |     return SYNTHETIC_QUEUES_VIEW;
  385 |   }
  386 |   if (pathname.includes('/api/v1/radiology/worklist')) {
  387 |     return [];
  388 |   }
  389 |   return undefined;
  390 | }
  391 | 
  392 | /**
  393 |  * Build the synthetic payload for one versioned API request. Shapes match the
  394 |  * real wire contracts of reachable API-backed screens so pages reach a settled
  395 |  * screen without a backend. Every payload is deterministic and contains no real
  396 |  * patient record, credential or identifier (WEB-10).
  397 |  *
  398 |  * @param url requested API URL
  399 |  * @returns a deterministic, empty JSON-serialisable body
  400 |  */
  401 | function syntheticBody(url: URL): unknown {
  402 |   const { pathname } = url;
  403 |   if (pathname.endsWith('/api/v1/appointments')) {
  404 |     return url.searchParams.has('site') ? [] : EMPTY_PAGE;
  405 |   }
  406 |   return (
  407 |     syntheticPatientBody(pathname) ??
  408 |     syntheticPharmacyBody(pathname) ??
  409 |     syntheticAdminBody(pathname) ??
  410 |     syntheticClinicalBody(pathname) ??
  411 |     {}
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
> 480 |         await expect(page.locator('main#main'), context).toBeVisible();
      |                                                          ^ Error: route /patients/patient-00000000-0000-0000-0000-000000000001/notes/note-00000000-0000-0000-0000-000000000001 | desktop 1280px | en-ltr | project phone-portrait-390x844 | role clinician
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
  512 |         ).toEqual([]);
  513 |       });
  514 |     }
  515 |   }
  516 | }
  517 | 
```