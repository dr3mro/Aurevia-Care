/**
 * Localized copy for the scheduling administration feature (CLN-01, ADM-01).
 *
 * Keys are parity-checked across English and Arabic so missing translations fail
 * fast in tests. The lookup falls back to the key name only as a defensive
 * developer signal, never as clinical content.
 */
import type { Locale } from '../../i18n/messages';
import { fillMessagePlaceholders } from '../duplicates/messagePlaceholders';
import type { BookingRuleKey, WeekdayKey } from './domain';
import type { SchedulingValidationKey } from './domain';

/** Scheduling-admin label keys, parity-checked across both bundles. */
export const schedulingAdminKeys = [
  'pageTitle',
  'pageIntro',
  'facilityCode',
  'resourceFacilityCode',
  'facilityTimeZone',
  'loadResources',
  'resourcesSection',
  'resourcesIntro',
  'noResources',
  'resourceKind',
  'clinician',
  'room',
  'resourceCode',
  'displayName',
  'createResource',
  'resourceCreated',
  'availabilitySection',
  'availabilityIntro',
  'selectedResource',
  'noResourceSelected',
  'weekday',
  'startLocal',
  'endLocal',
  'addAvailability',
  'availabilityAdded',
  'visitTypesSection',
  'visitTypesIntro',
  'visitTypeCode',
  'durationMinutes',
  'createVisitType',
  'visitTypeCreated',
  'bookingRulesSection',
  'bookingRulesIntro',
  'ruleVisitTypeDuration',
  'ruleWeeklyWindow',
  'ruleWindowOrder',
  'ruleFacilityLocalTime',
  'errorSummary',
  'errorFacilityCode',
  'errorResourceKind',
  'errorResourceCode',
  'errorDisplayName',
  'errorVisitTypeCode',
  'errorDurationMinutes',
  'errorWeekday',
  'errorStartLocal',
  'errorEndLocal',
  'errorWindowOrder',
  'weekdayMonday',
  'weekdayTuesday',
  'weekdayWednesday',
  'weekdayThursday',
  'weekdayFriday',
  'weekdaySaturday',
  'weekdaySunday',
  'localTimeHint',
  'dstNote',
  'createdVisitTypes',
  'noVisitTypesCreated',
  'createdWindows',
  'noWindowsCreated',
  'resource',
  'kind',
  'code',
] as const;

/** A scheduling-admin message key. */
export type SchedulingAdminMessageKey = (typeof schedulingAdminKeys)[number];

/** English bundle for scheduling administration. */
const en: Record<SchedulingAdminMessageKey, string> = {
  pageTitle: 'Scheduling administration',
  pageIntro:
    'Define clinicians and rooms, weekly availability in the facility time zone, visit types, and the booking rules the API supports.',
  facilityCode: 'Facility code',
  resourceFacilityCode: 'Facility code (for resource)',
  facilityTimeZone: 'Facility time zone',
  loadResources: 'Load resources',
  resourcesSection: 'Clinicians and rooms',
  resourcesIntro: 'Create protected clinician or room resources for the selected facility.',
  noResources: 'No resources are defined for this facility.',
  resourceKind: 'Resource kind',
  clinician: 'Clinician',
  room: 'Room',
  resourceCode: 'Resource code',
  displayName: 'Display name',
  createResource: 'Create resource',
  resourceCreated: 'Resource {code} created.',
  availabilitySection: 'Weekly availability',
  availabilityIntro:
    'Add a weekly availability window for the selected resource. Times are local wall-clock times in the facility time zone.',
  selectedResource: 'Selected resource',
  noResourceSelected: 'Load a facility and select a resource to add availability.',
  weekday: 'Weekday',
  startLocal: 'Start (local time)',
  endLocal: 'End (local time)',
  addAvailability: 'Add availability window',
  availabilityAdded: 'Availability window added for {code} ({weekday} {start}-{end}).',
  visitTypesSection: 'Visit types',
  visitTypesIntro: 'Define visit types and their appointment durations.',
  visitTypeCode: 'Visit type code',
  durationMinutes: 'Duration (minutes)',
  createVisitType: 'Create visit type',
  visitTypeCreated: 'Visit type {code} created ({minutes} minutes).',
  bookingRulesSection: 'Booking rules supported by the API',
  bookingRulesIntro:
    'These rules are enforced by the scheduling API. The interface does not invent rules beyond what the API supports.',
  ruleVisitTypeDuration: 'Visit type duration must be a whole number from 5 to 480 minutes.',
  ruleWeeklyWindow: 'Availability is defined as a weekly local window (ISO weekday 1=Monday to 7=Sunday).',
  ruleWindowOrder: 'An availability window end time must be later than its start time.',
  ruleFacilityLocalTime:
    'Availability times are interpreted in the facility local time zone; weekly wall-clock windows stay the same through daylight-saving changes.',
  errorSummary: 'Correct the highlighted fields before continuing.',
  errorFacilityCode: 'Enter a valid facility code (letters, numbers, dot, underscore or hyphen).',
  errorResourceKind: 'Select a resource kind.',
  errorResourceCode: 'Enter a valid resource code (letters, numbers, dot, underscore or hyphen).',
  errorDisplayName: 'Enter a display name (1 to 200 characters).',
  errorVisitTypeCode: 'Enter a valid visit type code (letters, numbers, dot, underscore or hyphen).',
  errorDurationMinutes: 'Enter a duration from 5 to 480 minutes.',
  errorWeekday: 'Select a weekday.',
  errorStartLocal: 'Enter a start time as HH:MM (24-hour).',
  errorEndLocal: 'Enter an end time as HH:MM (24-hour).',
  errorWindowOrder: 'The end time must be later than the start time.',
  weekdayMonday: 'Monday',
  weekdayTuesday: 'Tuesday',
  weekdayWednesday: 'Wednesday',
  weekdayThursday: 'Thursday',
  weekdayFriday: 'Friday',
  weekdaySaturday: 'Saturday',
  weekdaySunday: 'Sunday',
  localTimeHint: 'Local wall-clock time (HH:MM, 24-hour).',
  dstNote: 'Weekly windows use facility local wall-clock time, so the same local time applies across daylight-saving weeks.',
  createdVisitTypes: 'Visit types defined in this session',
  noVisitTypesCreated: 'No visit types defined in this session yet.',
  createdWindows: 'Availability windows added in this session',
  noWindowsCreated: 'No availability windows added in this session yet.',
  resource: 'Resource',
  kind: 'Kind',
  code: 'Code',
};

