package com.smartathlete.backend.auth;

import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;

public interface AppUserRepository extends JpaRepository<AppUser, Long> {
    Optional<AppUser> findByEmailIgnoreCase(String email);
    @org.springframework.data.jpa.repository.Query("""
            select u from AppUser u where u.role = :role and u.coachId = :coachId
            and (:enabled is null or u.enabled = :enabled)
            """)
    org.springframework.data.domain.Page<AppUser> findAssignedAthletes(
            Role role, Long coachId, Boolean enabled, org.springframework.data.domain.Pageable pageable);
}
