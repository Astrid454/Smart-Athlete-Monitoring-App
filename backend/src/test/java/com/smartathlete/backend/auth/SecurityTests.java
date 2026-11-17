package com.smartathlete.backend.auth;

import java.time.Instant;
import java.util.*;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.oauth2.jwt.*;
import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.http.MediaType;
import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@WebMvcTest(AuthController.class)
@Import({SecurityConfig.class, AuthService.class, AthleteAuthorization.class, ApiErrors.class})
class SecurityTests {
    @Autowired MockMvc mvc;
    @Autowired PasswordEncoder passwords;
    @Autowired JwtEncoder encoder;
    @Autowired JwtDecoder decoder;
    @Autowired JwtSettings settings;
    @Autowired AthleteAuthorization authorization;
    @MockitoBean AppUserRepository users;
    AppUser coach;
    AppUser athlete;
    String hash;

    @BeforeEach
    void fixtures() {
        hash = passwords.encode("fixture-password");
        coach = user(1L, Role.COACH, null);
        athlete = user(2L, Role.ATHLETE, 1L);
        when(users.findById(1L)).thenReturn(Optional.of(coach));
        when(users.findById(2L)).thenReturn(Optional.of(athlete));
        when(users.findById(3L)).thenReturn(Optional.of(user(3L, Role.ATHLETE, 4L)));
        when(users.findByEmailIgnoreCase("coach@example.test")).thenReturn(Optional.of(coach));
        when(users.findByEmailIgnoreCase("athlete@example.test")).thenReturn(Optional.of(athlete));
    }

    @AfterEach void clearContext() { SecurityContextHolder.clearContext(); }

    AppUser user(Long id, Role role, Long coachId) {
        AppUser user = new AppUser();
        ReflectionTestUtils.setField(user, "id", id);
        ReflectionTestUtils.setField(user, "role", role);
        ReflectionTestUtils.setField(user, "coachId", coachId);
        ReflectionTestUtils.setField(user, "enabled", true);
        ReflectionTestUtils.setField(user, "email", role.name().toLowerCase(Locale.ROOT) + "@example.test");
        ReflectionTestUtils.setField(user, "fullName", "Test Account");
        ReflectionTestUtils.setField(user, "passwordHash", hash);
        return user;
    }

    String token(String subject, Instant issued, Instant expires, String issuer, String audience) {
        return encoder.encode(JwtEncoderParameters.from(JwsHeader.with(MacAlgorithm.HS256).build(),
                JwtClaimsSet.builder().subject(subject).issuedAt(issued).expiresAt(expires)
                        .issuer(issuer).audience(List.of(audience)).build())).getTokenValue();
    }

    String token(String subject) {
        return token(subject, Instant.now(), Instant.now().plusSeconds(300), settings.issuer(), settings.audience());
    }

    @Test void bothRolesCanLoginAndReceiveConfiguredExpiryWithoutHashes() throws Exception {
        for (String role : List.of("coach", "athlete")) {
            mvc.perform(post("/api/auth/login").contentType(MediaType.APPLICATION_JSON)
                    .content("{\"email\":\"" + role + "@example.test\",\"password\":\"fixture-password\"}"))
                    .andExpect(status().isOk()).andExpect(jsonPath("$.tokenType").value("Bearer"))
                    .andExpect(jsonPath("$.expiresIn").value(300)).andExpect(jsonPath("$.accessToken").isString())
                    .andExpect(jsonPath("$.user.passwordHash").doesNotExist())
                    .andExpect(header().string("Cache-Control", "no-store"));
        }
    }

    @Test void invalidLoginsHaveEquivalentResponses() throws Exception {
        for (String email : List.of("coach@example.test", "unknown@example.test")) {
            mvc.perform(post("/api/auth/login").contentType(MediaType.APPLICATION_JSON)
                    .content("{\"email\":\"" + email + "\",\"password\":\"incorrect\"}"))
                    .andExpect(status().isUnauthorized()).andExpect(jsonPath("$.message").value("Authentication failed"));
        }
        ReflectionTestUtils.setField(coach, "enabled", false);
        mvc.perform(post("/api/auth/login").contentType(MediaType.APPLICATION_JSON)
                .content("{\"email\":\"coach@example.test\",\"password\":\"fixture-password\"}"))
                .andExpect(status().isUnauthorized()).andExpect(jsonPath("$.message").value("Authentication failed"));
    }

