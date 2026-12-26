/**
 * Synthetic laboratory fixtures for result entry and verification screens.
 *
 * No patient, accession, analyser or clinician is real; identifiers and subjects
 * are opaque deterministic values for tests and local rendering.
 */
import type { ResultReport, ResultRow } from './domain';

/** Subject of the synthetic user who entered the report. */
export const entererSubject = 'synthetic.lab.technician';

/** Subject of the independent synthetic user who may verify it. */
export const verifierSubject = 'synthetic.lab.verifier';

/** A low haemoglobin result. */
export const hemoglobin: ResultRow = {
  id: 'hemoglobin',
  testName: 'Hemoglobin',
  kind: 'numeric',
  presence: 'present',
  value: '7.4',
  qualifier: null,
  unit: 'g/dL',
  textValue: null,
  codedValue: null,
  flag: 'low',
  referenceRange: '12.0–16.0',
  previous: null,
  method: null,
  instrument: null,
};

/** A critical potassium. */
export const potassium: ResultRow = {
  id: 'potassium',
  testName: 'Potassium',
  kind: 'numeric',
  presence: 'present',
  value: '6.8',
  qualifier: null,
  unit: 'mmol/L',
  textValue: null,
  codedValue: null,
  flag: 'critical',
  referenceRange: '3.5–5.1',
  previous: null,
  method: null,
  instrument: null,
};

/** A normal sodium. */
export const sodium: ResultRow = {
  id: 'sodium',
  testName: 'Sodium',
  kind: 'numeric',
  presence: 'present',
  value: '139',
  qualifier: null,
  unit: 'mmol/L',
  textValue: null,
  codedValue: null,
  flag: 'normal',
  referenceRange: '135–145',
  previous: null,
  method: null,
  instrument: null,
};

/** A high blasts count. */
export const blasts: ResultRow = {
  id: 'blasts',
  testName: 'Blasts',
  kind: 'numeric',
  presence: 'present',
  value: '0.2',
  qualifier: null,
  unit: '×10⁹/L',
  textValue: null,
  codedValue: null,
  flag: 'high',
  referenceRange: '0.0–0.1',
  previous: null,
  method: null,
  instrument: null,
};

/** A first-time result. */
export const vitaminD: ResultRow = {
  id: 'vitamin-d',
  testName: 'Vitamin D',
  kind: 'numeric',
  presence: 'present',
  value: '22',
  qualifier: null,
  unit: 'ng/mL',
  textValue: null,
  codedValue: null,
  flag: 'normal',
  referenceRange: '20–50',
  previous: null,
  method: null,
  instrument: null,
};

/** The complete synthetic report, including one critical observation. */
export const syntheticReport: ResultReport = {
  id: 'report-synthetic-01',
  accession: 'LAB-1042',
  status: 'preliminary',
  enteredBy: entererSubject,
  verifier: null,
  specimenId: 'specimen-synth-01',
  patientId: 'patient-synth-01',
  version: 1,
  rows: [hemoglobin, potassium, sodium, blasts, vitaminD],
};

/** A report without any critical observation. */
export const nonCriticalReport: ResultReport = {
  ...syntheticReport,
  id: 'report-synthetic-02',
  accession: 'LAB-1043',
  rows: [hemoglobin, sodium, vitaminD],
};

/** An empty report. */
export const emptyReport: ResultReport = {
  ...syntheticReport,
  id: 'report-synthetic-empty',
  accession: 'LAB-0000',
  rows: [],
};
