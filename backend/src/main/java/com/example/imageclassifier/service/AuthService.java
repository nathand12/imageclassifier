package com.example.imageclassifier.service;

import com.example.imageclassifier.controller.ApiException;
import com.example.imageclassifier.dto.LoginRequest;
import com.example.imageclassifier.dto.RegisterRequest;
import com.example.imageclassifier.model.User;
import com.example.imageclassifier.repository.UserRepository;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Locale;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class AuthService {

    // BCrypt reads 72 bytes at most and refuses more. Most letters are 1 byte, but accented
    // letters, other alphabets and emoji take 2 to 4, so a shorter password can be too long.
    private static final int MAX_PASSWORD_BYTES = 72;

    private final UserRepository userRepository;
    private final PasswordEncoder passwordEncoder;

    public AuthService(UserRepository userRepository, PasswordEncoder passwordEncoder) {
        this.userRepository = userRepository;
        this.passwordEncoder = passwordEncoder;
    }

    @Transactional
    public User register(RegisterRequest request) {
        if (isTooLong(request.password())) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Some fields are not valid.",
                    List.of(new ApiException.FieldProblem("password",
                            "is too long: accents, emoji and non-Latin letters count as 2 to 4 characters")));
        }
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
        // It would also ignore everything after 72 bytes, so a longer password is refused first.
        if (!user.isActive() || isTooLong(request.password())
                || !passwordEncoder.matches(request.password(), user.getPasswordHash())) {
            throw wrong;
        }
        return user;
    }

    @Transactional(readOnly = true)
    public User findById(long id) {
        return userRepository.findById(id).orElse(null);
    }

    private static boolean isTooLong(String password) {
        return password.getBytes(StandardCharsets.UTF_8).length > MAX_PASSWORD_BYTES;
    }

    // Emails are stored in lower case, so "Ann@x.com" and "ann@x.com" are the same account.
    private static String normalizeEmail(String email) {
        return email.trim().toLowerCase(Locale.ROOT);
    }
}
