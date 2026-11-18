package com.example.imageclassifier.service;

import com.example.imageclassifier.dto.LoginRequest;
import com.example.imageclassifier.dto.RegisterRequest;
import com.example.imageclassifier.dto.UserResponse;
import com.example.imageclassifier.model.User;
import com.example.imageclassifier.repository.UserRepository;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

@Service
public class AuthService {

    private final UserRepository userRepository;
    private final PasswordEncoder passwordEncoder;

    public AuthService(UserRepository userRepository, PasswordEncoder passwordEncoder) {
        this.userRepository = userRepository;
        this.passwordEncoder = passwordEncoder;
    }

    @Transactional
    public UserResponse register(RegisterRequest request) {
        if (userRepository.existsByEmail(request.email())) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Email already in use");
        }
        if (userRepository.existsByUsername(request.username())) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Username already in use");
        }

        // BCrypt generates a fresh random salt for every password and embeds
        // it in the stored hash ($2a$12$<salt><hash>), so even identical
        // passwords produce different hash values.
        String passwordHash = passwordEncoder.encode(request.password());

        User user = new User(request.username(), request.email(), passwordHash);
        User saved = userRepository.save(user);
        return new UserResponse(saved.getId(), saved.getUsername(), saved.getEmail());
    }

    @Transactional
    public UserResponse login(LoginRequest request) {
        User user = userRepository.findByEmail(request.email())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Invalid credentials"));

        // matches() pulls the salt out of the stored hash, re-hashes the
        // supplied password with that same salt, and compares in constant time.
        if (!user.isActive() || !passwordEncoder.matches(request.password(), user.getPasswordHash())) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Invalid credentials");
        }
        return new UserResponse(user.getId(), user.getUsername(), user.getEmail());
    }
}
