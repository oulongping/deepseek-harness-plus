package com.dsh.auth.enterprise;

import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

/** Persistence for administrator-defined roles. */
public interface EnterpriseRoleRepository extends JpaRepository<EnterpriseRole, UUID> {

  /**
   * Finds one role by its assignment name.
   * @param name role name.
   * @return the matching role, when defined.
   */
  Optional<EnterpriseRole> findByName(String name);

  /**
   * Whether a role with this name exists.
   * @param name role name.
   * @return whether the name is taken.
   */
  boolean existsByName(String name);
}
