package com.smartathlete.backend.auth;

import java.time.*;
import java.util.*;
import com.nimbusds.jose.*;
import com.nimbusds.jose.crypto.MACSigner;
import com.nimbusds.jwt.*;
import org.junit.jupiter.api.Test;
import static org.assertj.core.api.Assertions.*;

class JwtConfigurationTests {
    final String secret = Base64.getEncoder().encodeToString(new byte[64]);
    final JwtSettings settings = new JwtSettings(secret, "issuer", "audience", Duration.ofMinutes(7));
    final SecurityConfig config = new SecurityConfig();

    @Test void rejectsMissingWeakOrMalformedConfiguration() {
        assertThatThrownBy(() -> new JwtSettings(null, "issuer", "audience", Duration.ofMinutes(1))).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> new JwtSettings(secret, "issuer", "audience", Duration.ZERO)).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> config.jwtKey(new JwtSettings("bad!", "issuer", "audience", Duration.ofMinutes(1))))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> config.jwtKey(new JwtSettings("YWJj", "issuer", "audience", Duration.ofMinutes(1))))
                .isInstanceOf(IllegalArgumentException.class);
    }

    @Test void rejectsWrongKeyAlgorithmMissingClaimsAndFutureTokens() throws Exception {
        var decoder = config.jwtDecoder(config.jwtKey(settings), settings);
        var claims = new JWTClaimsSet.Builder().subject("1").issuer("issuer").audience("audience")
                .issueTime(new Date()).expirationTime(Date.from(Instant.now().plusSeconds(60)));
        byte[] differentKey = new byte[32];
        Arrays.fill(differentKey, (byte) 1);
        assertThatThrownBy(() -> decoder.decode(signed(JWSAlgorithm.HS256, differentKey, claims.build())))
                .isInstanceOf(org.springframework.security.oauth2.jwt.JwtException.class);
        assertThatThrownBy(() -> decoder.decode(signed(JWSAlgorithm.HS512, new byte[64], claims.build())))
                .isInstanceOf(org.springframework.security.oauth2.jwt.JwtException.class);
        assertThatThrownBy(() -> decoder.decode(signed(JWSAlgorithm.HS256, new byte[64],
                new JWTClaimsSet.Builder().subject("1").issuer("issuer").audience("audience").build())))
                .isInstanceOf(org.springframework.security.oauth2.jwt.JwtException.class);
        assertThatThrownBy(() -> decoder.decode(signed(JWSAlgorithm.HS256, new byte[64],
                new JWTClaimsSet.Builder().subject("1").issuer("issuer").issueTime(new Date())
                        .expirationTime(Date.from(Instant.now().plusSeconds(60))).build())))
                .isInstanceOf(org.springframework.security.oauth2.jwt.JwtException.class);
        assertThatThrownBy(() -> decoder.decode(signed(JWSAlgorithm.HS256, new byte[64],
                claims.issueTime(Date.from(Instant.now().plusSeconds(120)))
                        .expirationTime(Date.from(Instant.now().plusSeconds(300))).build())))
                .isInstanceOf(org.springframework.security.oauth2.jwt.JwtException.class);
    }

    String signed(JWSAlgorithm algorithm, byte[] key, JWTClaimsSet claims) throws Exception {
        SignedJWT token = new SignedJWT(new JWSHeader(algorithm), claims);
        token.sign(new MACSigner(key));
        return token.serialize();
    }
}
