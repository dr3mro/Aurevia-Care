package com.aurevia.documents;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.List;

/**
 * Value types shared by the document controller, service, repository and renderer.
 *
 * <p>They are grouped in one file to keep the document workflow's small domain model
 * co-located. Each record has a single responsibility and is imported by its short
 * name at every use site. List and byte-array components are defensively copied so
 * callers cannot mutate stored or rendered document state after construction.</p>
 */
public final class DocumentModel {

    private DocumentModel() {
    }

    /**
     * Immutable metadata for an original document linked to a chart, order, or result.
     *
     * @param id identifier of the association row
     * @param version optimistic-concurrency version used by compare-and-swap updates
     * @param subjectType kind of clinical subject the document is linked to
     * @param subjectId identifier of the linked subject
     * @param fileName original file name supplied at upload time
     * @param mediaType verified media type of the stored original
     * @param byteSize size of the stored original in bytes
     * @param sha256 SHA-256 digest of the verified original bytes
     * @param rotationDegrees normalized rotation to apply when rendering the original
     * @param status current lifecycle status of the association
     * @param voidReason reason recorded when the association is voided, or {@code null}
     * @param createdBy subject that created the association
     * @param createdAt creation timestamp as stored by the service
     * @param voidedAt void timestamp as stored by the service, or {@code null}
     */
public record DocumentAssoc(String id, int version, String subjectType, String subjectId,
                                String fileName, String mediaType, long byteSize, String sha256,
                                int rotationDegrees, String status, String voidReason, String createdBy,
                                String createdAt, String voidedAt) {
    }

    /**
     * One append-only event describing a change to a document association.
     *
     * @param id event identifier
     * @param associationId identifier of the affected association
     * @param action action that was recorded
     * @param reason operator-supplied reason for the action, when present
     * @param actor subject that performed the action
     * @param occurredAt timestamp when the action was recorded
     */
public record AssociationEvent(String id, String associationId, String action, String reason,
                                   String actor, String occurredAt) {
    }

    /**
     * Retained original bytes and whether storage still matches the captured digest.
     *
     * <p>{@code intact} is false when the bytes held in storage no longer match the
     * SHA-256 captured on upload; those bytes must never be served as a verified
     * original. The byte array is defensively copied so callers cannot mutate retained
     * content after construction or after reading it.</p>
     *
     * @param content retained original bytes
     * @param intact {@code true} when the bytes match the expected digest
     */
public record VerifiedContent(byte[] content, boolean intact) {

        /**
         * Creates the value and freezes a defensive copy of the retained bytes.
         *
         * @param content retained original bytes
         * @param intact {@code true} when the bytes match the expected digest
         */
        public VerifiedContent {
            content = Arrays.copyOf(content, content.length);
        }

        /**
         * Returns a defensive copy of the retained original bytes.
         *
         * @return copied original bytes
         */
        @Override
        public byte[] content() {
            return Arrays.copyOf(content, content.length);
        }
    }

    /**
     * An association together with its append-only history.
     *
     * @param association current association metadata
     * @param history immutable history events in storage order
     */
public record DocumentAssocView(DocumentAssoc association, List<AssociationEvent> history) {

        /**
         * Creates the view and freezes the history list.
         *
         * @param association current association metadata
         * @param history history events to retain
         */
        public DocumentAssocView {
            history = List.copyOf(history);
        }

        /**
         * Returns an immutable copy of the association history.
         *
         * @return copied history events
         */
        @Override
        public List<AssociationEvent> history() {
            return List.copyOf(history);
        }
    }

    /**
     * Metadata for one immutable, versioned PDF render.
     *
     * @param id render identifier
     * @param version immutable render version
     * @param subjectType kind of clinical subject the render belongs to
     * @param subjectId identifier of the rendered subject
     * @param locale locale used for labels and formatting
     * @param direction text direction used for the render
     * @param pageCount number of pages in the rendered PDF
     * @param byteSize size of the rendered PDF in bytes
     * @param sha256 SHA-256 digest of the rendered PDF bytes
     * @param provenance serialized provenance describing the render source
     * @param renderedAt timestamp when the render was created
     * @param createdBy subject that requested the render
     */
public record RenderedDocument(String id, int version, String subjectType, String subjectId,
                                   String locale, String direction, int pageCount, long byteSize,
                                   String sha256, String provenance, String renderedAt, String createdBy) {
    }

