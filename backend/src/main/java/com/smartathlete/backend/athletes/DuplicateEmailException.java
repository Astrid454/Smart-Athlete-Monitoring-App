package com.smartathlete.backend.athletes;

public class DuplicateEmailException extends RuntimeException {
    public DuplicateEmailException() { super("Email is already in use"); }
}
