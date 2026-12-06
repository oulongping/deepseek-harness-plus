package com.dsh.auth.enterprise;

import org.springframework.data.jpa.repository.JpaRepository;

/** Persistence of upstream provider credentials used by the server-side LLM gateway. */
public interface ProviderCredentialRepository extends JpaRepository<ProviderCredential, String> {}
