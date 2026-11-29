# One Dockerfile for all six Spring Boot services. docker-compose.yml points each service's build context at its own
# folder under backend/ and sets  dockerfile: ../Dockerfile.
#
#   Stage 1 compiles with Maven (JDK 17, matching <java.version> in every pom).
#   Stage 2 is a small JRE image that runs as a non-root user.

FROM maven:3.9-eclipse-temurin-17 AS build
WORKDIR /build
COPY pom.xml .
COPY src ./src
RUN mvn -B -q -DskipTests package \
 && cp target/*.jar /app.jar

FROM eclipse-temurin:17-jre-alpine
RUN addgroup -S app && adduser -S app -G app
WORKDIR /app
COPY --from=build /app.jar /app/app.jar
# Restaurant Service stores uploaded photos in ./uploads (a named volume is mounted here in docker-compose.yml).
RUN mkdir -p /app/uploads && chown -R app:app /app
USER app
ENTRYPOINT ["java", "-jar", "/app/app.jar"]
