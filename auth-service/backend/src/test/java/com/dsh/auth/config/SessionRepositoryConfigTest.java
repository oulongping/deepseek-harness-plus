package com.dsh.auth.config;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.time.Duration;
import java.time.Instant;
import java.util.Set;
import org.junit.jupiter.api.Test;
import org.springframework.session.Session;
import org.springframework.session.SessionRepository;
import com.dsh.auth.config.SessionRepositoryConfig.TolerantRedisSessionRepository;

class SessionRepositoryConfigTest {

  @Test
  void ignoresAConcurrentSessionInvalidationOnSave() {
    FailingSessionRepository delegate = new FailingSessionRepository();
    delegate.saveFailure = new IllegalStateException("Session was invalidated");
    TolerantRedisSessionRepository repository = new TolerantRedisSessionRepository(delegate);

    repository.save(new StubSession());
  }

  @Test
  void rethrowsUnexpectedSaveFailures() {
    FailingSessionRepository delegate = new FailingSessionRepository();
    delegate.saveFailure = new IllegalStateException("redis unavailable");
    TolerantRedisSessionRepository repository = new TolerantRedisSessionRepository(delegate);

    assertThatThrownBy(() -> repository.save(new StubSession()))
        .isInstanceOf(IllegalStateException.class)
        .hasMessage("redis unavailable");
  }

  @Test
  void removesAPartiallyWrittenSessionOnRead() {
    FailingSessionRepository delegate = new FailingSessionRepository();
    delegate.findFailure = new IllegalStateException("creationTime key must not be null");
    TolerantRedisSessionRepository repository = new TolerantRedisSessionRepository(delegate);

    assertThat(repository.findById("stale")).isNull();
    assertThat(delegate.deletedId).isEqualTo("stale");
  }

  private static final class FailingSessionRepository implements SessionRepository<Session> {

    private RuntimeException saveFailure;
    private RuntimeException findFailure;
    private String deletedId;

    @Override
    public Session createSession() {
      throw new UnsupportedOperationException();
    }

    @Override
    public void save(Session session) {
      if (this.saveFailure != null) {
        throw this.saveFailure;
      }
    }

    @Override
    public Session findById(String id) {
      if (this.findFailure != null) {
        throw this.findFailure;
      }
      return null;
    }

    @Override
    public void deleteById(String id) {
      this.deletedId = id;
    }
  }

  private static final class StubSession implements Session {

    @Override
    public String getId() {
      return "stub";
    }

    @Override
    public String changeSessionId() {
      return "stub";
    }

    @Override
    public <T> T getAttribute(String attributeName) {
      return null;
    }

    @Override
    public Set<String> getAttributeNames() {
      return Set.of();
    }

    @Override
    public void setAttribute(String attributeName, Object attributeValue) {}

    @Override
    public void removeAttribute(String attributeName) {}

    @Override
    public Instant getCreationTime() {
      return Instant.EPOCH;
    }

    @Override
    public void setLastAccessedTime(Instant lastAccessedTime) {}

    @Override
    public Instant getLastAccessedTime() {
      return Instant.EPOCH;
    }

    @Override
    public void setMaxInactiveInterval(Duration interval) {}

    @Override
    public Duration getMaxInactiveInterval() {
      return Duration.ofMinutes(30);
    }

    @Override
    public boolean isExpired() {
      return false;
    }
  }
}
