package com.example.imageclassifier.config;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.util.List;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContext;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.web.authentication.session.ChangeSessionIdAuthenticationStrategy;
import org.springframework.security.web.authentication.session.SessionAuthenticationStrategy;
import org.springframework.security.web.context.HttpSessionSecurityContextRepository;
import org.springframework.security.web.context.SecurityContextRepository;
import org.springframework.security.web.csrf.CsrfTokenRepository;
import org.springframework.stereotype.Component;

/**
 * Signs a user in: puts them in the HTTP session.
 *
 * We check the password ourselves (AuthService), so Spring's login filter is not used. This
 * class does the two things that filter would have done afterwards:
 *   1. Change the session id and the CSRF token, so an id or token an attacker planted
 *      before login is useless (session fixation protection).
 *   2. Save the security context in the session. Since Spring Security 6 this must be done
 *      explicitly.
 */
@Component
public class LoginSession {

    private final SecurityContextRepository contextRepository = new HttpSessionSecurityContextRepository();
    private final SessionAuthenticationStrategy rotateSessionId = new ChangeSessionIdAuthenticationStrategy();
    private final CsrfTokenRepository csrfTokenRepository;

    public LoginSession(CsrfTokenRepository csrfTokenRepository) {
        this.csrfTokenRepository = csrfTokenRepository;
    }

    public void start(AppUserPrincipal principal, HttpServletRequest request, HttpServletResponse response) {
        Authentication authentication = UsernamePasswordAuthenticationToken.authenticated(
                principal, null, List.of(new SimpleGrantedAuthority("ROLE_USER")));

        rotateSessionId.onAuthentication(authentication, request, response);
        // A new CSRF token too, written to the cookie right now so the client can POST at once.
        csrfTokenRepository.saveToken(csrfTokenRepository.generateToken(request), request, response);

        SecurityContext context = SecurityContextHolder.createEmptyContext();
        context.setAuthentication(authentication);
        SecurityContextHolder.setContext(context);
        contextRepository.saveContext(context, request, response);
    }
}
