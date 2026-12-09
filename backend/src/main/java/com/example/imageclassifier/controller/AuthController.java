package com.example.imageclassifier.controller;

import com.example.imageclassifier.config.AppUserPrincipal;
import com.example.imageclassifier.config.LoginSession;
import com.example.imageclassifier.dto.CsrfResponse;
import com.example.imageclassifier.dto.LoginRequest;
import com.example.imageclassifier.dto.RegisterRequest;
import com.example.imageclassifier.dto.UserResponse;
import com.example.imageclassifier.model.User;
import com.example.imageclassifier.service.AuthService;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.web.csrf.CsrfToken;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** Logout is not here: Spring Security handles POST /api/auth/logout (see SecurityConfig). */
@RestController
@RequestMapping("/api/auth")
public class AuthController {

    private final AuthService authService;
    private final LoginSession loginSession;

    public AuthController(AuthService authService, LoginSession loginSession) {
        this.authService = authService;
        this.loginSession = loginSession;
    }

    /** Gives the client its first CSRF token (the cookie is set too). */
    @GetMapping("/csrf")
    public CsrfResponse csrf(CsrfToken token) {
        return new CsrfResponse(token.getToken(), token.getHeaderName());
    }

    /** Creates the account. It does not sign the user in. */
    @PostMapping("/register")
    @ResponseStatus(HttpStatus.CREATED)
    public UserResponse register(@Valid @RequestBody RegisterRequest request) {
        return UserResponse.from(authService.register(request));
    }

    @PostMapping("/login")
    public UserResponse login(@Valid @RequestBody LoginRequest request,
                              HttpServletRequest httpRequest, HttpServletResponse httpResponse) {
        User user = authService.login(request);
        loginSession.start(new AppUserPrincipal(user.getId(), user.getUsername(), user.getEmail()),
                httpRequest, httpResponse);
        return UserResponse.from(user);
    }

    @GetMapping("/me")
    public UserResponse me(@AuthenticationPrincipal AppUserPrincipal principal) {
        User user = authService.findById(principal.id());
        if (user == null || !user.isActive()) {
            // The account was removed or switched off after the session started.
            throw new BadCredentialsException("The account is gone.");
        }
        return UserResponse.from(user);
    }
}
