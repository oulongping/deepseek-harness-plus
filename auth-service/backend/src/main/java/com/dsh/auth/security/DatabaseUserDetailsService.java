package com.dsh.auth.security;

import com.dsh.auth.user.User;
import com.dsh.auth.user.UserRepository;
import com.dsh.auth.user.UserStatus;
import java.util.Locale;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.security.core.userdetails.UserDetailsService;
import org.springframework.security.core.userdetails.UsernameNotFoundException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Loads local accounts for form login.
 *
 * <p>The returned principal name is the account UUID, which makes the OAuth subject stable even if
 * a sign-in name is changed.
 */
@Service
public class DatabaseUserDetailsService implements UserDetailsService {

  private final UserRepository users;

  /**
   * Creates the service.
   *
   * @param users account repository
   */
  public DatabaseUserDetailsService(UserRepository users) {
    this.users = users;
  }

  /**
   * Finds an active or disabled account by sign-in name.
   *
   * @param username submitted login name
   * @return account details whose principal name is the subject UUID
   * @throws UsernameNotFoundException when no account matches
   */
  @Override
  @Transactional(readOnly = true)
  public UserDetails loadUserByUsername(String username) {
    String normalized = username == null ? "" : username.trim().toLowerCase(Locale.ROOT);
    User user =
        users
            .findByUsername(normalized)
            .orElseThrow(() -> new UsernameNotFoundException("用户名或密码错误"));
    return org.springframework.security.core.userdetails.User.withUsername(user.getId().toString())
        .password(user.getPasswordHash())
        .disabled(user.getStatus() != UserStatus.ACTIVE)
        .roles(user.getRoles().toArray(String[]::new))
        .build();
  }
}
