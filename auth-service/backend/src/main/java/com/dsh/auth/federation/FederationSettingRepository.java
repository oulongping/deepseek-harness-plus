package com.dsh.auth.federation;

import org.springframework.data.jpa.repository.JpaRepository;

/** Persistence for the database federation settings override. */
public interface FederationSettingRepository extends JpaRepository<FederationSetting, Integer> {}