    /**
     * Complete, deterministic input to the PDF renderer.
     *
     * <p>No clock or random source reaches the byte output: the same values always
     * render the same bytes. A new version or a different rotation produces a distinct
     * artifact while the source original stays untouched. When the render derives from a
     * linked original, {@code sourceAssociationId} is the server-validated association and
     * is stamped into the immutable PDF provenance; caller-supplied source text alone is
     * never treated as the only lineage.</p>
     *
     * @param organizationId tenant that owns the render
     * @param subjectType kind of clinical subject being rendered
     * @param subjectId identifier of the rendered subject
     * @param locale locale used for labels and formatting
     * @param version immutable render version
     * @param rotationDegrees normalized rotation to apply
     * @param title document title to render
     * @param lines content lines to render
     * @param sourceSystem source system name recorded in provenance
     * @param sourceId source record identifier recorded in provenance
     * @param effectiveAt effective clinical timestamp recorded in provenance
     * @param sourceAssociationId validated source association identifier, when present
     */
public record PdfSpec(String organizationId, String subjectType, String subjectId, String locale,
                          int version, int rotationDegrees, String title, List<String> lines,
                          String sourceSystem, String sourceId, String effectiveAt,
                          String sourceAssociationId) {

        /**
         * Creates the spec and freezes the content lines.
         *
         * @param organizationId tenant that owns the render
         * @param subjectType kind of clinical subject being rendered
         * @param subjectId identifier of the rendered subject
         * @param locale locale used for labels and formatting
         * @param version immutable render version
         * @param rotationDegrees normalized rotation to apply
         * @param title document title to render
         * @param lines content lines to render
         * @param sourceSystem source system name recorded in provenance
         * @param sourceId source record identifier recorded in provenance
         * @param effectiveAt effective clinical timestamp recorded in provenance
         * @param sourceAssociationId validated source association identifier, when present
         */
        public PdfSpec {
            lines = List.copyOf(lines);
        }

        /**
         * Returns an immutable copy of the content lines.
         *
         * @return copied content lines
         */
        @Override
        public List<String> lines() {
            return List.copyOf(lines);
        }
    }

    /**
     * Command to attach an original PDF or image to a clinical subject.
     *
     * @param subjectType kind of clinical subject to link
     * @param subjectId identifier of the subject to link
     * @param fileName original file name
     * @param mediaType declared media type
     * @param contentBase64 base64-encoded original bytes
     * @param rotationDegrees requested rotation, or {@code null} for the default
     */
public record LinkRequest(String subjectType, String subjectId, String fileName, String mediaType,
                              String contentBase64, Integer rotationDegrees) {
    }

    /**
     * Command to render a localized, versioned PDF for a clinical subject.
     *
     * @param subjectType kind of clinical subject to render
     * @param subjectId identifier of the subject to render
     * @param locale requested locale
     * @param title document title
     * @param lines content lines to render
     * @param sourceSystem source system name recorded in provenance
     * @param sourceId source record identifier recorded in provenance
     * @param effectiveAt effective clinical timestamp recorded in provenance
     * @param rotationDegrees requested rotation, or {@code null} for the default
     * @param sourceAssociationId validated source association identifier, when present
     */
public record RenderRequest(String subjectType, String subjectId, String locale, String title,
                                List<String> lines, String sourceSystem, String sourceId,
                                String effectiveAt, Integer rotationDegrees, String sourceAssociationId) {

        /**
         * Creates the request while preserving boundary values for validation.
         *
         * <p>The list is copied defensively without rejecting {@code null} containers or
         * elements here. Dedicated validation reports those cases as machine-readable
         * input errors instead of allowing {@link java.util.List#copyOf(java.util.Collection)}
         * to throw an unmapped {@link java.lang.NullPointerException} before validation.</p>
         *
         * @param subjectType kind of clinical subject to render
         * @param subjectId identifier of the subject to render
         * @param locale requested locale
         * @param title document title
         * @param lines content lines to render
         * @param sourceSystem source system name recorded in provenance
         * @param sourceId source record identifier recorded in provenance
         * @param effectiveAt effective clinical timestamp recorded in provenance
         * @param rotationDegrees requested rotation, or {@code null} for the default
         * @param sourceAssociationId validated source association identifier, when present
         */
        public RenderRequest {
            lines = copyLines(lines);
        }

        /**
         * Returns an immutable defensive copy of the content lines.
         *
         * @return copied content lines, or {@code null} when the request omitted them
         */
        @Override
        public List<String> lines() {
            return copyLines(lines);
        }

        private static List<String> copyLines(List<String> values) {
            return values == null ? null : Collections.unmodifiableList(new ArrayList<>(values));
        }
    }
}
