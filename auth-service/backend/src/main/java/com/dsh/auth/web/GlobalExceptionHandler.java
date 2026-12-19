package com.dsh.auth.web;

import com.dsh.auth.mfa.MfaVerificationException;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Map;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;

/** Converts expected failures into the admin API's JSON error form. */
@RestControllerAdvice
public class GlobalExceptionHandler {

  /**
   * Handles a deliberate administrative failure.
   *
   * @param exception the failure
   * @return error response
   */
  @ExceptionHandler(ApiException.class)
  public ResponseEntity<ApiError> handleApiException(ApiException exception) {
    return ResponseEntity.status(exception.getStatus())
        .contentType(MediaType.APPLICATION_JSON)
        .body(
            new ApiError(
                exception.getCode(), exception.getMessage(), Map.of(), Instant.now()));
  }

  /**
   * Handles failed second-factor verification.
   *
   * @param exception verification failure
   * @return bad-request response
   */
  @ExceptionHandler(MfaVerificationException.class)
  public ResponseEntity<ApiError> handleMfaVerification(MfaVerificationException exception) {
    return ResponseEntity.badRequest()
        .contentType(MediaType.APPLICATION_JSON)
        .body(
            new ApiError(
                "MFA_VERIFICATION_FAILED",
                exception.getMessage(),
                Map.of(),
                Instant.now()));
  }

  /**
   * Handles request-body validation failures.
   *
   * @param exception validation failure
   * @return error response with field messages
   */
  @ExceptionHandler(MethodArgumentNotValidException.class)
  public ResponseEntity<ApiError> handleValidation(MethodArgumentNotValidException exception) {
    Map<String, String> fields = new LinkedHashMap<>();
    exception
        .getBindingResult()
        .getFieldErrors()
        .forEach(
            error ->
                fields.putIfAbsent(
                    error.getField(),
                    error.getDefaultMessage() == null ? "无效的值" : error.getDefaultMessage()));
    String message = fields.isEmpty() ? "请求参数校验失败" : fields.values().iterator().next();
    return ResponseEntity.badRequest()
        .contentType(MediaType.APPLICATION_JSON)
        .body(new ApiError("VALIDATION_FAILED", message, fields, Instant.now()));
  }

  /**
   * Handles unique-constraint races that bypass the service checks.
   *
   * @param exception persistence conflict
   * @return conflict response
   */
  @ExceptionHandler(DataIntegrityViolationException.class)
  public ResponseEntity<ApiError> handleConflict(DataIntegrityViolationException exception) {
    return ResponseEntity.status(HttpStatus.CONFLICT)
        .contentType(MediaType.APPLICATION_JSON)
        .body(
            new ApiError(
                "CONFLICT", "用户名或实例绑定已存在", Map.of(), Instant.now()));
  }

  /**
   * Handles malformed JSON bodies.
   *
   * @param exception unreadable body
   * @return bad-request response
   */
  @ExceptionHandler(HttpMessageNotReadableException.class)
  public ResponseEntity<ApiError> handleUnreadable(HttpMessageNotReadableException exception) {
    return ResponseEntity.badRequest()
        .contentType(MediaType.APPLICATION_JSON)
        .body(new ApiError("INVALID_BODY", "请求体格式不正确", Map.of(), Instant.now()));
  }

  /**
   * Handles path or query parameters of the wrong type.
   *
   * @param exception parameter conversion failure
   * @return bad-request response
   */
  @ExceptionHandler(MethodArgumentTypeMismatchException.class)
  public ResponseEntity<ApiError> handleTypeMismatch(MethodArgumentTypeMismatchException exception) {
    return ResponseEntity.badRequest()
        .contentType(MediaType.APPLICATION_JSON)
        .body(new ApiError("INVALID_PARAMETER", "请求参数格式不正确", Map.of(), Instant.now()));
  }
}