/** Arabic bundle for scheduling administration. */
const ar: Record<SchedulingAdminMessageKey, string> = {
  pageTitle: 'إدارة الجدولة',
  pageIntro:
    'عرّف الأطباء والغرف، والتوفر الأسبوعي حسب التوقيت المحلي للمرفق، وأنواع الزيارات، وقواعد الحجز التي تدعمها الواجهة البرمجية.',
  facilityCode: 'رمز المرفق',
  resourceFacilityCode: 'رمز المرفق (للمورد)',
  facilityTimeZone: 'المنطقة الزمنية للمرفق',
  loadResources: 'تحميل الموارد',
  resourcesSection: 'الأطباء والغرف',
  resourcesIntro: 'أنشئ موارد محمية للأطباء أو الغرف للمرفق المحدد.',
  noResources: 'لا توجد موارد معرفة لهذا المرفق.',
  resourceKind: 'نوع المورد',
  clinician: 'طبيب',
  room: 'غرفة',
  resourceCode: 'رمز المورد',
  displayName: 'اسم العرض',
  createResource: 'إنشاء مورد',
  resourceCreated: 'تم إنشاء المورد {code}.',
  availabilitySection: 'التوفر الأسبوعي',
  availabilityIntro:
    'أضف نافذة توفر أسبوعية للمورد المحدد. الأوقات هي أوقات محلية حسب المنطقة الزمنية للمرفق.',
  selectedResource: 'المورد المحدد',
  noResourceSelected: 'حمّل مرفقًا واختر موردًا لإضافة التوفر.',
  weekday: 'يوم الأسبوع',
  startLocal: 'البداية (وقت محلي)',
  endLocal: 'النهاية (وقت محلي)',
  addAvailability: 'إضافة نافذة توفر',
  availabilityAdded: 'تمت إضافة نافذة توفر للمورد {code} ({weekday} {start}-{end}).',
  visitTypesSection: 'أنواع الزيارات',
  visitTypesIntro: 'عرّف أنواع الزيارات ومدة الموعد لكل نوع.',
  visitTypeCode: 'رمز نوع الزيارة',
  durationMinutes: 'المدة (بالدقائق)',
  createVisitType: 'إنشاء نوع زيارة',
  visitTypeCreated: 'تم إنشاء نوع الزيارة {code} ({minutes} دقيقة).',
  bookingRulesSection: 'قواعد الحجز التي تدعمها الواجهة البرمجية',
  bookingRulesIntro:
    'تُطبَّق هذه القواعد بواسطة واجهة الجدولة البرمجية. لا تضيف الواجهة قواعد غير مدعومة.',
  ruleVisitTypeDuration: 'يجب أن تكون مدة نوع الزيارة رقمًا صحيحًا من 5 إلى 480 دقيقة.',
  ruleWeeklyWindow: 'يُعرَّف التوفر كنافذة أسبوعية محلية (يوم ISO من 1=الاثنين إلى 7=الأحد).',
  ruleWindowOrder: 'يجب أن يكون وقت نهاية نافذة التوفر بعد وقت بدايتها.',
  ruleFacilityLocalTime:
    'تُفسَّر أوقات التوفر حسب التوقيت المحلي للمرفق؛ وتبقى النوافذ الأسبوعية بنفس التوقيت المحلي أثناء تغييرات التوقيت الصيفي.',
  errorSummary: 'صحّح الحقول المحددة قبل المتابعة.',
  errorFacilityCode: 'أدخل رمز مرفق صالحًا (حروف أو أرقام أو نقطة أو شرطة سفلية أو شرطة).',
  errorResourceKind: 'اختر نوع المورد.',
  errorResourceCode: 'أدخل رمز مورد صالحًا (حروف أو أرقام أو نقطة أو شرطة سفلية أو شرطة).',
  errorDisplayName: 'أدخل اسم عرض (من 1 إلى 200 حرف).',
  errorVisitTypeCode: 'أدخل رمز نوع زيارة صالحًا (حروف أو أرقام أو نقطة أو شرطة سفلية أو شرطة).',
  errorDurationMinutes: 'أدخل مدة من 5 إلى 480 دقيقة.',
  errorWeekday: 'اختر يوم الأسبوع.',
  errorStartLocal: 'أدخل وقت البداية بصيغة HH:MM (24 ساعة).',
  errorEndLocal: 'أدخل وقت النهاية بصيغة HH:MM (24 ساعة).',
  errorWindowOrder: 'يجب أن يكون وقت النهاية بعد وقت البداية.',
  weekdayMonday: 'الاثنين',
  weekdayTuesday: 'الثلاثاء',
  weekdayWednesday: 'الأربعاء',
  weekdayThursday: 'الخميس',
  weekdayFriday: 'الجمعة',
  weekdaySaturday: 'السبت',
  weekdaySunday: 'الأحد',
  localTimeHint: 'وقت محلي بصيغة HH:MM (24 ساعة).',
  dstNote: 'تستخدم النوافذ الأسبوعية التوقيت المحلي للمرفق، لذلك يبقى نفس الوقت المحلي خلال أسابيع التوقيت الصيفي.',
  createdVisitTypes: 'أنواع الزيارات المعرفة في هذه الجلسة',
  noVisitTypesCreated: 'لم يتم تعريف أنواع زيارات في هذه الجلسة بعد.',
  createdWindows: 'نوافذ التوفر المضافة في هذه الجلسة',
  noWindowsCreated: 'لم تتم إضافة نوافذ توفر في هذه الجلسة بعد.',
  resource: 'المورد',
  kind: 'النوع',
  code: 'الرمز',
};

