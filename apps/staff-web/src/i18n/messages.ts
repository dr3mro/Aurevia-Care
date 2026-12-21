/**
 * Static UI message catalog for the staff web. English and Arabic bundles share
 * the same key set so missing translations can be detected and safely fall back.
 */
/** Locales supported by the V1 staff web. */
export type Locale = 'en' | 'ar';

/** Every UI string key; both bundles must provide all of them. */
export const messageKeys = [
  'appTitle',
  'skipToMain',
  'signIn',
  'signInNote',
  'organization',
  'switchOrganization',
  'language',
  'theme',
  'light',
  'dark',
  'facilities',
  'facilityDetails',
  'showDetails',
  'closeDialog',
  'shiftNote',
  'noteForm',
  'saveNote',
  'echo',
  'mixedScriptNote',
  'protectedArea',
  'protectedNote',
  'code',
  'name',
] as const;

/** A translated string key. */
export type MessageKey = (typeof messageKeys)[number];

/** English and Arabic resource bundles with identical key sets. */
export const messages: Record<Locale, Record<MessageKey, string>> = {
  en: {
    appTitle: 'Staff Portal',
    skipToMain: 'Skip to main content',
    signIn: 'Sign in',
    signInNote: 'Identity provider placeholder. No credentials are collected here.',
    organization: 'Organization',
    switchOrganization: 'Switch active organization',
    language: 'Language',
    theme: 'Theme',
    light: 'Light',
    dark: 'Dark',
    facilities: 'Facilities',
    facilityDetails: 'Facility details',
    showDetails: 'Show details',
    closeDialog: 'Close dialog',
    shiftNote: 'Shift note',
    noteForm: 'Shift note form',
    saveNote: 'Save note',
    echo: 'Echo',
    mixedScriptNote: 'Clinical label: ليلى Haddad · MAIN',
    protectedArea: 'Protected area',
    protectedNote: 'Restricted until an authorized session is present.',
    code: 'Code',
    name: 'Name',
  },
  ar: {
    appTitle: 'بوابة الموظفين',
    skipToMain: 'تخطَّ إلى المحتوى الرئيسي',
    signIn: 'تسجيل الدخول',
    signInNote: 'نموذج تسجيل الدخول عبر Identity provider؛ لا يتم جمع بيانات الدخول هنا.',
    organization: 'المؤسسة',
    switchOrganization: 'تبديل المؤسسة النشطة',
    language: 'اللغة',
    theme: 'المظهر',
    light: 'فاتح',
    dark: 'داكن',
    facilities: 'المرافق',
    facilityDetails: 'تفاصيل المرفق',
    showDetails: 'عرض التفاصيل',
    closeDialog: 'إغلاق النافذة',
    shiftNote: 'ملاحظة الوردية',
    noteForm: 'نموذج ملاحظة الوردية',
    saveNote: 'حفظ الملاحظة',
    echo: 'صدى',
    mixedScriptNote: 'تسمية سريرية: ليلى Haddad · MAIN',
    protectedArea: 'منطقة محمية',
    protectedNote: 'مقيد حتى توفر جلسة مصرح بها.',
    code: 'الرمز',
    name: 'الاسم',
  },
};
