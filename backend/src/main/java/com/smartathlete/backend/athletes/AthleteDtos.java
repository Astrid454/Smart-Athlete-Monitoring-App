package com.smartathlete.backend.athletes;

import jakarta.validation.constraints.*;
import java.time.Instant;
import java.util.List;
import com.smartathlete.backend.auth.AppUser;

public final class AthleteDtos {
    private AthleteDtos() {}

    public record CreateRequest(@NotBlank @Email @Size(max = 254) String email,
                                @NotBlank @Size(min = 12, max = 72) String password,
                                @NotBlank @Size(max = 150) String fullName,
                                @NotNull Integer heartRateThresholdBpm) {
        public CreateRequest {
            email = email == null ? null : email.strip();
            fullName = fullName == null ? null : fullName.strip();
        }
    }

    public record UpdateRequest(@NotBlank @Email @Size(max = 254) String email,
                                @NotBlank @Size(max = 150) String fullName,
                                @NotNull Integer heartRateThresholdBpm) {
        public UpdateRequest {
            email = email == null ? null : email.strip();
            fullName = fullName == null ? null : fullName.strip();
        }
    }

    public record Profile(Long id, String email, String fullName, Long coachId,
                          Short heartRateThresholdBpm, boolean enabled, Instant createdAt) {
        static Profile from(AppUser user) {
            return new Profile(user.getId(), user.getEmail(), user.getFullName(), user.getCoachId(),
                    user.getHeartRateThresholdBpm(), user.isEnabled(), user.getCreatedAt());
        }
    }

    public record AthletePage(List<Profile> content, int page, int size, long totalElements, int totalPages) {}
}
