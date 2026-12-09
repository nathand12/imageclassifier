package com.example.imageclassifier.support;

import com.example.imageclassifier.model.User;
import com.example.imageclassifier.repository.UserRepository;
import org.junit.jupiter.api.BeforeEach;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import tools.jackson.databind.json.JsonMapper;

/**
 * Base class of the API tests. Starts the whole application once (all test classes share
 * it) against the test database, and empties the user-owned tables before every test.
 * The species table is NOT emptied: it is filled once at start-up and is read-only.
 */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
public abstract class ApiTestBase {

    public static final String PASSWORD = "correct horse battery";

    @Autowired protected MockMvc mvc;
    @Autowired protected JsonMapper json;
    @Autowired protected JdbcTemplate jdbc;
    @Autowired protected UserRepository users;
    @Autowired protected StubModelClient model;

    @BeforeEach
    void cleanUserTables() {
        model.reset();
        jdbc.execute("TRUNCATE sighting, detection, photo, app_user RESTART IDENTITY CASCADE");
    }

    /** A browser with nobody signed in. */
    protected TestClient newClient() {
        return new TestClient(mvc, json);
    }

    /** Creates a user straight in the database (cheap password hash, so tests stay fast). */
    protected User createUser(String username) {
        String hash = new BCryptPasswordEncoder(4).encode(PASSWORD);
        return users.save(new User(username, username + "@example.com", hash));
    }

    /** A browser signed in as a new user, through the real login endpoint. */
    protected TestClient signedInClient(String username) throws Exception {
        createUser(username);
        TestClient client = newClient();
        client.post("/api/auth/login", java.util.Map.of("email", username + "@example.com", "password", PASSWORD))
                .andReturn();
        return client;
    }
}
