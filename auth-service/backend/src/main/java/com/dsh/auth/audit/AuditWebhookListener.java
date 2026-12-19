package com.dsh.auth.audit;

import com.dsh.auth.enterprise.EnterpriseService;
import jakarta.annotation.PreDestroy;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.springframework.stereotype.Component;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;

/** Forwards stored audit records to the configured enterprise webhook off the request thread. */
@Component
public class AuditWebhookListener {

  private final EnterpriseService enterprise;
  private final ExecutorService executor =
      Executors.newSingleThreadExecutor(
          runnable -> {
            Thread thread = new Thread(runnable, "dsh-audit-webhook");
            thread.setDaemon(true);
            return thread;
          });

  /**
   * Creates the listener.
   *
   * @param enterprise enterprise service delivering webhooks
   */
  public AuditWebhookListener(EnterpriseService enterprise) {
    this.enterprise = enterprise;
  }

  /**
   * Schedules webhook delivery when audit alerting is enabled.
   *
   * @param event stored audit record
   */
  @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT, fallbackExecution = true)
  public void onAuditRecorded(AuditRecordedEvent event) {
    if (!enterprise.webhookAuditEnabled()) {
      return;
    }
    executor.submit(() -> enterprise.publishAuditWebhook(event));
  }

  /** Stops the delivery thread when the application context closes. */
  @PreDestroy
  public void shutdown() {
    executor.shutdownNow();
  }
}
