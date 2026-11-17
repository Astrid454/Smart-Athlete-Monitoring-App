package com.smartathlete.backend.auth;

public record AccountPrincipal(Long id, String email, String fullName, Role role) {
    public static AccountPrincipal from(AppUser user) {
        return new AccountPrincipal(user.getId(), user.getEmail(), user.getFullName(), user.getRole());
    }
}
