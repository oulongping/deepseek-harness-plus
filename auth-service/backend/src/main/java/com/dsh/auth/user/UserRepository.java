package com.dsh.auth.user;

import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;

/** Persistence for local accounts. */
public interface UserRepository extends JpaRepository<User, UUID> {

  /**
   * Finds an account by its normalized sign-in name.
   *
   * @param username lower-case username
   * @return the account when present
   */
  Optional<User> findByUsername(String username);

  /**
   * Finds an account by email address, case-insensitively.
   *
   * @param email email address
   * @return the first matching account
   */
  Optional<User> findFirstByEmailIgnoreCase(String email);

  /**
   * Reports whether a normalized sign-in name is taken.
   *
   * @param username lower-case username
   * @return {@code true} when the name exists
   */
  boolean existsByUsername(String username);

  /**
   * Reports whether an instance binding is taken.
   *
   * @param dshInstance instance identifier
   * @return {@code true} when another account already binds it
   */
  boolean existsByDshInstance(String dshInstance);

  /**
   * Reports whether an instance binding is taken by a different account.
   *
   * @param dshInstance instance identifier
   * @param id account to exclude
   * @return {@code true} when another account binds the instance
   */
  boolean existsByDshInstanceAndIdNot(String dshInstance, UUID id);

  /**
   * Searches by username or display name, case-insensitively.
   *
   * @param username username fragment
   * @param displayName display-name fragment
   * @param pageable page request
   * @return matching accounts
   */
  Page<User> findByUsernameContainingIgnoreCaseOrDisplayNameContainingIgnoreCase(
      String username, String displayName, Pageable pageable);

  /**
   * Lists accounts that are bound to a DSH instance.
   *
   * @return bound accounts ordered by username
   */
  List<User> findAllByDshInstanceIsNotNullOrderByUsernameAsc();

  /**
   * Counts accounts in one status.
   *
   * @param status account status
   * @return matching account count
   */
  long countByStatus(UserStatus status);

  /**
   * Lists every account by sign-in name.
   *
   * @return accounts ordered by username
   */
  List<User> findAllByOrderByUsernameAsc();
}
