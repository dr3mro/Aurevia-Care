/**
 * Specimen collection commands and label reads over laboratory accessions.
 *
 * <p>This package owns the HTTP controller, request and label data types for
 * recording a collection and reading the label derived from an accession. It
 * delegates accession state changes to the accession service so collection
 * rules and tenant isolation remain in the domain kernel.</p>
 *
 * <p>It must not own accession persistence, result entry, rejection decisions or
 * report release.</p>
 */
package com.aurevia.labflow.collection;
