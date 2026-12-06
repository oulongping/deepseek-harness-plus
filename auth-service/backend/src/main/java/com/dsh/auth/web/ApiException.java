package com.dsh.auth.web;

import org.springframework.http.HttpStatus;

/** Expected administrative failure carrying an HTTP status and a stable error code. */
public class ApiException extends RuntimeException {

  private final HttpStatus status;
  private final String code;

  /**
   * Creates the failure.
   *
   * @param status HTTP response status
   * @param code stable machine-readable code
   * @param message localized, actionable message
   */
  public ApiException(HttpStatus status, String code, String message) {
    super(message);
    this.status = status;
    this.code = code;
  }

  /**
   * Returns the HTTP response status.
   *
   * @return response status
   */
  public HttpStatus getStatus() {
    return status;
  }

  /**
   * Returns the machine-readable code.
   *
   * @return error code
   */
  public String getCode() {
    return code;
  }
}
