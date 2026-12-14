package com.smartathlete.backend.athletes;

import com.smartathlete.backend.auth.*;
import com.smartathlete.backend.training.TrainingSessionRepository;
import java.util.List;
import jakarta.validation.Valid;
import java.nio.charset.StandardCharsets;
import java.util.Locale;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.data.domain.*;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.server.ResponseStatusException;
import static com.smartathlete.backend.athletes.AthleteDtos.*;

@Service
@Validated
@EnableConfigurationProperties(ThresholdSettings.class)
public class AthleteService {
    private final TrainingSessionRepository sessions;
    private final UserLock userLock;
    private final AppUserRepository users;
    private final AthleteAuthorization authorization;
    private final PasswordEncoder passwords;
    private final ThresholdSettings thresholds;

    public AthleteService(AppUserRepository users, AthleteAuthorization authorization,
                          PasswordEncoder passwords, ThresholdSettings thresholds, UserLock userLock,
                          TrainingSessionRepository sessions) {
        this.sessions = sessions;
        this.users = users;
        this.authorization = authorization;
        this.passwords = passwords;
        this.thresholds = thresholds;
        this.userLock = userLock;
    }

    @Transactional
    @PreAuthorize("hasRole('COACH')")
    public Profile create(@Valid CreateRequest request) {
        short threshold = threshold(request.heartRateThresholdBpm());
        if (request.password().getBytes(StandardCharsets.UTF_8).length > 72) throw badRequest();
        String email = normalizeEmail(request.email());
        checkEmail(email, null);
        AppUser user = AppUser.athlete(email, passwords.encode(request.password()), request.fullName().strip(), caller().id(), threshold);
        return Profile.from(save(user));
    }

    @Transactional(readOnly = true)
    @PreAuthorize("hasRole('COACH')")
    public AthletePage list(int page, int size, Boolean enabled) {
        if (page < 0 || size < 1 || size > 100) throw badRequest();
        Page<AppUser> result = users.findAssignedAthletes(Role.ATHLETE, caller().id(), enabled,
                PageRequest.of(page, size, Sort.by("id").ascending()));
        var profiles = result.map(Profile::from).getContent();
        List<Long> ongoing = profiles.isEmpty() ? List.of()
                : sessions.findOngoingAthleteIds(profiles.stream().map(Profile::id).toList());
        return new AthletePage(profiles, page, size, result.getTotalElements(), result.getTotalPages(), ongoing);
    }

    @Transactional(readOnly = true)
    @PreAuthorize("hasRole('COACH')")
    public Profile get(long id) {
        authorization.requireCoachAccess(id);
        return Profile.from(find(id));
    }

    @Transactional(readOnly = true)
    @PreAuthorize("hasRole('ATHLETE')")
    public Profile self() {
        long id = caller().id();
        authorization.requireAccess(id);
        return Profile.from(find(id));
    }

    @Transactional
    @PreAuthorize("hasRole('COACH')")
    public Profile update(long id, @Valid UpdateRequest request) {
        authorization.requireCoachAccess(id);
        AppUser user = find(id);
        String email = normalizeEmail(request.email());
        short threshold = threshold(request.heartRateThresholdBpm());
        checkEmail(email, id);
        user.updateAthleteProfile(email, request.fullName().strip(), threshold);
        return Profile.from(save(user));
    }

    @Transactional
    @PreAuthorize("hasRole('COACH')")
    public void deactivate(long id) {
        authorization.requireCoachAccess(id);
        userLock.acquire(id).deactivate();
    }

    private AppUser find(long id) {
        return users.findById(id).orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND));
    }

    private void checkEmail(String email, Long currentId) {
        users.findByEmailIgnoreCase(email).filter(user -> !user.getId().equals(currentId))
                .ifPresent(user -> { throw new DuplicateEmailException(); });
    }

    private AppUser save(AppUser user) {
        try { return users.saveAndFlush(user); }
        catch (DataIntegrityViolationException exception) {
            // The unique index is authoritative even when two requests pass the pre-check.
            Throwable cause = exception;
            while (cause != null) {
                if (cause instanceof org.hibernate.exception.ConstraintViolationException violation
                        && "uq_app_user_email_lower".equals(violation.getConstraintName())) {
                    throw new DuplicateEmailException();
                }
                cause = cause.getCause();
            }
            throw exception;
        }
    }

    private short threshold(Integer value) {
        if (value == null || value < thresholds.min() || value > thresholds.max()) throw badRequest();
        return value.shortValue();
    }

    private String normalizeEmail(String email) { return email.strip().toLowerCase(Locale.ROOT); }
    private AccountPrincipal caller() {
        return (AccountPrincipal) SecurityContextHolder.getContext().getAuthentication().getPrincipal();
    }
    private ResponseStatusException badRequest() { return new ResponseStatusException(HttpStatus.BAD_REQUEST); }
}
