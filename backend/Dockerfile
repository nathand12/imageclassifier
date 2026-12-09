# Spring Boot API. Built and started by the root docker-compose.yaml (service "backend").
# Settings come from environment variables set in docker-compose.yaml; the untracked
# application.properties is never copied in (see .dockerignore).
#
# The species file is not in this folder: compose passes species-data/output/ as the extra
# build context "species".

# ---- build ----
FROM eclipse-temurin:21-jdk AS build
WORKDIR /src
# Wrapper and build files first, so the Gradle download and dependencies are cached.
COPY gradlew settings.gradle build.gradle gradle.properties ./
COPY gradle ./gradle
RUN chmod +x gradlew && ./gradlew --no-daemon dependencies > /dev/null
COPY src ./src
RUN ./gradlew --no-daemon bootJar -x test \
 && cp "$(find build/libs -name '*.jar' ! -name '*-plain.jar')" /src/app.jar

# ---- run ----
FROM eclipse-temurin:21-jre
WORKDIR /app
RUN useradd --system --no-create-home app \
 && mkdir -p /data/uploads && chown app /data/uploads
COPY --from=build /src/app.jar ./app.jar
COPY --from=species species_info.json ./species_info.json
USER app
EXPOSE 8180
VOLUME ["/data/uploads"]
ENTRYPOINT ["java", "-jar", "/app/app.jar"]
