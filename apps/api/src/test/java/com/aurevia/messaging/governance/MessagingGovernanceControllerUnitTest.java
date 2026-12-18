package com.aurevia.messaging.governance;

import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import org.junit.jupiter.api.Test;

import com.aurevia.messaging.governance.MessagingAuditContract.ReleaseHoldRequest;

class MessagingGovernanceControllerUnitTest {

    @Test
    void releaseHoldPassesNullReasonWhenRequestIsNull() {
        MessagingGovernanceService service = mock(MessagingGovernanceService.class);
        MessagingGovernanceController controller = new MessagingGovernanceController(service);
        when(service.releaseHold(eq("id-1"), isNull())).thenReturn(null);
        controller.releaseHold("id-1", null);
        verify(service).releaseHold("id-1", null);
    }
}
