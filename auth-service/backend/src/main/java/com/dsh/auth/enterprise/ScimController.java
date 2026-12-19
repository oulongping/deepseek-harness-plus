package com.dsh.auth.enterprise;

import com.dsh.auth.security.AuthorizationRevocationService;
import com.dsh.auth.user.User;
import com.dsh.auth.user.UserRepository;
import com.dsh.auth.user.UserStatus;
import com.dsh.auth.web.ApiException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * SCIM 2.0 directory endpoints for the enterprise identity provider. Every request must carry the
 * bearer token the console issues under Organization; tokens are compared against a stored hash.
 */
@RestController
@RequestMapping("/scim/v2")
public class ScimController {

  private static final String USER_SCHEMA = "urn:ietf:params:scim:schemas:core:2.0:User";
  private static final String GROUP_SCHEMA = "urn:ietf:params:scim:schemas:core:2.0:Group";
  private static final String LIST_SCHEMA = "urn:ietf:params:scim:api:messages:2.0:ListResponse";
  private static final String ERROR_SCHEMA = "urn:ietf:params:scim:api:messages:2.0:Error";
  private static final String ENTERPRISE_SCHEMA =
      "urn:ietf:params:scim:schemas:extension:enterprise:2.0:User";

  private final ScimService scim;
  private final UserRepository users;
  private final ObjectMapper objectMapper;
  private final PasswordEncoder passwordEncoder;
  private final LicenseService licenseService;
  private final AuthorizationRevocationService revocations;

  /**
   * Creates the controller.
   *
   * @param scim token verification and sync tracking
   * @param users account persistence
   * @param objectMapper JSON mapper
   * @param passwordEncoder local password encoder for generated credentials
   * @param licenseService seat check for provisioned accounts
   * @param revocations session revocation when the directory disables an account
   */
  public ScimController(
      ScimService scim,
      UserRepository users,
      ObjectMapper objectMapper,
      PasswordEncoder passwordEncoder,
      LicenseService licenseService,
      AuthorizationRevocationService revocations) {
    this.scim = scim;
    this.users = users;
    this.objectMapper = objectMapper;
    this.passwordEncoder = passwordEncoder;
    this.licenseService = licenseService;
    this.revocations = revocations;
  }

  /**
   * Advertises the supported SCIM features.
   *
   * @param authorization SCIM bearer token
   * @return service-provider configuration
   */
  @GetMapping("/ServiceProviderConfig")
  public Map<String, Object> serviceProviderConfig(
      @RequestHeader(value = "Authorization", required = false) String authorization) {
    scim.requireAuthorized(authorization);
    return Map.of(
        "schemas", List.of("urn:ietf:params:scim:schemas:core:2.0:ServiceProviderConfig"),
        "patch", Map.of("supported", true),
        "bulk", Map.of("supported", false, "maxOperations", 0, "maxPayloadSize", 0),
        "filter", Map.of("supported", true, "maxResults", 200),
        "changePassword", Map.of("supported", false),
        "sort", Map.of("supported", false),
        "etag", Map.of("supported", false),
        "authenticationSchemes",
        List.of(
            Map.of(
                "type", "oauthbearertoken",
                "name", "OAuth Bearer Token",
                "description", "Enterprise SCIM bearer token",
                "primary", true)));
  }

  /**
   * Lists or filters accounts.
   *
   * @param authorization SCIM bearer token
   * @param filter optional {@code userName eq "..."} or {@code externalId eq "..."}
   * @param startIndex one-based first result
   * @param count maximum results
   * @return SCIM list response
   */
  @GetMapping("/Users")
  public Map<String, Object> listUsers(
      @RequestHeader(value = "Authorization", required = false) String authorization,
      @RequestParam(required = false) String filter,
      @RequestParam(defaultValue = "1") int startIndex,
      @RequestParam(defaultValue = "100") int count) {
    scim.requireAuthorized(authorization);
    List<User> matching = users.findAllByOrderByUsernameAsc();
    String needle = filterValue(filter);
    if (needle != null) {
      String lower = needle.toLowerCase(Locale.ROOT);
      matching = matching.stream().filter(user -> user.getUsername().equals(lower)).toList();
    }
    int start = Math.max(0, startIndex - 1);
    int size = Math.min(Math.max(0, count), 200);
    List<Map<String, Object>> resources =
        matching.stream().skip(start).limit(size).map(ScimController::userResource).toList();
    Map<String, Object> answer = new LinkedHashMap<>();
    answer.put("schemas", List.of(LIST_SCHEMA));
    answer.put("totalResults", matching.size());
    answer.put("startIndex", start + 1);
    answer.put("itemsPerPage", resources.size());
    answer.put("Resources", resources);
    return answer;
  }