    @Test void authenticatedMeUsesCurrentAccountAndRejectsDisabledOrDeletedAccounts() throws Exception {
        String token = token("1");
        mvc.perform(get("/api/auth/me").header("Authorization", "Bearer " + token))
                .andExpect(status().isOk()).andExpect(jsonPath("$.role").value("COACH"))
                .andExpect(jsonPath("$.passwordHash").doesNotExist()).andExpect(cookie().doesNotExist("JSESSIONID"));
        ReflectionTestUtils.setField(coach, "enabled", false);
        mvc.perform(get("/api/auth/me").header("Authorization", "Bearer " + token)).andExpect(status().isUnauthorized());
        when(users.findById(1L)).thenReturn(Optional.empty());
        mvc.perform(get("/api/auth/me").header("Authorization", "Bearer " + token)).andExpect(status().isUnauthorized());
    }

    @Test void malformedExpiredTamperedAndInvalidClaimsAreRejected() throws Exception {
        Instant now = Instant.now();
        String valid = token("1");
        for (String invalid : List.of("garbage", valid.substring(0, valid.lastIndexOf('.') + 1) + "AAAA",
                token("1", now.minusSeconds(600), now.minusSeconds(120), settings.issuer(), settings.audience()),
                token("1", now, now.plusSeconds(60), "wrong", settings.audience()),
                token("1", now, now.plusSeconds(60), settings.issuer(), "wrong"), token("not-an-id"),
                token("99999999999999999999999999"))) {
            mvc.perform(get("/api/auth/me").header("Authorization", "Bearer " + invalid)).andExpect(status().isUnauthorized());
        }
        mvc.perform(get("/api/auth/me")).andExpect(status().isUnauthorized());
        mvc.perform(get("/api/auth/me").header("Authorization", "Basic YTpi")).andExpect(status().isUnauthorized());
    }

    @Test void ownershipAndCoachOnlyRulesApplyToDirectServiceCalls() {
        authenticate(coach);
        authorization.requireAccess(2L);
        authorization.requireCoachAccess(2L);
        assertThatThrownBy(() -> authorization.requireAccess(3L)).isInstanceOf(org.springframework.web.server.ResponseStatusException.class);
        assertThatThrownBy(() -> authorization.requireAccess(999L)).isInstanceOf(org.springframework.web.server.ResponseStatusException.class);
        assertThatThrownBy(() -> authorization.requireAccess(1L)).isInstanceOf(org.springframework.web.server.ResponseStatusException.class);
        authenticate(athlete);
        authorization.requireAccess(2L);
        assertThatThrownBy(() -> authorization.requireAccess(3L)).isInstanceOf(org.springframework.web.server.ResponseStatusException.class);
        assertThatThrownBy(() -> authorization.requireCoachAccess(2L)).isInstanceOf(org.springframework.security.access.AccessDeniedException.class);
        SecurityContextHolder.clearContext();
        assertThatThrownBy(() -> authorization.requireAccess(2L)).isInstanceOf(org.springframework.security.core.AuthenticationException.class);
    }

    void authenticate(AppUser user) {
        SecurityContextHolder.getContext().setAuthentication(UsernamePasswordAuthenticationToken.authenticated(
                AccountPrincipal.from(user), null, List.of(new SimpleGrantedAuthority("ROLE_" + user.getRole()))));
    }

    @Test void hashingValidationCorsAndPublicSurface() throws Exception {
        assertThat(passwords.encode("fixture-password")).isNotEqualTo(hash);
        assertThat(passwords.matches("fixture-password", hash)).isTrue();
        assertThat(passwords.matches("wrong", hash)).isFalse();
        mvc.perform(post("/api/auth/login").contentType(MediaType.APPLICATION_JSON).content("{}"))
                .andExpect(status().isBadRequest());
        mvc.perform(post("/api/auth/login").contentType(MediaType.APPLICATION_JSON)
                .content("{\"email\":\"coach@example.test\",\"password\":\"" + "é".repeat(40) + "\"}"))
                .andExpect(status().isUnauthorized());
        mvc.perform(post("/api/auth/register")).andExpect(status().isUnauthorized());
        mvc.perform(options("/api/auth/me").header("Origin", "http://localhost:4200")
                .header("Access-Control-Request-Method", "GET").header("Access-Control-Request-Headers", "Authorization"))
                .andExpect(status().isOk()).andExpect(header().string("Access-Control-Allow-Origin", "http://localhost:4200"));
        mvc.perform(options("/api/auth/me").header("Origin", "https://untrusted.test")
                .header("Access-Control-Request-Method", "GET")).andExpect(status().isForbidden());
    }
}
