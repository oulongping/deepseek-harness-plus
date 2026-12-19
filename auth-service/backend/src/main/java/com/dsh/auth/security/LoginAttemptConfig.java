package com.dsh.auth.security;

import com.dsh.auth.config.AuthProperties;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.transaction.PlatformTransactionManager;

/** Selects the database or Redis login failure limiter from deployment configuration. */
@Configuration
public class LoginAttemptConfig {

  /**
   * Selects the shared Redis limiter when configured.
   *
   * @param template Redis string operations
   * @param properties login policy limits
   * @return Redis-backed store
   */
  @Bean
  @ConditionalOnProperty(name = "auth.login-attempt-store", havingValue = "redis")
  public LoginAttemptStore redisLoginAttemptStore(
      StringRedisTemplate template, AuthProperties properties) {
    return new RedisLoginAttemptStore(template, properties);
  }

  /**
   * Defaults to the database-backed limiter.
   *
   * @param repository failure persistence
   * @param properties login policy limits
   * @param transactionManager transaction manager for independent failure transactions
   * @return database-backed store
   */
  @Bean
  @ConditionalOnProperty(
      name = "auth.login-attempt-store",
      havingValue = "db",
      matchIfMissing = true)
  public LoginAttemptStore dbLoginAttemptStore(
      LoginAttemptRepository repository,
      AuthProperties properties,
      PlatformTransactionManager transactionManager) {
    return new DbLoginAttemptStore(repository, properties, transactionManager);
  }
}
