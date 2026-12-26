package com.example.imageclassifier.support;

import jakarta.servlet.http.Cookie;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.AbstractMockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;
import tools.jackson.databind.json.JsonMapper;

/**
 * Plays the part of a browser: it keeps the SESSION and the XSRF-TOKEN cookie between
 * requests and sends the CSRF header on every POST, PATCH and DELETE, the way the
 * frontend does. One TestClient is one browser.
 */
public class TestClient {

    private final MockMvc mvc;
    private final JsonMapper json;
    private String session; // the SESSION cookie
    private String xsrfToken;

    public TestClient(MockMvc mvc, JsonMapper json) {
        this.mvc = mvc;
        this.json = json;
    }

    public ResultActions get(String url) throws Exception {
        return send(MockMvcRequestBuilders.get(url), false);
    }

    public ResultActions post(String url, Object body) throws Exception {
        AbstractMockHttpServletRequestBuilder<?> request = MockMvcRequestBuilders.post(url);
        if (body != null) {
            request.contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsString(body));
        }
        return send(request, true);
    }

    public ResultActions patch(String url, Object body) throws Exception {
        return send(MockMvcRequestBuilders.patch(url)
                .contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsString(body)), true);
    }

    public ResultActions delete(String url) throws Exception {
        return send(MockMvcRequestBuilders.delete(url), true);
    }

    /** Uploads a file in the form part "file". */
    public ResultActions upload(String fileName, String contentType, byte[] bytes) throws Exception {
        return send(MockMvcRequestBuilders.multipart("/api/photos")
                .file(new MockMultipartFile("file", fileName, contentType, bytes)), true);
    }

    /** Sends a file in the form part "file" to any address. */
    public ResultActions uploadTo(String url, String fileName, byte[] bytes) throws Exception {
        return send(MockMvcRequestBuilders.multipart(url)
                .file(new MockMultipartFile("file", fileName, "image/jpeg", bytes)), true);
    }

    /** Uploads with extra form fields, given as name, value, name, value. */
    public ResultActions uploadWith(String fileName, byte[] bytes, String... fields) throws Exception {
        var request = MockMvcRequestBuilders.multipart("/api/photos")
                .file(new MockMultipartFile("file", fileName, "image/jpeg", bytes));
        for (int i = 0; i < fields.length; i += 2) {
            request.param(fields[i], fields[i + 1]);
        }
        return send(request, true);
    }

    /** A multipart request that has no "file" part. */
    public ResultActions uploadNothing() throws Exception {
        return send(MockMvcRequestBuilders.multipart("/api/photos").file(new MockMultipartFile("other", new byte[] {1})), true);
    }

    /** Sends a request with no CSRF header at all (to test the 403). */
    public ResultActions postWithoutCsrf(String url, Object body) throws Exception {
        return send(MockMvcRequestBuilders.post(url)
                .contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsString(body)), false);
    }

    /** Sends a request with a wrong CSRF header. */
    public ResultActions postWithWrongCsrf(String url, Object body) throws Exception {
        return send(MockMvcRequestBuilders.post(url).header("X-XSRF-TOKEN", "wrong")
                .contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsString(body)), false);
    }

    public byte[] getBytes(String url) throws Exception {
        return get(url).andReturn().getResponse().getContentAsByteArray();
    }

    public String xsrfToken() { return xsrfToken; }

    private ResultActions send(AbstractMockHttpServletRequestBuilder<?> request, boolean withCsrf) throws Exception {
        if (withCsrf) {
            if (xsrfToken == null) {
                send(MockMvcRequestBuilders.get("/api/auth/csrf"), false); // like the frontend does
            }
            request.header("X-XSRF-TOKEN", xsrfToken);
        }
        if (xsrfToken != null) {
            request.cookie(new Cookie("XSRF-TOKEN", xsrfToken));
        }
        if (session != null) {
            request.cookie(new Cookie("SESSION", session));
        }
        MvcResult result = mvc.perform(request).andReturn();
        remember(result);
        return new ResultActions() {
            @Override public ResultActions andExpect(org.springframework.test.web.servlet.ResultMatcher matcher) throws Exception {
                matcher.match(result);
                return this;
            }
            @Override public ResultActions andDo(org.springframework.test.web.servlet.ResultHandler handler) throws Exception {
                handler.handle(result);
                return this;
            }
            @Override public MvcResult andReturn() { return result; }
        };
    }

    // Keep what the server sent, like a browser's cookie jar.
    private void remember(MvcResult result) {
        MockHttpServletResponse response = result.getResponse();
        // The server may send the cookie twice (remove the old one, then set the new one);
        // like a browser, the last one wins.
        for (Cookie cookie : response.getCookies()) {
            if (cookie.getName().equals("XSRF-TOKEN")) {
                xsrfToken = cookie.getMaxAge() == 0 ? null : cookie.getValue();
            }
            if (cookie.getName().equals("SESSION")) {
                session = cookie.getMaxAge() == 0 ? null : cookie.getValue();
            }
        }
    }
}
