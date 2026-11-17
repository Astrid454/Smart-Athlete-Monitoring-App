package com.smartathlete.backend.auth;

import jakarta.persistence.*;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ResponseStatusException;

/** Call within a transaction. Refresh avoids using an account cached before the lock was acquired. */
@Component
public class UserLock {
    @PersistenceContext private EntityManager entities;

    public AppUser acquire(long id) {
        AppUser user = entities.find(AppUser.class, id);
        if (user == null) throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        entities.refresh(user, LockModeType.PESSIMISTIC_WRITE);
        return user;
    }
}
