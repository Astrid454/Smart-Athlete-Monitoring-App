package com.smartathlete.backend.auth;

import java.time.Duration;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import org.springframework.core.annotation.Order;
import org.springframework.security.oauth2.server.resource.introspection.BadOpaqueTokenException;
import java.util.*;
import javax.crypto.SecretKey;
import javax.crypto.spec.SecretKeySpec;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.*;
import org.springframework.core.convert.converter.Converter;
import org.springframework.http.HttpMethod;
import org.springframework.security.authentication.*;
import org.springframework.security.config.annotation.method.configuration.EnableMethodSecurity;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.*;
import org.springframework.security.oauth2.core.*;
import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.security.oauth2.jwt.*;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.web.cors.*;
import com.nimbusds.jose.jwk.source.ImmutableSecret;

@Configuration
@org.springframework.security.config.annotation.web.configuration.EnableWebSecurity
@EnableMethodSecurity
@EnableConfigurationProperties(JwtSettings.class)
public class SecurityConfig {
    @Bean
    @Order(1)
    SecurityFilterChain simulatorSecurity(HttpSecurity http,
            @Value("${SIMULATOR_API_KEY:}") String key) throws Exception {
        return http.securityMatcher("/api/simulator/**")
                .csrf(c -> c.disable())
                .sessionManagement(c -> c.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .requestCache(c -> c.disable())
                .authorizeHttpRequests(c -> c
                        .requestMatchers(HttpMethod.GET, "/api/simulator/sessions").hasAuthority("SIMULATOR_INGEST")
                        .requestMatchers(HttpMethod.POST, "/api/simulator/measurements").hasAuthority("SIMULATOR_INGEST")
                        .anyRequest().denyAll())
                .oauth2ResourceServer(c -> c.opaqueToken(o -> o.introspector(token -> {
                    if (key.isBlank() || key.length() < 32 || !MessageDigest.isEqual(key.getBytes(StandardCharsets.UTF_8),
                            token.getBytes(StandardCharsets.UTF_8))) {
                        throw new BadOpaqueTokenException("Invalid simulator credential");
                    }
                    return new DefaultOAuth2AuthenticatedPrincipal("simulator", Map.of("sub", "simulator"),
                            List.of(new SimpleGrantedAuthority("SIMULATOR_INGEST")));
                })).authenticationEntryPoint((request, response, error) ->
                        ApiErrors.write(response, 401, "Authentication failed")))
                .build();
    }

    @Bean
    PasswordEncoder passwordEncoder() {
        return new DelegatingPasswordEncoder("bcrypt", Map.of("bcrypt", new BCryptPasswordEncoder(12)));
    }

    @Bean
    SecretKey jwtKey(JwtSettings settings) {
        byte[] bytes;
        try { bytes = Base64.getDecoder().decode(settings.secret()); }
        catch (IllegalArgumentException exception) { throw new IllegalArgumentException("JWT_SECRET must be Base64 encoded"); }
        if (bytes.length < 32) throw new IllegalArgumentException("JWT_SECRET must contain at least 256 bits");
        return new SecretKeySpec(bytes, "HmacSHA256");
    }

    @Bean
    JwtEncoder jwtEncoder(SecretKey key) {
        return new NimbusJwtEncoder(new ImmutableSecret<>(key));
    }

    @Bean
    JwtDecoder jwtDecoder(SecretKey key, JwtSettings settings) {
        NimbusJwtDecoder decoder = NimbusJwtDecoder.withSecretKey(key).macAlgorithm(MacAlgorithm.HS256).build();
        OAuth2TokenValidator<Jwt> requiredClaims = jwt -> {
            boolean valid = jwt.getExpiresAt() != null && jwt.getIssuedAt() != null
                    && jwt.getSubject() != null && jwt.getSubject().matches("[1-9][0-9]*")
                    && jwt.getAudience() != null && jwt.getAudience().contains(settings.audience())
                    && jwt.getExpiresAt().isAfter(jwt.getIssuedAt())
                    && !jwt.getIssuedAt().isAfter(java.time.Instant.now().plusSeconds(30));
            return valid ? OAuth2TokenValidatorResult.success() : OAuth2TokenValidatorResult.failure(
                    new OAuth2Error("invalid_token", "Invalid token claims", null));
        };
        decoder.setJwtValidator(new DelegatingOAuth2TokenValidator<>(
                new JwtTimestampValidator(Duration.ofSeconds(30)), new JwtIssuerValidator(settings.issuer()), requiredClaims));
        return decoder;
    }

    @Bean
    SecurityFilterChain securityFilterChain(HttpSecurity http, AppUserRepository users,
            @Value("${sam.security.allowed-origins}") List<String> origins) throws Exception {
        CorsConfiguration cors = new CorsConfiguration();
        cors.setAllowedOrigins(origins);
        cors.setAllowedMethods(List.of("GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"));
        cors.setAllowedHeaders(List.of("Authorization", "Content-Type"));
        UrlBasedCorsConfigurationSource source = new UrlBasedCorsConfigurationSource();
        source.registerCorsConfiguration("/api/**", cors);
        return http
                .cors(c -> c.configurationSource(source))
                // Authentication is exclusively through the Authorization header, never cookies.
                .csrf(c -> c.disable())
                .sessionManagement(c -> c.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .requestCache(c -> c.disable())
                .formLogin(c -> c.disable()).httpBasic(c -> c.disable()).logout(c -> c.disable())
                .authorizeHttpRequests(c -> c.requestMatchers(HttpMethod.POST, "/api/auth/login").permitAll()
                        .requestMatchers(HttpMethod.GET, "/ws").permitAll()
                        .anyRequest().authenticated())
                .exceptionHandling(c -> c.authenticationEntryPoint((request, response, exception) ->
                            ApiErrors.write(response, 401, "Authentication failed"))
                        .accessDeniedHandler((request, response, exception) -> ApiErrors.write(response, 403, "Access denied")))
                .oauth2ResourceServer(c -> c.jwt(j -> j.jwtAuthenticationConverter(accountConverter(users)))
                        .authenticationEntryPoint((request, response, exception) -> {
                            response.setHeader("WWW-Authenticate", "Bearer");
                            ApiErrors.write(response, 401, "Authentication failed");
                        }))
                .build();
    }

    public static Converter<Jwt, AbstractAuthenticationToken> accountConverter(AppUserRepository users) {
        return jwt -> {
            long id;
            try { id = Long.parseLong(jwt.getSubject()); }
            catch (NumberFormatException exception) { throw new BadCredentialsException("Invalid account"); }
            AppUser user = users.findById(id).filter(AppUser::isEnabled)
                    .orElseThrow(() -> new BadCredentialsException("Invalid account"));
            return UsernamePasswordAuthenticationToken.authenticated(AccountPrincipal.from(user), null,
                    List.of(new SimpleGrantedAuthority("ROLE_" + user.getRole().name())));
        };
    }
}
