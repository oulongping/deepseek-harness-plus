package com.dsh.auth;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.dsh.auth.security.Actor;
import com.dsh.auth.user.User;
import com.dsh.auth.user.UserRepository;
import com.dsh.auth.user.UserService;
import com.dsh.auth.user.UserStatus;
import com.dsh.auth.user.dto.CreateUserRequest;
import com.dsh.auth.user.dto.UpdateUserRequest;
import com.dsh.auth.user.dto.UserResponse;
import com.dsh.auth.web.ApiException;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.ActiveProfiles;

/** Behavior of account creation, binding, and self-protection guards. */
@SpringBootTest
@ActiveProfiles("test")
class UserServiceTest {

  @Autowired private UserService userService;
  @Autowired private UserRepository users;
  @Autowired private PasswordEncoder passwordEncoder;

  /** Usernames are normalized and passwords are stored as Argon2 hashes. */
  @Test
  void storesNormalizedUsernameAndArgon2Hash() {
    UserResponse created =
        userService.create(
            new Actor(UUID.randomUUID(), "test-operator"),
            new CreateUserRequest(
                "  MixedCase.User  ",
                "Secret123!",
                "Mixed Case",
                "mixed@example.com",
                Set.of("USER"),
                "dsh:instance-mixed",
                "https://mixed.example.com"));

    assertThat(created.username()).isEqualTo("mixedcase.user");
    User stored = users.findById(created.id()).orElseThrow();
    assertThat(stored.getPasswordHash()).startsWith("{argon2}");
    assertThat(passwordEncoder.matches("Secret123!", stored.getPasswordHash())).isTrue();
    assertThat(passwordEncoder.matches("WrongPassword", stored.getPasswordHash())).isFalse();
  }

  /** A username or instance binding can belong to only one account. */
  @Test
  void rejectsDuplicateUsernameAndInstance() {
    String suffix = UUID.randomUUID().toString().substring(0, 8);
    create("dupe-" + suffix, "dsh:instance-dupe-" + suffix);

    assertThatThrownBy(() -> create("DUPE-" + suffix, null))
        .isInstanceOf(ApiException.class)
        .extracting(exception -> ((ApiException) exception).getStatus())
        .isEqualTo(HttpStatus.CONFLICT);

    assertThatThrownBy(() -> create("other-" + suffix, "dsh:instance-dupe-" + suffix))
        .isInstanceOf(ApiException.class)
        .extracting(exception -> ((ApiException) exception).getCode())
        .isEqualTo("INSTANCE_TAKEN");
  }

  /** New accounts always carry the base user role. */
  @Test
  void alwaysAddsUserRole() {
    String suffix = UUID.randomUUID().toString().substring(0, 8);
    UserResponse created = create("roles-" + suffix, null);
    assertThat(created.roles()).containsExactly("USER");
  }

  /** An administrator cannot disable or delete the account currently acting. */
  @Test
  void preventsSelfDisableAndDelete() {
    String suffix = UUID.randomUUID().toString().substring(0, 8);
    UserResponse admin = create("self-admin-" + suffix, null, Set.of("ADMIN"));
    Actor self = new Actor(admin.id(), admin.username());

    assertThatThrownBy(
            () ->
                userService.update(
                    self,
                    admin.id(),
                    new UpdateUserRequest(null, null, null, null, null, UserStatus.DISABLED, null)))
        .isInstanceOf(ApiException.class)
        .extracting(exception -> ((ApiException) exception).getCode())
        .isEqualTo("CANNOT_DISABLE_SELF");

    assertThatThrownBy(() -> userService.delete(self, admin.id()))
        .isInstanceOf(ApiException.class)
        .extracting(exception -> ((ApiException) exception).getCode())
        .isEqualTo("CANNOT_DELETE_SELF");
  }

  /** A non-administrator actor cannot assign the ADMIN role or modify an ADMIN account. */
  @Test
  void blocksAdminRoleEscalationByNonAdmin() {
    String suffix = UUID.randomUUID().toString().substring(0, 8);
    UserResponse operator = create("operator-" + suffix, null);
    Actor operatorActor = new Actor(operator.id(), operator.username());
    UserResponse admin = create("target-admin-" + suffix, null, Set.of("ADMIN"));

    assertThatThrownBy(
            () ->
                userService.create(
                    operatorActor,
                    new CreateUserRequest(
                        "escalate-" + suffix,
                        "Secret123!",
                        "Escalate",
                        null,
                        Set.of("ADMIN"),
                        null,
                        null)))
        .isInstanceOf(ApiException.class)
        .extracting(exception -> ((ApiException) exception).getCode())
        .isEqualTo("FORBIDDEN_ADMIN_ROLE");

    assertThatThrownBy(
            () ->
                userService.update(
                    operatorActor,
                    admin.id(),
                    new UpdateUserRequest(null, null, null, null, null, UserStatus.DISABLED, null)))
        .isInstanceOf(ApiException.class)
        .extracting(exception -> ((ApiException) exception).getCode())
        .isEqualTo("FORBIDDEN_ADMIN_TARGET");

    assertThatThrownBy(
            () -> userService.resetPassword(operatorActor, admin.id(), "Secret123!"))
        .isInstanceOf(ApiException.class)
        .extracting(exception -> ((ApiException) exception).getCode())
        .isEqualTo("FORBIDDEN_ADMIN_TARGET");
  }

  private UserResponse create(String username, String instance) {
    return create(username, instance, Set.of("USER"));
  }

  private UserResponse create(String username, String instance, Set<String> roles) {
    return userService.create(
        new Actor(UUID.randomUUID(), "test-operator"),
        new CreateUserRequest(
            username,
            "Secret123!",
            username,
            username + "@example.com",
            roles,
            instance,
            instance == null ? null : "https://" + username + ".example.com"));
  }
}
