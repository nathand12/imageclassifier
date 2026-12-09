package com.example.imageclassifier.config;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import org.springframework.security.web.csrf.CsrfToken;
import org.springframework.web.filter.OncePerRequestFilter;

/**
 * Makes sure the XSRF-TOKEN cookie is written on every request, including a GET that is
 * answered with 401.
 *
 * Why this exists: Spring Security creates the CSRF token lazily. It only writes the cookie
 * when somebody asks for the token's value. Nothing asks on a plain GET, so without this
 * filter the browser would never receive the cookie. Reading the value here is enough to
 * make Spring write it.
 */
public class CsrfCookieFilter extends OncePerRequestFilter {

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response,
                                    FilterChain chain) throws ServletException, IOException {
        CsrfToken token = (CsrfToken) request.getAttribute(CsrfToken.class.getName());
        if (token != null) {
            token.getToken(); // reading the value triggers the cookie to be written
        }
        chain.doFilter(request, response);
    }
}
