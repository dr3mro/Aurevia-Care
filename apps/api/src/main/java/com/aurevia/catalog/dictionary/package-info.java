/**
 * Versioned clinical dictionaries and diagnosis catalog administration.
 *
 * <p>This package owns dictionary field and diagnosis-code value types, approval and
 * version lifecycle services, localization helpers, persistence ports, and the
 * tenant-scoped HTTP adapter. It must not depend on chart or document persistence,
 * clinical note authoring internals, or external interoperability transport code.</p>
 */
package com.aurevia.catalog.dictionary;
