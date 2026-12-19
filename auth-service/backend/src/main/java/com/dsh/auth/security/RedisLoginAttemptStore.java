package com.dsh.auth.security;

import com.dsh.auth.config.AuthProperties;
import java.util.List;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.script.DefaultRedisScript;
import org.springframework.data.redis.core.script.RedisScript;
import org.springframework.security.authentication.LockedException;

/**
 * Redis-backed login failure limiter shared by all identity-service instances. The failure counter
 * and lockout key carry their own expirations, and the counter update is atomic across nodes.
 */
public class RedisLoginAttemptStore implements LoginAttemptStore {

  private static final String FAILURE_PREFIX = "dsh:login:failure:";
  private static final String LOCK_PREFIX = "dsh:login:lock:";
  private static final RedisScript<Long> RECORD_FAILURE =
      new DefaultRedisScript<>(
          "local failures = redis.call('INCR', KEYS[1]) "
              + "if failures == 1 then redis.call('PEXPIRE', KEYS[1], ARGV[1]) end "
              + "if failures >= tonumber(ARGV[2]) then "
              + "  redis.call('SET', KEYS[2], '1', 'PX', ARGV[3]) "
              + "  redis.call('DEL', KEYS[1]) "
              + "end "
              + "return failures",
          Long.class);

  private final StringRedisTemplate template;
  private final AuthProperties properties;

  /**
   * Creates the store.
   *
   * @param template Redis string operations
   * @param properties login policy limits
   */
  public RedisLoginAttemptStore(StringRedisTemplate template, AuthProperties properties) {
    this.template = template;
    this.properties = properties;
  }

  @Override
  public void assertNotLocked(String username) {
    if (Boolean.TRUE.equals(template.hasKey(LOCK_PREFIX + username))) {
      throw new LockedException("登录失败次数过多，请稍后再试");
    }
  }

  @Override
  public void recordFailure(String username) {
    template.execute(
        RECORD_FAILURE,
        List.of(FAILURE_PREFIX + username, LOCK_PREFIX + username),
        Long.toString(properties.loginFailureWindow().toMillis()),
        Integer.toString(properties.loginMaxFailures()),
        Long.toString(properties.loginLockout().toMillis()));
  }

  @Override
  public void recordSuccess(String username) {
    template.delete(List.of(FAILURE_PREFIX + username, LOCK_PREFIX + username));
  }
}