const bundles: Record<Locale, Record<SchedulingAdminMessageKey, string>> = { en, ar };

/**
 * Assert that locale bundles expose the same key set as the canonical list.
 *
 * @param bundlesToCheck locale bundles to compare; defaults to the real bundles
 * @throws when any locale drifts from the canonical key set
 */
export function assertParity(
  bundlesToCheck: Record<Locale, Record<SchedulingAdminMessageKey, string>> = bundles,
): void {
  const canonical = [...schedulingAdminKeys].sort().join('|');
  for (const locale of Object.keys(bundlesToCheck) as Locale[]) {
    const actual = Object.keys(bundlesToCheck[locale]).sort().join('|');
    if (actual !== canonical) {
      throw new Error(`scheduling admin ${locale} bundle drift: ${actual}`);
    }
  }
}

/**
 * Resolve a localized scheduling-admin label.
 *
 * @param locale active locale
 * @param key message key
 * @returns localized message
 */
export function schedulingAdminText(locale: Locale, key: SchedulingAdminMessageKey): string {
  return bundles[locale][key];
}

/**
 * Resolve a localized label and interpolate `{token}` placeholders.
 *
 * @param locale active locale
 * @param key message key
 * @param values placeholder values
 * @returns interpolated message
 */
export function schedulingAdminMessage(
  locale: Locale,
  key: SchedulingAdminMessageKey,
  values: Readonly<Record<string, string | number>>,
): string {
  const stringValues: Record<string, string> = {};
  for (const [name, value] of Object.entries(values)) {
    stringValues[name] = String(value);
  }
  return fillMessagePlaceholders(schedulingAdminText(locale, key), stringValues);
}

/**
 * Resolve a weekday label key to localized text.
 *
 * @param locale active locale
 * @param key weekday key
 * @returns localized weekday name
 */
export function weekdayText(locale: Locale, key: WeekdayKey): string {
  return schedulingAdminText(locale, key);
}

/**
 * Resolve a booking-rule label key to localized text.
 *
 * @param locale active locale
 * @param key booking-rule key
 * @returns localized rule description
 */
export function bookingRuleText(locale: Locale, key: BookingRuleKey): string {
  return schedulingAdminText(locale, key);
}

/**
 * Resolve a validation key to localized text.
 *
 * @param locale active locale
 * @param key validation key
 * @returns localized validation message
 */
export function validationText(locale: Locale, key: SchedulingValidationKey): string {
  return schedulingAdminText(locale, key);
}
