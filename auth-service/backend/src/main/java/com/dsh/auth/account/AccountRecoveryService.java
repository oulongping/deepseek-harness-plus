package com.dsh.auth.account;

import com.dsh.auth.audit.AuditAction;
import com.dsh.auth.audit.AuditOutcome;
import com.dsh.auth.audit.AuditService;
import com.dsh.auth.config.AuthProperties;
import com.dsh.auth.security.AdminDataScopeService;
import com.dsh.auth.user.User;
import com.dsh.auth.user.UserRepository;
import com.dsh.auth.user.UserService;
import com.dsh.auth.user.UserStatus;
import com.dsh.auth.web.ApiException;
import io.micrometer.core.instrument.MeterRegistry;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.Locale;
import java.util.Optional;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Issues invitations and self-service password-reset links and completes resets. */
@Service
public class AccountRecoveryService {

  private static final Logger log = LoggerFactory.getLogger(AccountRecoveryService.class);

  private final UserRepository users;
  private final UserService userService;
  private final AccountActionTokenService tokens;
  private final MailService mail;
  private final AuthProperties properties;
  private final AuditService audit;
  private final MeterRegistry meterRegistry;
  private final AdminDataScopeService dataScope;

  /**
   * Creates the service.
   *
   * @param users account lookup
   * @param userService account mutation
   * @param tokens one-time token service
   * @param mail outbound mail
   * @param properties issuer configuration
   * @param audit audit writer
   * @param meterRegistry metric registry
   * @param dataScope current administrator data scope
   */
  public AccountRecoveryService(
      UserRepository users,
      UserService userService,
      AccountActionTokenService tokens,
      MailService mail,
      AuthProperties properties,
      AuditService audit,
      MeterRegistry meterRegistry,
      AdminDataScopeService dataScope) {
    this.users = users;
    this.userService = userService;
    this.tokens = tokens;
    this.mail = mail;
    this.properties = properties;
    this.audit = audit;
    this.meterRegistry = meterRegistry;
    this.dataScope = dataScope;
  }

  /** Outcome of an administrator invitation. */
  public record InviteResult(boolean delivered, String inviteUrl, String message) {}

  /**
   * Creates a 24-hour invitation link for one account and mails it when SMTP is configured.
   *
   * @param actor administrator issuing the invitation
   * @param userId target account UUID
   * @return delivery outcome and the invitation link
   */
  @Transactional
  public InviteResult invite(String actor, UUID userId) {
    User user =
        users
            .findById(userId)
            .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "USER_NOT_FOUND", "账号不存在"));
    dataScope.requireVisible(user);
    String raw = tokens.create(userId, AccountActionTokenService.INVITE, Duration.ofHours(24));
    String link = resetLink(raw, "invite");
    boolean delivered = false;
    String message;
    if (!mail.configured()) {
      message = "未配置 SMTP，请复制邀请链接";
    } else if (user.getEmail() == null || user.getEmail().isBlank()) {
      message = "账号未填写邮箱，请复制邀请链接";
    } else {
      try {
        mail.send(
            user.getEmail(),
            "设置您的 DeepSeek Harness 密码",
            "您好，"
                + user.getDisplayName()
                + "：\n\n请打开以下链接设置密码（24 小时内有效）：\n"
                + link
                + "\n\n如果这不是您本人的操作，请忽略本邮件。\n");
        delivered = true;
        message = "邀请邮件已发送";
      } catch (RuntimeException failure) {
        log.warn("invitation mail delivery failed for {}", user.getUsername(), failure);
        message = "邀请邮件发送失败，请复制邀请链接";
      }
    }
    audit.record(
        actor,
        AuditAction.USER_INVITED,
        "USER",
        user.getId().toString(),
        AuditOutcome.SUCCESS,
        "delivered=" + delivered);
    meterRegistry.counter("dsh_auth_user_invited_total", "delivered", String.valueOf(delivered)).increment();
    return new InviteResult(delivered, link, message);
  }

  /**
   * Creates a 30-minute password-reset link for an account identified by username or email and
   * mails it when possible. Unknown identifiers are ignored so the endpoint never reveals accounts.
   *
   * @param identifier username or email address
   */
  @Transactional
  public void requestPasswordReset(String identifier) {
    String needle = identifier == null ? "" : identifier.trim();
    if (needle.isEmpty()) {
      return;
    }
    Optional<User> found =
        users
            .findByUsername(needle.toLowerCase(Locale.ROOT))
            .or(() -> users.findFirstByEmailIgnoreCase(needle));
    if (found.isEmpty() || found.get().getStatus() != UserStatus.ACTIVE) {
      return;
    }
    User user = found.get();
    if (user.getEmail() == null || user.getEmail().isBlank()) {
      return;
    }
    String raw = tokens.create(user.getId(), AccountActionTokenService.PASSWORD_RESET, Duration.ofMinutes(30));
    meterRegistry.counter("dsh_auth_password_reset_requested_total").increment();
    if (!mail.configured()) {
      log.warn("password reset requested for {} but SMTP is not configured", user.getUsername());
      return;
    }
    try {
      mail.send(
          user.getEmail(),
          "重置您的 DeepSeek Harness 密码",
          "您好，"
              + user.getDisplayName()
              + "：\n\n请打开以下链接重置密码（30 分钟内有效）：\n"
              + resetLink(raw, "reset")
              + "\n\n如果这不是您本人的操作，请忽略本邮件。\n");
    } catch (RuntimeException failure) {
      log.warn("password reset mail delivery failed for {}", user.getUsername(), failure);
    }
  }

  /**
   * Completes an invitation or password reset with a new password.
   *
   * @param token presented one-time token
   * @param password replacement password
   * @param confirm repeated replacement password
   * @return the updated account
   */
  @Transactional
  public User resetPassword(String token, String password, String confirm) {
    if (password == null || !password.equals(confirm)) {
      throw new ApiException(HttpStatus.BAD_REQUEST, "PASSWORD_MISMATCH", "两次输入的密码不一致");
    }
    User user =
        tokens
            .consume(token)
            .orElseThrow(
                () ->
                    new ApiException(
                        HttpStatus.BAD_REQUEST, "TOKEN_INVALID", "链接无效或已过期，请重新申请"));
    userService.completePasswordReset(user.getId(), password);
    meterRegistry.counter("dsh_auth_password_reset_completed_total").increment();
    return user;
  }

  private String resetLink(String raw, String purpose) {
    return properties.issuer()
        + "/login/reset-password?token="
        + URLEncoder.encode(raw, StandardCharsets.UTF_8)
        + "&purpose="
        + purpose;
  }
}
