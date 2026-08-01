FROM maven:3.9.9-eclipse-temurin-21-alpine@sha256:5a8b906c4faa11d33f6c74758f67db8eac25441e14b0729f6d50ff78992be58a AS build

WORKDIR /workspace

COPY pom.xml .
RUN mvn -B -ntp dependency:go-offline

COPY src ./src
RUN mvn -B -ntp package -DskipTests

FROM eclipse-temurin:21-jre-alpine@sha256:3f08b13888f595cc49edabea7250ba69499ba25602b267da591720769400e08c

WORKDIR /app

ARG APP_REVISION=unknown
ARG APP_SOURCE_STATE=unknown

LABEL org.opencontainers.image.revision="${APP_REVISION}" \
      com.youthmemory.source-state="${APP_SOURCE_STATE}"

RUN addgroup -S youthmemory && adduser -S youthmemory -G youthmemory

COPY --from=build /workspace/target/*.jar /app/app.jar

USER youthmemory

EXPOSE 8080

ENTRYPOINT ["java", "-jar", "/app/app.jar"]
