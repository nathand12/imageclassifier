package com.example.imageclassifier;

import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.not;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.cookie;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.example.imageclassifier.model.User;
import com.example.imageclassifier.support.ApiTestBase;
import com.example.imageclassifier.support.TestClient;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;

class AuthApiTest extends ApiTestBase {

    private Map<String, String> registration(String username, String email, String password) {
        return Map.of("username", username, "email", email, "password", password);
    }

    @Test
    void registerLoginMeLogoutHappyPath() throws Exception {
        TestClient client = newClient();

        client.post("/api/auth/register", registration("robin", "Robin@Example.com", "a long password!"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.username").value("robin"))
                .andExpect(jsonPath("$.email").value("robin@example.com"))
                .andExpect(jsonPath("$.id").isNumber())
                .andExpect(jsonPath("$.password").doesNotExist());

        // Register does not sign in.
        client.get("/api/auth/me").andExpect(status().isUnauthorized());

        // Email is compared without regard to case.
        client.post("/api/auth/login", Map.of("email", "ROBIN@example.com", "password", "a long password!"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.username").value("robin"));

        client.get("/api/auth/me")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.email").value("robin@example.com"));

        client.post("/api/auth/logout", null).andExpect(status().isNoContent());
        client.get("/api/auth/me").andExpect(status().isUnauthorized());
    }

    @Test
    void registerValidationListsTheBadFields() throws Exception {
        newClient().post("/api/auth/register", registration("ab", "not-an-email", "short"))
                .andExpect(status().isBadRequest())
                .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON))
                .andExpect(jsonPath("$.detail").value("Some fields are not valid."))
                .andExpect(jsonPath("$.status").value(400))
                .andExpect(jsonPath("$.instance").value("/api/auth/register"))
                .andExpect(jsonPath("$.fields.length()").value(3))
                .andExpect(jsonPath("$.fields[?(@.field == 'password')].message")
                        .value("must be between 12 and 72 characters"));
    }

    @Test
    void passwordsUpToTheBcryptLimitWorkAndLongerOnesNameTheField() throws Exception {
        TestClient client = newClient();
        String longest = "a".repeat(72);
        client.post("/api/auth/register", registration("robin", "robin@example.com", longest))
                .andExpect(status().isCreated());
        client.post("/api/auth/login", Map.of("email", "robin@example.com", "password", longest))
                .andExpect(status().isOk());
        // Signing in with more than BCrypt can read is just a wrong password.
        newClient().post("/api/auth/login", Map.of("email", "robin@example.com", "password", longest + "a"))
                .andExpect(status().isUnauthorized());

        // One letter too many, and 25 Japanese letters (75 bytes).
        for (String tooLong : java.util.List.of("a".repeat(73), "\u9ce5".repeat(25))) {
            newClient().post("/api/auth/register", registration("other", "other@example.com", tooLong))
                    .andExpect(status().isBadRequest())
                    .andExpect(jsonPath("$.fields[0].field").value("password"));
        }
    }

    @Test
    void registerRejectsDuplicateEmailAndUsername() throws Exception {
        TestClient client = newClient();
        client.post("/api/auth/register", registration("robin", "robin@example.com", "a long password!"))
                .andExpect(status().isCreated());

        client.post("/api/auth/register", registration("other", "ROBIN@example.com", "a long password!"))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.detail").value("That email is already in use."));

        client.post("/api/auth/register", registration("robin", "other@example.com", "a long password!"))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.detail").value("That username is already taken."));
    }

    @Test
    void loginFailuresAllGiveTheSameSentence() throws Exception {
        User inactive = createUser("sleepy");
        inactive.setActive(false);
        users.save(inactive);
        createUser("robin");

        TestClient client = newClient();
        Map<String, String> wrongPassword = Map.of("email", "robin@example.com", "password", "not the password");
        Map<String, String> unknownEmail = Map.of("email", "nobody@example.com", "password", PASSWORD_FOR_TEST);
        Map<String, String> inactiveUser = Map.of("email", "sleepy@example.com", "password", PASSWORD_FOR_TEST);

        for (Map<String, String> attempt : java.util.List.of(wrongPassword, unknownEmail, inactiveUser)) {
            client.post("/api/auth/login", attempt)
                    .andExpect(status().isUnauthorized())
                    .andExpect(jsonPath("$.detail").value("Email or password is wrong."));
        }
        client.get("/api/auth/me").andExpect(status().isUnauthorized());
    }

    private static final String PASSWORD_FOR_TEST = PASSWORD;

    @Test
    void loginWithMissingFieldsIs400() throws Exception {
        newClient().post("/api/auth/login", Map.of("email", "robin@example.com"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fields[0].field").value("password"));
    }

    @Test
    void withoutASessionTheAnswerIs401Json() throws Exception {
        newClient().get("/api/photos")
                .andExpect(status().isUnauthorized())
                .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON))
                .andExpect(jsonPath("$.detail").value("You need to sign in."))
                .andExpect(jsonPath("$.status").value(401))
                .andExpect(header().doesNotExist("Location"));
    }

    @Test
    void aGetSetsTheReadableCsrfCookieEvenWhenAnswering401() throws Exception {
        newClient().get("/api/photos")
                .andExpect(status().isUnauthorized())
                .andExpect(cookie().exists("XSRF-TOKEN"))
                .andExpect(cookie().httpOnly("XSRF-TOKEN", false));
    }

    @Test
    void csrfEndpointReturnsTokenAndHeaderName() throws Exception {
        TestClient client = newClient();
        client.get("/api/auth/csrf")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.header_name").value("X-XSRF-TOKEN"))
                .andExpect(jsonPath("$.token").isNotEmpty())
                .andExpect(cookie().exists("XSRF-TOKEN"));
    }

    @Test
    void postWithoutOrWithWrongCsrfTokenIs403Json() throws Exception {
        TestClient client = newClient();
        Map<String, String> body = Map.of("email", "robin@example.com", "password", PASSWORD);

        client.postWithoutCsrf("/api/auth/login", body)
                .andExpect(status().isForbidden())
                .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON))
                .andExpect(jsonPath("$.detail").value("Your session expired. Reload the page and try again."));

        client.get("/api/auth/csrf"); // now the cookie exists, but the header is wrong
        client.postWithWrongCsrf("/api/auth/login", body)
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.status").value(403));
    }

    @Test
    void loginChangesTheCsrfTokenAndTheSession() throws Exception {
        createUser("robin");
        TestClient client = newClient();
        client.get("/api/auth/csrf");
        String before = client.xsrfToken();

        client.post("/api/auth/login", Map.of("email", "robin@example.com", "password", PASSWORD))
                .andExpect(status().isOk())
                .andExpect(cookie().exists("XSRF-TOKEN"));

        org.junit.jupiter.api.Assertions.assertNotEquals(before, client.xsrfToken());
        client.get("/api/auth/me").andExpect(status().isOk());

        // Logout changes the token too, and the new cookie arrives with the 204.
        String afterLogin = client.xsrfToken();
        org.junit.jupiter.api.Assertions.assertNotNull(afterLogin);
        client.post("/api/auth/logout", null).andExpect(status().isNoContent());
        org.junit.jupiter.api.Assertions.assertNotNull(client.xsrfToken());
        org.junit.jupiter.api.Assertions.assertNotEquals(afterLogin, client.xsrfToken());
    }

    @Test
    void errorBodyNeverLeaksTheStackTrace() throws Exception {
        newClient().get("/api/auth/me")
                .andExpect(content().string(not(containsString("Exception"))));
    }
}
