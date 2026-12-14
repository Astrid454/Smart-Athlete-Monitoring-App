package com.smartathlete.backend.athletes;

import com.smartathlete.backend.training.TrainingSessionRepository;

import com.smartathlete.backend.auth.*;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;
import org.springframework.context.annotation.Configuration;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.crypto.password.PasswordEncoder;
import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;

class ThresholdSettingsTests {
    @Configuration(proxyBeanMethods = false)
    @EnableConfigurationProperties(ThresholdSettings.class)
    static class Config {}

    @Test void defaultsAndOverridesAreBoundAndInvalidRangesFailStartup() {
        var context = new ApplicationContextRunner().withUserConfiguration(Config.class);
        context.run(c -> assertThat(c.getBean(ThresholdSettings.class)).isEqualTo(new ThresholdSettings(40, 220)));
        context.withPropertyValues("sam.athletes.threshold.min=60", "sam.athletes.threshold.max=200")
                .run(c -> assertThat(c.getBean(ThresholdSettings.class)).isEqualTo(new ThresholdSettings(60, 200)));
        for (String values : List.of("0,220", "220,40", "40,32768")) {
            String[] range = values.split(",");
            context.withPropertyValues("sam.athletes.threshold.min=" + range[0], "sam.athletes.threshold.max=" + range[1])
                    .run(c -> assertThat(c).hasFailed());
        }
    }

    @Test void configuredRangeControlsBothCreateAndUpdate() {
        var users = mock(AppUserRepository.class);
        var passwords = mock(PasswordEncoder.class);
        var authorization = mock(AthleteAuthorization.class);
        var service = new AthleteService(users, authorization, passwords, new ThresholdSettings(60, 200), mock(UserLock.class),
                mock(TrainingSessionRepository.class));
        var athlete = AppUser.athlete("athlete@example.test", "hash", "Athlete", 1L, (short) 170);
        when(users.findById(3L)).thenReturn(java.util.Optional.of(athlete));
        when(users.saveAndFlush(any(AppUser.class))).thenAnswer(call -> call.getArgument(0));
        when(passwords.encode(anyString())).thenReturn("hash");
        SecurityContextHolder.getContext().setAuthentication(UsernamePasswordAuthenticationToken.authenticated(
                new AccountPrincipal(1L, "coach@example.test", "Coach", Role.COACH), null, List.of()));
        try {
            for (int value : List.of(40, 59, 201, 220)) {
                assertThatThrownBy(() -> service.create(new AthleteDtos.CreateRequest("new@example.test", "fixture-password", "Athlete", value)))
                        .isInstanceOf(org.springframework.web.server.ResponseStatusException.class);
                assertThatThrownBy(() -> service.update(3L, new AthleteDtos.UpdateRequest("athlete@example.test", "Athlete", value)))
                        .isInstanceOf(org.springframework.web.server.ResponseStatusException.class);
            }
            assertThat(service.create(new AthleteDtos.CreateRequest("new@example.test", "fixture-password", "Athlete", 60)).heartRateThresholdBpm())
                    .isEqualTo((short) 60);
            assertThat(service.update(3L, new AthleteDtos.UpdateRequest("athlete@example.test", "Athlete", 200)).heartRateThresholdBpm())
                    .isEqualTo((short) 200);
        } finally { SecurityContextHolder.clearContext(); }
    }

    @Test void duplicateEmailConstraintIsTranslatedWhenPrecheckMissesConcurrentInsert() {
        var users = mock(AppUserRepository.class);
        var passwords = mock(PasswordEncoder.class);
        var service = new AthleteService(users, mock(AthleteAuthorization.class), passwords, new ThresholdSettings(40, 220), mock(UserLock.class),
                mock(TrainingSessionRepository.class));
        var constraint = mock(org.hibernate.exception.ConstraintViolationException.class);
        when(constraint.getConstraintName()).thenReturn("uq_app_user_email_lower");
        when(users.saveAndFlush(any(AppUser.class)))
                .thenThrow(new org.springframework.dao.DataIntegrityViolationException("duplicate", constraint));
        SecurityContextHolder.getContext().setAuthentication(UsernamePasswordAuthenticationToken.authenticated(
                new AccountPrincipal(1L, "coach@example.test", "Coach", Role.COACH), null, List.of()));
        try {
            assertThatThrownBy(() -> service.create(new AthleteDtos.CreateRequest("new@example.test", "fixture-password", "Athlete", 170)))
                    .isInstanceOf(DuplicateEmailException.class);
        } finally { SecurityContextHolder.clearContext(); }
    }
}
