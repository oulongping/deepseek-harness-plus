package com.dsh.auth.enterprise;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.Set;
import org.junit.jupiter.api.Test;

/** Route-to-permission mapping of the administration API filter. */
class AdminPermissionFilterTest {

  /** Read routes accept their module read permission and treat write as a superset. */
  @Test
  void mapsReadRoutesAndTreatsWriteAsRead() {
    assertThat(AdminPermissionFilter.requiredPermissions("/api/admin/users", "GET"))
        .containsExactly("org.read");
    assertThat(AdminPermissionFilter.requiredPermissions("/api/admin/enterprise/users/1/org", "GET"))
        .containsExactly("org.read");
    assertThat(AdminPermissionFilter.requiredPermissions("/api/admin/audit/export", "GET"))
        .containsExactly("audit.read");
    assertThat(AdminPermissionFilter.allows(Set.of("org.write"), "org.read")).isTrue();
    assertThat(AdminPermissionFilter.allows(Set.of("org.read"), "org.write")).isFalse();
  }

  /** Write routes require the module write permission. */
  @Test
  void mapsWriteRoutes() {
    assertThat(AdminPermissionFilter.requiredPermissions("/api/admin/users/1", "PATCH"))
        .containsExactly("org.write");
    assertThat(AdminPermissionFilter.requiredPermissions("/api/admin/enterprise/users/org", "PATCH"))
        .containsExactly("org.write");
    assertThat(AdminPermissionFilter.requiredPermissions("/api/admin/enterprise/config", "PUT"))
        .containsExactly(
            "settings.write", "models.write", "quota.write", "updates.write", "clients.write");
  }

  /** Search accepts any granted permission; license accepts settings or organization readers. */
  @Test
  void mapsSharedRoutes() {
    assertThat(AdminPermissionFilter.requiredPermissions("/api/admin/enterprise/search", "GET"))
        .containsExactly("*");
    assertThat(AdminPermissionFilter.requiredPermissions("/api/admin/enterprise/license", "GET"))
        .containsExactly("settings.read", "org.read");
    assertThat(AdminPermissionFilter.requiredPermissions("/api/admin/enterprise/config", "GET"))
        .contains("clients.read");
  }
}