  /**
   * Reads one account.
   *
   * @param authorization SCIM bearer token
   * @param id account UUID
   * @return SCIM user resource
   */
  @GetMapping("/Users/{id}")
  public Map<String, Object> getUser(
      @RequestHeader(value = "Authorization", required = false) String authorization,
      @PathVariable UUID id) {
    scim.requireAuthorized(authorization);
    return userResource(requireUser(id));
  }

  /**
   * Creates one account from the identity provider.
   *
   * @param authorization SCIM bearer token
   * @param body SCIM user resource
   * @return the created resource
   */
  @PostMapping("/Users")
  public ResponseEntity<Map<String, Object>> createUser(
      @RequestHeader(value = "Authorization", required = false) String authorization,
      @RequestBody JsonNode body) {
    scim.requireAuthorized(authorization);
    String username = text(body.path("userName"));
    if (username == null || username.isBlank()) {
      return scimError(HttpStatus.BAD_REQUEST, "userName is required");
    }
    String normalized = username.trim().toLowerCase(Locale.ROOT);
    if (users.findByUsername(normalized).isPresent()) {
      return scimError(HttpStatus.CONFLICT, "userName already exists");
    }
    boolean enabled = active(body);
    if (enabled) {
      try {
        licenseService.assertSeatAvailable();
      } catch (ApiException failure) {
        return scimError(HttpStatus.FORBIDDEN, failure.getMessage());
      }
    }
    User user = new User();
    user.setUsername(normalized);
    String password = text(body.path("password"));
    user.setPasswordHash(
        passwordEncoder.encode(
            password == null || password.isBlank()
                ? UUID.randomUUID().toString()
                : password));
    user.setDisplayName(displayName(body, normalized));
    user.setEmail(email(body));
    user.setStatus(enabled ? UserStatus.ACTIVE : UserStatus.DISABLED);
    user.setClientAuthorized(true);
    Set<String> roles = new LinkedHashSet<>();
    roles.add("USER");
    user.setRoles(roles);
    user.setDepartment(department(body));
    user.setTeam(team(body));
    User saved = users.save(user);
    scim.markSync("Users", "create");
    return ResponseEntity.status(HttpStatus.CREATED).body(userResource(saved));
  }

  /**
   * Replaces the directory-owned fields of one account.
   *
   * @param authorization SCIM bearer token
   * @param id account UUID
   * @param body SCIM user resource
   * @return the updated resource
   */
  @PutMapping("/Users/{id}")
  public Map<String, Object> replaceUser(
      @RequestHeader(value = "Authorization", required = false) String authorization,
      @PathVariable UUID id,
      @RequestBody JsonNode body) {
    scim.requireAuthorized(authorization);
    User user = requireUser(id);
    UserStatus previousStatus = user.getStatus();
    String username = text(body.path("userName"));
    if (username != null && !username.isBlank()) {
      String normalized = username.trim().toLowerCase(Locale.ROOT);
      users
          .findByUsername(normalized)
          .filter(existing -> !existing.getId().equals(id))
          .ifPresent(
              existing -> {
                throw new org.springframework.web.server.ResponseStatusException(
                    HttpStatus.CONFLICT, "userName already exists");
              });
      user.setUsername(normalized);
    }
    if (body.has("displayName") || body.has("name")) {
      user.setDisplayName(displayName(body, user.getUsername()));
    }
    if (body.has("emails")) {
      user.setEmail(email(body));
    }
    if (body.has("active")) {
      user.setStatus(active(body) ? UserStatus.ACTIVE : UserStatus.DISABLED);
    }
    if (body.has("department") || body.has(ENTERPRISE_SCHEMA)) {
      user.setDepartment(department(body));
    }
    if (body.has("team")) {
      user.setTeam(team(body));
    }
    assertSeatForActivation(previousStatus, user);
    User saved = users.save(user);
    if (saved.getStatus() == UserStatus.DISABLED) {
      revocations.revokeAllForUser(saved.getId());
    }
    scim.markSync("Users", "replace");
    return userResource(saved);
  }

