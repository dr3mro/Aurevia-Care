package com.aurevia.radflow.worklist;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import com.aurevia.radflow.worklist.WorklistTypes.WorklistStatus;

/**
 * Simple in-memory {@link WorklistStore} for unit and HTTP-slice tests.
 *
 * <p>It keeps the same tenant-scoped revision and event semantics as the JDBC store so service tests can
 * prove behavior, including restart survival when a new service instance reads the same store. Production
 * durability is proven by the real-PostgreSQL integration test.</p>
 */
final class InMemoryWorklistStore implements WorklistStore {

    private final Map<String, List<WorklistOrder>> revisions = new LinkedHashMap<>();
    private final List<WorklistEvent> events = new ArrayList<>();

    @Override
    public synchronized WorklistOrder findCurrent(String organizationId, String orderId) {
        List<WorklistOrder> history = history(organizationId, orderId);
        return history.isEmpty() ? null : history.get(history.size() - 1);
    }

    @Override
    public synchronized List<WorklistOrder> listHistory(String organizationId, String orderId) {
        return List.copyOf(history(organizationId, orderId));
    }

    @Override
    public synchronized List<WorklistOrder> listCurrentBySite(String organizationId, String performingSiteId) {
        Map<String, WorklistOrder> current = new LinkedHashMap<>();
        for (WorklistOrder revision : revisions.values().stream().flatMap(List::stream).toList()) {
            if (!revision.organizationId().equals(organizationId)
                    || !revision.performingSiteId().equals(performingSiteId)) {
                continue;
            }
            current.put(revision.orderId(), revision);
        }
        return List.copyOf(current.values());
    }

    @Override
    public synchronized WorklistOrder insertRevision(WorklistOrder revision) {
        List<WorklistOrder> history = revisions.computeIfAbsent(key(revision.organizationId(), revision.orderId()),
                ignored -> new ArrayList<>());
        boolean exists = history.stream().anyMatch(existing -> existing.version() == revision.version());
        if (exists) {
            return null;
        }
        history.add(revision);
        history.sort(Comparator.comparingInt(WorklistOrder::version));
        return revision;
    }

    @Override
    public synchronized void appendEvent(WorklistEvent event) {
        events.add(event);
    }

    @Override
    public synchronized List<WorklistEvent> listEvents(String organizationId) {
        return events.stream().filter(event -> event.organizationId().equals(organizationId)).toList();
    }

    @Override
    public synchronized List<WorklistEvent> listEventsForSite(String organizationId, String performingSiteId) {
        return events.stream()
                .filter(event -> event.organizationId().equals(organizationId)
                        && event.performingSiteId().equals(performingSiteId))
                .toList();
    }

    private List<WorklistOrder> history(String organizationId, String orderId) {
        return revisions.getOrDefault(key(organizationId, orderId), List.of());
    }

    private static String key(String organizationId, String orderId) {
        return organizationId + "\n" + orderId;
    }
}
