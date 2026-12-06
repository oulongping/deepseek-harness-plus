package com.dsh.auth.enterprise;

import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;

/** Persistence for JSON enterprise policy documents. */
public interface EnterpriseSettingRepository extends JpaRepository<EnterpriseSetting, String> {

  /**
   * Finds a policy document.
   *
   * @param settingKey section key
   * @return the stored document when present
   */
  Optional<EnterpriseSetting> findBySettingKey(String settingKey);
}