  /**
   * Applies the active and directory fields an identity provider usually patches.
   *
   * @param authorization SCIM bearer token
   * @param id account UUID
   * @param body SCIM patch request
   * @return the updated resource
   */
  @PatchMapping("/Users/{id}")
  public Map<String, Object> patchUser(
      @RequestHeader(value = "Authorization", required = false) String authorization,
      @PathVariable UUID id,
      @RequestBody JsonNode body) {
    scim.requireAuthorized(authorization);
    User user = requireUser(id);
    UserStatus previousStatus = user.getStatus();
    for (JsonNode operation : body.path("Operations")) {
      String path = text(operation.path("path"));
      JsonNode value = operation.path("value");
      if ("active".equalsIgnoreCase(path) || value.isBoolean()) {
        user.setStatus(value.asBoolean() ? UserStatus.ACTIVE : UserStatus.DISABLED);
      } else if ("displayName".equalsIgnoreCase(path) || "name.formatted".equalsIgnoreCase(path)) {
        user.setDisplayName(value.asText(user.getDisplayName()));
      } else if ("externalId".equalsIgnoreCase(path)) {
        // The local account has no external-id column; the value is echoed by the list response only.
        continue;
      } else if (path != null && path.startsWith("name.") && value.isTextual()) {
        user.setDisplayName(value.asText(user.getDisplayName()));
      }
    }
    assertSeatForActivation(previousStatus, user);
    User saved = users.save(user);
    if (saved.getStatus() == UserStatus.DISABLED) {
      revocations.revokeAllForUser(saved.getId());
    }
    scim.markSync("Users", "patch");
    return userResource(saved);
  }

  /**
   * Deprovisions one account by disabling it, preserving its history and audit trail.
   *
   * @param authorization SCIM bearer token
   * @param id account UUID
   * @return no content
   */
  @DeleteMapping("/Users/{id}")
  public ResponseEntity<Void> deleteUser(
      @RequestHeader(value = "Authorization", required = false) String authorization,
      @PathVariable UUID id) {
    scim.requireAuthorized(authorization);
    User user = requireUser(id);
    user.setStatus(UserStatus.DISABLED);
    users.save(user);
    revocations.revokeAllForUser(user.getId());
    scim.markSync("Users", "disable");
    return ResponseEntity.noContent().build();
  }

  /**
   * Lists departments as SCIM groups.
   *
   * @param authorization SCIM bearer token
   * @return SCIM list response
   */
  @GetMapping("/Groups")
  public Map<String, Object> listGroups(
      @RequestHeader(value = "Authorization", required = false) String authorization) {
    scim.requireAuthorized(authorization);
    Map<String, List<User>> groups = groups();
    List<Map<String, Object>> resources =
        groups.entrySet().stream()
            .map(entry -> groupResource(entry.getKey(), entry.getValue()))
            .toList();
    Map<String, Object> answer = new LinkedHashMap<>();
    answer.put("schemas", List.of(LIST_SCHEMA));
    answer.put("totalResults", resources.size());
    answer.put("startIndex", 1);
    answer.put("itemsPerPage", resources.size());
    answer.put("Resources", resources);
    return answer;
  }

  /**
   * Reads one department group.
   *
   * @param authorization SCIM bearer token
   * @param id URL-encoded department name
   * @return SCIM group resource
   */
  @GetMapping("/Groups/{id}")
  public Map<String, Object> getGroup(
      @RequestHeader(value = "Authorization", required = false) String authorization,
      @PathVariable String id) {
    scim.requireAuthorized(authorization);
    List<User> members = groups().getOrDefault(id, List.of());
    return groupResource(id, members);
  }

