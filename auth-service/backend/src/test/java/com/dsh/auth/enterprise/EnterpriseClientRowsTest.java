package com.dsh.auth.enterprise;

import static org.assertj.core.api.Assertions.assertThat;

import com.dsh.auth.enterprise.EnterpriseDtos.ClientRow;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/**
 * Behavior of account-level client device grouping.
 * Mirrors {@code admin-web/tests/clients.test.ts}; keep both suites aligned.
 */
class EnterpriseClientRowsTest {

  private static final UUID ALICE = UUID.fromString("00000000-0000-0000-0000-000000000001");
  private static final UUID BOB = UUID.fromString("00000000-0000-0000-0000-000000000002");
  private static final Instant T1 = Instant.parse("2026-12-01T10:00:00Z");
  private static final Instant T2 = Instant.parse("2026-12-02T10:00:00Z");
  private static final Instant T3 = Instant.parse("2026-12-03T10:00:00Z");

  @Test
  void usesAccountIdAsDeviceGroupKey() {
    ClientRow row = row(ALICE, "alice", "dev-1", "host-a", "macOS", T1);

    assertThat(EnterpriseService.clientDeviceKey(row)).isEqualTo(ALICE.toString());
  }

  @Test
  void keepsLatestInstallationPerAccountAcrossDeviceChanges() {
    ClientRow aliceOldMac = row(ALICE, "alice", "dev-1", "192.168.0.105", "macOS", T1);
    ClientRow aliceOldWindows = row(ALICE, "alice", "dev-2", "WIN-1", "Windows", T2);
    ClientRow aliceLatest = row(ALICE, "alice", "dev-3", "macbook.local", "macOS", T3);
    ClientRow bobOld = row(BOB, "bob", "dev-4", "bob-old", "macOS", T1);
    ClientRow bobLatest = row(BOB, "bob", "dev-5", "bob.local", "macOS", T2);

    List<ClientRow> result =
        EnterpriseService.latestClientRows(
            List.of(aliceOldMac, bobOld, aliceOldWindows, bobLatest, aliceLatest));

    assertThat(result).containsExactly(aliceLatest, bobLatest);
  }

  @Test
  void prefersTimedHeartbeatsAndKeepsFirstWhenAllAreMissing() {
    ClientRow aliceNoHeartbeat = row(ALICE, "alice", "dev-1", "host-a", "macOS", null);
    ClientRow aliceSeen = row(ALICE, "alice", "dev-2", "host-b", "macOS", T1);
    ClientRow bobMissingFirst = row(BOB, "bob", "dev-3", "host-c", "macOS", null);
    ClientRow bobMissingSecond = row(BOB, "bob", "dev-4", "host-d", "macOS", null);

    List<ClientRow> result =
        EnterpriseService.latestClientRows(
            List.of(aliceNoHeartbeat, bobMissingFirst, aliceSeen, bobMissingSecond));

    assertThat(result).containsExactly(aliceSeen, bobMissingFirst);
  }

  @Test
  void keepsFirstRowWhenTimestampsTie() {
    ClientRow first = row(ALICE, "alice", "dev-1", "host-a", "macOS", T2);
    ClientRow second = row(ALICE, "alice", "dev-2", "host-b", "macOS", T2);

    List<ClientRow> result = EnterpriseService.latestClientRows(List.of(first, second));

    assertThat(result).containsExactly(first);
  }

  @Test
  void returnsEmptyListForNoInstallations() {
    assertThat(EnterpriseService.latestClientRows(List.of())).isEmpty();
  }

  private static ClientRow row(
      UUID userId,
      String username,
      String deviceId,
      String deviceName,
      String platform,
      Instant lastSeenAt) {
    return new ClientRow(
        userId,
        username,
        username,
        "dsh:instance-" + username,
        "http://127.0.0.1:3080",
        "研发中心",
        "平台组",
        "ACTIVE",
        "0.3.0",
        lastSeenAt,
        deviceId,
        deviceName,
        platform,
        "arm64",
        "v1",
        "default",
        true,
        lastSeenAt != null,
        true,
        List.of(),
        "CURRENT",
        false);
  }
}
