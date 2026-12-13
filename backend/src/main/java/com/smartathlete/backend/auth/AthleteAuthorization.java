package com.smartathlete.backend.auth;

import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

/** Reusable service boundary for future Athlete, session, measurement and alert operations. */
@Service
public class AthleteAuthorization {
    private final AppUserRepository users;
    public AthleteAuthorization(AppUserRepository users) { this.users = users; }

    @PreAuthorize("hasAnyRole('COACH', 'ATHLETE')")
    public void requireAccess(long athleteId) { check(athleteId); }

    @PreAuthorize("hasRole('COACH')")
    public void requireCoachAccess(long athleteId) { check(athleteId); }

    private void check(long athleteId) {
        AccountPrincipal caller = (AccountPrincipal) SecurityContextHolder.getContext().getAuthentication().getPrincipal();
        requireAccess(caller, athleteId);
    }

    public void requireAccess(AccountPrincipal caller, long athleteId) {
        AppUser athlete = users.findById(athleteId).filter(user -> user.getRole() == Role.ATHLETE)
                .orElseThrow(this::notFound);
        boolean allowed = caller.role() == Role.COACH ? caller.id().equals(athlete.getCoachId()) : caller.id().equals(athlete.getId());
        if (!allowed) throw notFound();
    }

    private ResponseStatusException notFound() { return new ResponseStatusException(HttpStatus.NOT_FOUND); }
}