  /**
   * Applies member additions and removals to one department.
   *
   * @param authorization SCIM bearer token
   * @param id URL-encoded department name
   * @param body SCIM patch request
   * @return the updated group
   */
  @PatchMapping("/Groups/{id}")
  public Map<String, Object> patchGroup(
      @RequestHeader(value = "Authorization", required = false) String authorization,
      @PathVariable String id,
      @RequestBody JsonNode body) {
    scim.requireAuthorized(authorization);
    for (JsonNode operation : body.path("Operations")) {
      String op = text(operation.path("op"));
      if (!"add".equalsIgnoreCase(op) && !"remove".equalsIgnoreCase(op)) {
        continue;
      }
      JsonNode members = operation.path("value");
      if (members.isObject()) {
        members = members.path("members");
      }
      for (JsonNode member : members) {
        String value = text(member.isTextual() ? member : member.path("value"));
        if (value == null) {
          continue;
        }
        try {
          User user = requireUser(UUID.fromString(value));
          user.setDepartment("remove".equalsIgnoreCase(op) ? null : id);
          users.save(user);
        } catch (IllegalArgumentException malformed) {
          // A member id must be the account UUID this directory issued; others change nothing.
        }
      }
    }
    scim.markSync("Groups", "patch");
    return groupResource(id, groups().getOrDefault(id, List.of()));
  }

  /**
   * Creates or replaces one department group.
   *
   * @param authorization SCIM bearer token
   * @param body SCIM group resource
   * @return the created group
   */
  @PostMapping("/Groups")
  public ResponseEntity<Map<String, Object>> createGroup(
      @RequestHeader(value = "Authorization", required = false) String authorization,
      @RequestBody JsonNode body) {
    scim.requireAuthorized(authorization);
    String name = text(body.path("displayName"));
    if (name == null || name.isBlank()) {
      return scimError(HttpStatus.BAD_REQUEST, "displayName is required");
    }
    String department = name.trim();
    for (JsonNode member : body.path("members")) {
      String value = text(member.path("value"));
      if (value == null) {
        continue;
      }
      try {
        User user = requireUser(UUID.fromString(value));
        user.setDepartment(department);
        users.save(user);
      } catch (IllegalArgumentException malformed) {
        // Ignore member ids that are not account UUIDs.
      }
    }
    scim.markSync("Groups", "create");
    return ResponseEntity.status(HttpStatus.CREATED)
        .body(groupResource(department, groups().getOrDefault(department, List.of())));
  }

  /**
   * Clears one department from its members.
   *
   * @param authorization SCIM bearer token
   * @param id URL-encoded department name
   * @return no content
   */
  @DeleteMapping("/Groups/{id}")
  public ResponseEntity<Void> deleteGroup(
      @RequestHeader(value = "Authorization", required = false) String authorization,
      @PathVariable String id) {
    scim.requireAuthorized(authorization);
    for (User user : groups().getOrDefault(id, List.of())) {
      user.setDepartment(null);
      users.save(user);
    }
    scim.markSync("Groups", "delete");
    return ResponseEntity.noContent().build();
  }

  private User requireUser(UUID id) {
    return users
        .findById(id)
        .orElseThrow(
            () ->
                new org.springframework.web.server.ResponseStatusException(
                    HttpStatus.NOT_FOUND, "user not found"));
  }

  private void assertSeatForActivation(UserStatus previousStatus, User user) {
    if (previousStatus == UserStatus.ACTIVE || user.getStatus() != UserStatus.ACTIVE) {
      return;
    }
    try {
      licenseService.assertSeatAvailable();
    } catch (ApiException failure) {
      throw new org.springframework.web.server.ResponseStatusException(
          HttpStatus.FORBIDDEN, failure.getMessage(), failure);
    }
  }

  private static String filterValue(String filter) {
    if (filter == null || filter.isBlank()) {
      return null;
    }
    java.util.regex.Matcher matcher =
        java.util.regex.Pattern.compile(
                "(?i)^\\s*(?:userName|externalId)\\s+eq\\s+\"([^\"]*)\"\\s*$")
            .matcher(filter);
    return matcher.matches() ? matcher.group(1) : null;
  }

  private static String text(JsonNode node) {
    return node.isTextual() ? node.asText() : null;
  }

