package com.example.imageclassifier.config;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.session.jdbc.config.annotation.web.http.EnableJdbcHttpSession;
import org.springframework.session.web.http.CookieSerializer;
import org.springframework.session.web.http.DefaultCookieSerializer;

/**
 * Users stay signed in until they log out: the session is kept in the database (so a restart
 * of the server does not end it) and its cookie outlives the browser window.
 */
@Configuration
@EnableJdbcHttpSession(maxInactiveIntervalInSeconds = SessionConfig.ONE_YEAR)
public class SessionConfig {

    static final int ONE_YEAR = 365 * 24 * 60 * 60;

    @Bean
    public CookieSerializer sessionCookie() {
        DefaultCookieSerializer cookie = new DefaultCookieSerializer();
        cookie.setCookieName("SESSION");
        cookie.setCookieMaxAge(ONE_YEAR);
        cookie.setUseHttpOnlyCookie(true);
        cookie.setSameSite("Lax");
        return cookie;
    }
}
