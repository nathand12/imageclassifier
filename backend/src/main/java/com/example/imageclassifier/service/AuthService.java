package com.example.imageclassifier.service;

import com.example.imageclassifier.controller.ApiException;
import com.example.imageclassifier.dto.LoginRequest;
import com.example.imageclassifier.dto.RegisterRequest;
import com.example.imageclassifier.model.User;
import com.example.imageclassifier.repository.UserRepository;
import java.util.Locale;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class AuthService {

    private final UserRepository userRepository;
    private final PasswordEncoder passwordEncoder;

    public AuthService(UserRepository userRepository, PasswordEncoder passwordEncoder) {
        this.userRepository = userRepository;
        this.passwordEncoder = passwordEncoder;
    }

    @Transactional
    public User register(RegisterRequest request) {
        String email = normalizeEmail(request.email());
        if (userRepository.existsByEmail(email)) {
            throw new ApiException(HttpStatus.CONFLICT, "That email is already in use.");
        }
        if (userRepository.existsByUsername(request.username())) {
            throw new ApiException(HttpStatus.CONFLICT, "That username is already taken.");
        }

        // BCrypt generates a fresh random salt for every password and embeds
        // it in the stored hash ($2a$12$<salt><hash>), so even identical
        // passwords produce different hash values.
        String passwordHash = passwordEncoder.encode(request.password());
        return userRepository.save(new User(request.username(), email, passwordHash));
    }

    /** Checks the email and password. Every wrong combination gives the same answer. */
    @Transactional(readOnly = true)
    public User login(LoginRequest request) {
        ApiException wrong = new ApiException(HttpStatus.UNAUTHORIZED, "Email or password is wrong.");

        User user = userRepository.findByEmail(normalizeEmail(request.email())).orElseThrow(() -> wrong);

        // matches() pulls the salt out of the stored hash, re-hashes the
        // supplied password with that same salt, and compares in constant time.
        if (!user.isActive() || !passwordEncoder.matches(request.password(), user.getPasswordHash())) {
            throw wrong;
        }
        return user;
    }

    @Transactional(readOnly = true)
    public User findById(long id) {
        return userRepository.findById(id).orElse(null);
    }

    // Emails are stored in lower case, so "Ann@x.com" and "ann@x.com" are the same account.
    private static String normalizeEmail(String email) {
        return email.trim().toLowerCase(Locale.ROOT);
    }
}
