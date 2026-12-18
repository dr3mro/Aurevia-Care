package com.aurevia.staffmsg.governance;

import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import org.junit.jupiter.api.Test;

import com.aurevia.messaging.governance.MessagingAuditContract.LegalHold;
import com.aurevia.messaging.governance.MessagingAuditContract.ReleaseHoldRequest;

class StaffMessageGovernanceControllerUnitTest {

    @Test
    void releaseHoldPassesNullReasonWhenRequestIsNull() {
        StaffMessageGovernanceService service = mock(StaffMessageGovernanceService.class);
        StaffMessageGovernanceController controller = new StaffMessageGovernanceController(service);
        LegalHold hold = new LegalHold("h1", "org", "res", "policy", "placed", null, null, null, null);
        when(service.releaseHold(eq("h1"), isNull())).thenReturn(hold);
        controller.releaseHold("h1", null);
        verify(service).releaseHold("h1", null);
    }
}
