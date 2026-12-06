package com.dsh.auth;

import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;

/** Verifies that the service context, database schema, and security wiring start together. */
@SpringBootTest
@ActiveProfiles("test")
class ContextLoadTest {

  /** Starts the full application context against the test database. */
  @Test
  void contextLoads() {}
}
