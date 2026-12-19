package com.dsh.auth.security;

import com.dsh.auth.config.AuthProperties;
import java.time.Instant;
import org.springframework.dao.ConcurrencyFailureException;
import org.springframework.dao.DataAccessException;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.security.authentication.LockedException;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;

/** Database-backed login failure limiter shared by replicas connected to the same database. */
public class DbLoginAttemptStore implements LoginAttemptStore {

  private static final int MAX_RECORD_ATTEMPTS = 5;

  private final LoginAttemptRepository repository;
  private final AuthProperties properties;
  private final TransactionTemplate transactionTemplate;

  /**
   * Creates the store.
   *
   * @param repository failure persistence
   * @param properties login policy limits
   * @param transactionManager transaction manager used for independent failure transactions
   */
  public DbLoginAttemptStore(
      LoginAttemptRepository repository,
      AuthProperties properties,
      PlatformTransactionManager transactionManager) {
    this.repository = repository;
    this.properties = properties;
    this.transactionTemplate = new TransactionTemplate(transactionManager);
    this.transactionTemplate.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
  }

  @Override
  @Transactional(readOnly = true)
  public void assertNotLocked(String username) {
    repository
        .findById(username)
        .map(LoginAttempt::getLockedUntil)
        .filter(lockedUntil -> lockedUntil != null && lockedUntil.isAfter(Instant.now()))
        .ifPresent(
            lockedUntil -> {
              throw new LockedException("登录失败次数过多，请稍后再试");
            });
  }

  @Override
  public void recordFailure(String username) {
    DataAccessException lastConflict = null;
    for (int attempt = 0; attempt < MAX_RECORD_ATTEMPTS; attempt++) {
      try {
        transactionTemplate.executeWithoutResult(status -> recordFailureInTransaction(username));
        return;
      } catch (DataIntegrityViolationException | ConcurrencyFailureException conflict) {
        lastConflict = conflict;
      }
    }
    if (lastConflict != null) {
      throw lastConflict;
    }
    throw new IllegalStateException("Failed to record login attempt");
  }

  private void recordFailureInTransaction(String username) {
    Instant now = Instant.now();
    LoginAttempt attempt =
        repository
            .findByUsernameForUpdate(username)
            .orElseGet(() -> new LoginAttempt(username, 0, now, null, now));
    boolean windowExpired =
        attempt.getFirstFailureAt() == null
            || now.isAfter(attempt.getFirstFailureAt().plus(properties.loginFailureWindow()));
    if (windowExpired
        || (attempt.getLockedUntil() != null && !attempt.getLockedUntil().isAfter(now))) {
      attempt.setFailureCount(0);
      attempt.setFirstFailureAt(now);
      attempt.setLockedUntil(null);
    }
    int failures = attempt.getFailureCount() + 1;
    attempt.setFailureCount(failures);
    attempt.setUpdatedAt(now);
    if (failures >= properties.loginMaxFailures()) {
      attempt.setLockedUntil(now.plus(properties.loginLockout()));
    }
    repository.saveAndFlush(attempt);
  }

  @Override
  @Transactional(propagation = Propagation.REQUIRES_NEW)
  public void recordSuccess(String username) {
    if (repository.existsById(username)) {
      repository.deleteById(username);
    }
  }
}