  private static boolean active(JsonNode body) {
    return !body.has("active") || body.path("active").asBoolean(true);
  }

  private static String displayName(JsonNode body, String fallback) {
    String display = text(body.path("displayName"));
    if (display != null && !display.isBlank()) {
      return display;
    }
    JsonNode name = body.path("name");
    String given = text(name.path("givenName"));
    String family = text(name.path("familyName"));
    String combined =
        ((given == null ? "" : given) + (family == null ? "" : family)).trim();
    return combined.isEmpty() ? fallback : combined;
  }

  private static String email(JsonNode body) {
    JsonNode emails = body.path("emails");
    if (emails.isArray() && !emails.isEmpty()) {
      String value = text(emails.get(0).path("value"));
      if (value != null && !value.isBlank()) {
        return value.trim();
      }
    }
    String value = text(body.path("email"));
    return value == null || value.isBlank() ? null : value.trim();
  }

  private static String department(JsonNode body) {
    JsonNode enterprise = body.path(ENTERPRISE_SCHEMA);
    String value =
        enterprise.isObject()
            ? text(enterprise.path("department"))
            : text(body.path("department"));
    return value == null || value.isBlank() ? null : value.trim();
  }

  private static String team(JsonNode body) {
    String value = text(body.path("team"));
    return value == null || value.isBlank() ? null : value.trim();
  }

  private Map<String, List<User>> groups() {
    Map<String, List<User>> groups = new java.util.TreeMap<>();
    for (User user : users.findAllByOrderByUsernameAsc()) {
      if (user.getDepartment() == null || user.getDepartment().isBlank()) {
        continue;
      }
      groups.computeIfAbsent(user.getDepartment(), key -> new ArrayList<>()).add(user);
    }
    return groups;
  }

  private static Map<String, Object> userResource(User user) {
    Map<String, Object> resource = new LinkedHashMap<>();
    resource.put("schemas", List.of(USER_SCHEMA, ENTERPRISE_SCHEMA));
    resource.put("id", user.getId().toString());
    resource.put("userName", user.getUsername());
    resource.put("displayName", user.getDisplayName());
    Map<String, Object> name = new LinkedHashMap<>();
    name.put("formatted", user.getDisplayName());
    resource.put("name", name);
    if (user.getEmail() != null && !user.getEmail().isBlank()) {
      resource.put("emails", List.of(Map.of("value", user.getEmail(), "primary", true)));
    }
    resource.put("active", user.getStatus() == UserStatus.ACTIVE);
    Map<String, Object> enterprise = new LinkedHashMap<>();
    if (user.getDepartment() != null) {
      enterprise.put("department", user.getDepartment());
    }
    resource.put(ENTERPRISE_SCHEMA, enterprise);
    Map<String, Object> meta = new LinkedHashMap<>();
    meta.put("resourceType", "User");
    meta.put("location", "/scim/v2/Users/" + user.getId());
    meta.put("lastModified", (user.getUpdatedAt() == null ? Instant.now() : user.getUpdatedAt()).toString());
    resource.put("meta", meta);
    return resource;
  }

  private static Map<String, Object> groupResource(String department, List<User> members) {
    Map<String, Object> resource = new LinkedHashMap<>();
    resource.put("schemas", List.of(GROUP_SCHEMA));
    resource.put("id", department);
    resource.put("displayName", department);
    List<Map<String, Object>> rows = new ArrayList<>();
    for (User member : members) {
      Map<String, Object> row = new LinkedHashMap<>();
      row.put("value", member.getId().toString());
      row.put("display", member.getUsername());
      rows.add(row);
    }
    resource.put("members", rows);
    Map<String, Object> meta = new LinkedHashMap<>();
    meta.put("resourceType", "Group");
    meta.put("location", "/scim/v2/Groups/" + department);
    resource.put("meta", meta);
    return resource;
  }

  private static ResponseEntity<Map<String, Object>> scimError(HttpStatus status, String detail) {
    Map<String, Object> body = new LinkedHashMap<>();
    body.put("schemas", List.of(ERROR_SCHEMA));
    body.put("detail", detail);
    body.put("status", String.valueOf(status.value()));
    return ResponseEntity.status(status).body(body);
  }
}
