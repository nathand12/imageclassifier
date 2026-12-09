package com.example.imageclassifier.config;

import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configuration.EnableWebSecurity;
import org.springframework.security.core.userdetails.UserDetailsService;
import org.springframework.security.core.userdetails.UsernameNotFoundException;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.www.BasicAuthenticationFilter;
import org.springframework.security.web.csrf.CookieCsrfTokenRepository;
import org.springframework.security.web.csrf.CsrfTokenRepository;
import org.springframework.security.web.csrf.CsrfTokenRequestAttributeHandler;
import org.springframework.web.servlet.HandlerExceptionResolver;

/**
 * Who may call what.
 *
 * - Login is a server-side session (cookie JSESSIONID). There is no token.
 * - CSRF protection is on. The token lives in a cookie that JavaScript can read
 *   (XSRF-TOKEN) and must be sent back in the header X-XSRF-TOKEN on POST, PATCH and DELETE.
 * - 401 and 403 are answered by ApiExceptionHandler, so they have the same JSON shape as
 *   every other error.
 */
@Configuration
@EnableWebSecurity
public class SecurityConfig {

    @Bean
    public PasswordEncoder passwordEncoder() {
        // BCrypt generates a random 128-bit salt per password and stores it
        // inside the hash; cost 12 makes brute force deliberately slow.
        return new BCryptPasswordEncoder(12);
    }

    /** The cookie the browser reads (HttpOnly is off on purpose: JavaScript must read it). */
    @Bean
    public CsrfTokenRepository csrfTokenRepository() {
        return CookieCsrfTokenRepository.withHttpOnlyFalse();
    }

    /**
     * We do the username and password check ourselves in AuthService. This bean only stops
     * Spring Boot from creating its default user with a random password.
     */
    @Bean
    public UserDetailsService noDefaultUser() {
        return username -> {
            throw new UsernameNotFoundException("Not used");
        };
    }

    @Bean
    public SecurityFilterChain filterChain(
            HttpSecurity http,
            CsrfTokenRepository csrfTokenRepository,
            @Qualifier("handlerExceptionResolver") HandlerExceptionResolver errorResolver) throws Exception {
        http
            .csrf(csrf -> csrf
                .csrfTokenRepository(csrfTokenRepository)
                // The plain handler compares the header with the cookie value as it is.
                // (Spring's default handler expects an encoded value that a plain
                // JavaScript client does not have.)
                .csrfTokenRequestHandler(new CsrfTokenRequestAttributeHandler()))
            .addFilterAfter(new CsrfCookieFilter(), BasicAuthenticationFilter.class)
            .authorizeHttpRequests(auth -> auth
                .requestMatchers("/api/auth/register", "/api/auth/login", "/api/auth/csrf").permitAll()
                .requestMatchers("/error", "/actuator/health").permitAll()
                .anyRequest().authenticated()
            )
            .logout(logout -> logout
                .logoutUrl("/api/auth/logout")
                .logoutSuccessHandler((request, response, authentication) -> {
                    // Spring has just removed the old CSRF cookie; hand out a fresh token right away.
                    csrfTokenRepository.saveToken(csrfTokenRepository.generateToken(request), request, response);
                    response.setStatus(204);
                }))
            // Hand every security error to ApiExceptionHandler, so that a 401 or 403 is
            // JSON like all other errors (never a redirect to a login page or HTML).
            .exceptionHandling(errors -> errors
                .authenticationEntryPoint((request, response, exception) ->
                        errorResolver.resolveException(request, response, null, exception))
                .accessDeniedHandler((request, response, exception) ->
                        errorResolver.resolveException(request, response, null, exception)));
        return http.build();
    }
}
