package com.dsh.auth.config;

import java.util.Properties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.mail.javamail.JavaMailSenderImpl;

/** Builds the JavaMail sender from {@link MailProperties}. */
@Configuration
public class MailConfiguration {

  /**
   * Creates the mail sender bean; it stays inert when no SMTP host is configured.
   *
   * @param properties outbound SMTP settings
   * @return configured mail sender
   */
  @Bean
  public JavaMailSender javaMailSender(MailProperties properties) {
    JavaMailSenderImpl sender = new JavaMailSenderImpl();
    if (!properties.configured()) {
      return sender;
    }
    sender.setHost(properties.host());
    sender.setPort(properties.port());
    if (!properties.username().isBlank()) {
      sender.setUsername(properties.username());
    }
    if (!properties.password().isEmpty()) {
      sender.setPassword(properties.password());
    }
    sender.setDefaultEncoding("UTF-8");
    Properties mail = sender.getJavaMailProperties();
    mail.put("mail.transport.protocol", "smtp");
    mail.put("mail.smtp.auth", String.valueOf(!properties.username().isBlank()));
    mail.put("mail.smtp.starttls.enable", String.valueOf(properties.startTls()));
    mail.put("mail.smtp.ssl.enable", String.valueOf(properties.ssl()));
    mail.put("mail.smtp.connectiontimeout", "5000");
    mail.put("mail.smtp.timeout", "5000");
    mail.put("mail.smtp.writetimeout", "5000");
    return sender;
  }
}
