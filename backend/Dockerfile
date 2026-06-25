FROM maven:3.9.9-eclipse-temurin-21-alpine AS build

WORKDIR /workspace

COPY pom.xml .
RUN mvn -B -ntp dependency:go-offline

COPY src ./src
RUN mvn -B -ntp package -DskipTests

FROM eclipse-temurin:21-jre-alpine

WORKDIR /app

RUN addgroup -S youthmemory && adduser -S youthmemory -G youthmemory

COPY --from=build /workspace/target/*.jar /app/app.jar

USER youthmemory

EXPOSE 8080

ENTRYPOINT ["java", "-jar", "/app/app.jar"]
