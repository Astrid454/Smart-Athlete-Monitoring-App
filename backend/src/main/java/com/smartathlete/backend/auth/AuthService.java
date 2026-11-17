package com.smartathlete.backend.auth;

import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.List;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.security.oauth2.jwt.*;
import org.springframework.stereotype.Service;

@Service
public class AuthService {
    private final AppUserRepository users;
    private final PasswordEncoder passwords;
    private final JwtEncoder encoder;
    private final JwtSettings settings;
    private final String dummyHash;

    public AuthService(AppUserRepository users, PasswordEncoder passwords, JwtEncoder encoder, JwtSettings settings) {
        this.users = users;
        this.passwords = passwords;
        this.encoder = encoder;
        this.settings = settings;
        this.dummyHash = passwords.encode(java.util.UUID.randomUUID().toString());
    }

    public record LoginResponse(String accessToken, String tokenType, long expiresIn, AccountPrincipal user) {}

    public LoginResponse login(String email, String password) {
        if (password.getBytes(StandardCharsets.UTF_8).length > 72) throw new BadCredentialsException("Invalid credentials");
        AppUser user = users.findByEmailIgnoreCase(email.strip()).orElse(null);
        boolean matches = passwords.matches(password, user == null ? dummyHash : user.getPasswordHash());
        if (!matches || user == null || !user.isEnabled()) throw new BadCredentialsException("Invalid credentials");
        Instant now = Instant.now();
        JwtClaimsSet claims = JwtClaimsSet.builder().issuer(settings.issuer()).audience(List.of(settings.audience()))
                .subject(user.getId().toString()).issuedAt(now).expiresAt(now.plus(settings.expiration())).build();
        String token = encoder.encode(JwtEncoderParameters.from(JwsHeader.with(MacAlgorithm.HS256).build(), claims)).getTokenValue();
        return new LoginResponse(token, "Bearer", settings.expiration().toSeconds(), AccountPrincipal.from(user));
    }
}
