package com.example.imageclassifier.config;

import java.io.Serializable;

/**
 * Who is signed in. This is what Spring Security keeps in the HTTP session, so it must be
 * Serializable and small. Controllers receive it with @AuthenticationPrincipal.
 */
public record AppUserPrincipal(long id, String username, String email) implements Serializable {}
