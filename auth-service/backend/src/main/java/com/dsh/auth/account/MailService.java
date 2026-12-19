package com.dsh.auth.account;

import com.dsh.auth.config.MailProperties;
import jakarta.mail.MessagingException;
import jakarta.mail.internet.MimeMessage;
import org.springframework.mail.MailException;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.mail.javamail.MimeMessageHelper;
import org.springframework.stereotype.Service;

/** Sends plain-text account mail through the configured SMTP transport. */
@Service
public class MailService {

  private final MailProperties properties;
  private final JavaMailSender sender;

  /**
   * Creates the service.
   *
   * @param properties outbound SMTP settings
   * @param sender configured mail sender
   */
  public MailService(MailProperties properties, JavaMailSender sender) {
    this.properties = properties;
    this.sender = sender;
  }

  /**
   * Reports whether SMTP is configured.
   *
   * @return true when mail can be delivered
   */
  public boolean configured() {
    return properties.configured();
  }

  /**
   * Sends one plain-text message.
   *
   * @param to recipient address
   * @param subject message subject
   * @param text message body
   */
  public void send(String to, String subject, String text) {
    if (!configured()) {
      throw new IllegalStateException("SMTP is not configured");
    }
    try {
      MimeMessage message = sender.createMimeMessage();
      MimeMessageHelper helper = new MimeMessageHelper(message, false, "UTF-8");
      helper.setFrom(properties.from());
      helper.setTo(to);
      helper.setSubject(subject);
      helper.setText(text, false);
      sender.send(message);
    } catch (MessagingException | MailException failure) {
      throw new IllegalStateException("mail delivery failed: " + failure.getMessage(), failure);
    }
  }
}
