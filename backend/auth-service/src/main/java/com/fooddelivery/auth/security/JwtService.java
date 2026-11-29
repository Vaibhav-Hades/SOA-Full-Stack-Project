package com.fooddelivery.auth.security;

import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.security.Keys;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import javax.crypto.SecretKey;
import java.nio.charset.StandardCharsets;
import java.util.Date;

@Service
public class JwtService {

    /** Development default. Deployments must override it with the APP_JWT_SECRET environment variable. */
    private static final String DEV_DEFAULT_SECRET =
            "FoodDeliveryProjectSecretKey2026ForJwtAuthentication123456";

    private final SecretKey key;

    /**
     * The API Gateway validates tokens with HS384, so the shared secret must be 48-63 bytes
     * (jjwt picks HS384 for that range). It must equal the gateway's jwt.secret / JWT_SECRET.
     */
    public JwtService(@Value("${app.jwt.secret:" + DEV_DEFAULT_SECRET + "}") String secret) {
        int bytes = secret.getBytes(StandardCharsets.UTF_8).length;
        if (bytes < 48 || bytes > 63) {
            throw new IllegalStateException(
                    "app.jwt.secret must be 48-63 bytes long (HS384) but is " + bytes + " bytes");
        }
        this.key = Keys.hmacShaKeyFor(secret.getBytes(StandardCharsets.UTF_8));
    }

    public String generateToken(String username) {

        return Jwts.builder()
                .subject(username)
                .issuedAt(new Date())
                .expiration(new Date(System.currentTimeMillis() + 60 * 60 * 1000))
                .signWith(key)
                .compact();
    }

    /** Verifies signature + expiry and returns the subject (username). Throws on invalid tokens. */
    public String extractUsername(String token) {

        return Jwts.parser()
                .verifyWith(key)
                .build()
                .parseSignedClaims(token)
                .getPayload()
                .getSubject();
    }
}