package com.smartathlete.backend.auth;

import jakarta.persistence.*;
import java.time.Instant;

@Entity
@org.hibernate.annotations.DynamicUpdate
@Table(name = "app_user")
public class AppUser {
    @Id @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;
    @Column(nullable = false, length = 254)
    private String email;
    @Column(name = "password_hash", nullable = false, length = 255)
    private String passwordHash;
    @Column(name = "full_name", nullable = false, length = 150)
    private String fullName;
    @Enumerated(EnumType.STRING) @Column(nullable = false, length = 10)
    private Role role;
    @Column(name = "coach_id")
    private Long coachId;
    @Column(name = "heart_rate_threshold_bpm")
    private Short heartRateThresholdBpm;
    @Column(nullable = false)
    private boolean enabled;
    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    protected AppUser() {}
    public static AppUser athlete(String email, String passwordHash, String fullName, long coachId, short threshold) {
        AppUser user = new AppUser();
        user.email = email;
        user.passwordHash = passwordHash;
        user.fullName = fullName;
        user.role = Role.ATHLETE;
        user.coachId = coachId;
        user.heartRateThresholdBpm = threshold;
        user.enabled = true;
        user.createdAt = Instant.now().truncatedTo(java.time.temporal.ChronoUnit.MICROS);
        return user;
    }

    public void updateAthleteProfile(String email, String fullName, short threshold) {
        if (role != Role.ATHLETE) throw new IllegalStateException("Account is not an Athlete");
        this.email = email;
        this.fullName = fullName;
        this.heartRateThresholdBpm = threshold;
    }

    public void deactivate() { enabled = false; }
    public Short getHeartRateThresholdBpm() { return heartRateThresholdBpm; }
    public Instant getCreatedAt() { return createdAt; }
    public Long getId() { return id; }
    public String getEmail() { return email; }
    public String getPasswordHash() { return passwordHash; }
    public String getFullName() { return fullName; }
    public Role getRole() { return role; }
    public Long getCoachId() { return coachId; }
    public boolean isEnabled() { return enabled; }
}
