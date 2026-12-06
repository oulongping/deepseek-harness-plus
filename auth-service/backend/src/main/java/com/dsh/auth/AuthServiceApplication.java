package com.dsh.auth;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.context.properties.ConfigurationPropertiesScan;
import org.springframework.scheduling.annotation.EnableScheduling;

/** Entry point of the private-deployment identity service. */
@SpringBootApplication
@ConfigurationPropertiesScan
@EnableScheduling
public class AuthServiceApplication {

  /**
   * Starts the service.
   *
   * @param args command-line arguments
   */
  public static void main(String[] args) {
    SpringApplication.run(AuthServiceApplication.class, args);
  }
}
