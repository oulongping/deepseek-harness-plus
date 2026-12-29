package com.dsh.auth.config;

import java.time.Duration;
import org.springframework.boot.autoconfigure.AutoConfiguration;
import org.springframework.boot.autoconfigure.condition.ConditionalOnBean;
import org.springframework.boot.autoconfigure.condition.ConditionalOnClass;
import org.springframework.boot.autoconfigure.condition.ConditionalOnMissingBean;
import org.springframework.boot.autoconfigure.data.redis.RedisAutoConfiguration;
import org.springframework.boot.autoconfigure.session.RedisSessionProperties;
import org.springframework.boot.autoconfigure.session.SessionAutoConfiguration;
import org.springframework.boot.autoconfigure.session.SessionProperties;
import org.springframework.boot.autoconfigure.web.ServerProperties;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.data.redis.connection.RedisConnectionFactory;
import org.springframework.data.redis.core.RedisTemplate;
import org.springframework.data.redis.serializer.RedisSerializer;
import org.springframework.session.Session;
import org.springframework.session.SessionRepository;
import org.springframework.session.config.annotation.web.http.SpringHttpSessionConfiguration;
import org.springframework.session.data.redis.RedisSessionRepository;

/**
 * Registers the Redis session repository with concurrent sign-out tolerance.
 *
 * <p>Spring Session's Redis repository rejects a save when another request removed the
 * session from Redis (for example, a logout racing an authorization request). Treating
 * that stale write as an ended session avoids a 500 error page while leaving the
 * invalidated session deleted.
 */
@AutoConfiguration(after = RedisAutoConfiguration.class, before = SessionAutoConfiguration.class)
@ConditionalOnClass({ RedisTemplate.class, RedisSessionRepository.class })
@ConditionalOnBean(RedisConnectionFactory.class)
@ConditionalOnMissingBean(SessionRepository.class)
@EnableConfigurationProperties({ SessionProperties.class, RedisSessionProperties.class })
@Import(SpringHttpSessionConfiguration.class)
public class SessionRepositoryConfig {

  /**
   * Creates the Redis session repository keeping the configured session timeout and namespace.
   *
   * @param connectionFactory Redis connection factory for session storage
   * @param sessionProperties session timeout configuration
   * @param redisSessionProperties Redis session namespace, flush, and save settings
   * @param serverProperties servlet session timeout fallback
   * @return the persistent session repository
   */
  @Bean
  public SessionRepository<Session> sessionRepository(
      RedisConnectionFactory connectionFactory,
      SessionProperties sessionProperties,
      RedisSessionProperties redisSessionProperties,
      ServerProperties serverProperties) {
    RedisTemplate<String, Object> redisTemplate = new RedisTemplate<>();
    redisTemplate.setKeySerializer(RedisSerializer.string());
    redisTemplate.setHashKeySerializer(RedisSerializer.string());
    redisTemplate.setConnectionFactory(connectionFactory);
    redisTemplate.afterPropertiesSet();

    RedisSessionRepository delegate = new RedisSessionRepository(redisTemplate);
    Duration timeout =
        sessionProperties.determineTimeout(
            () -> serverProperties.getServlet().getSession().getTimeout());
    if (timeout != null) {
      delegate.setDefaultMaxInactiveInterval(timeout);
    }
    if (redisSessionProperties.getNamespace() != null) {
      delegate.setRedisKeyNamespace(redisSessionProperties.getNamespace());
    }
    if (redisSessionProperties.getFlushMode() != null) {
      delegate.setFlushMode(redisSessionProperties.getFlushMode());
    }
    if (redisSessionProperties.getSaveMode() != null) {
      delegate.setSaveMode(redisSessionProperties.getSaveMode());
    }
    return new TolerantRedisSessionRepository(delegate);
  }

  /** Wraps {@link RedisSessionRepository} so a concurrently invalidated session is not resurrected. */
  @SuppressWarnings({"rawtypes", "unchecked"})
  static final class TolerantRedisSessionRepository implements SessionRepository<Session> {

    private final SessionRepository delegate;

    TolerantRedisSessionRepository(SessionRepository<?> delegate) {
      this.delegate = delegate;
    }

    @Override
    public Session createSession() {
      return ((SessionRepository) this.delegate).createSession();
    }

    @Override
    public void save(Session session) {
      try {
        ((SessionRepository) this.delegate).save(session);
      } catch (IllegalStateException exception) {
        if (!"Session was invalidated".equals(exception.getMessage())) {
          throw exception;
        }
        // Another request removed this session, such as concurrent sign-out; the
        // response can finish without persisting the invalidated session again.
      }
    }

    @Override
    public Session findById(String id) {
      try {
        return ((SessionRepository) this.delegate).findById(id);
      } catch (IllegalStateException exception) {
        if (exception.getMessage() == null
            || !exception.getMessage().endsWith(" key must not be null")) {
          throw exception;
        }
        // A stale save racing sign-out can recreate only a partial Redis hash; drop
        // that corrupt entry instead of turning every read into a 500 error.
        this.delegate.deleteById(id);
        return null;
      }
    }

    @Override
    public void deleteById(String id) {
      ((SessionRepository) this.delegate).deleteById(id);
    }
  }
}
