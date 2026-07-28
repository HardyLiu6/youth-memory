package com.youthmemory;

import static org.assertj.core.api.Assertions.assertThat;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Properties;
import javax.xml.parsers.DocumentBuilderFactory;
import javax.xml.xpath.XPathConstants;
import javax.xml.xpath.XPathFactory;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.config.YamlMapFactoryBean;
import org.springframework.core.io.FileSystemResource;
import org.w3c.dom.Document;

@SuppressWarnings("null") // JDT cannot infer non-null Path contracts across Spring resources.
class BuildToolingContractTest {

    @Test
    void mavenCompilerTreatsAllLintWarningsAsErrors() throws Exception {
        String pom = Files.readString(Path.of("pom.xml"));

        assertThat(pom).contains("<artifactId>maven-compiler-plugin</artifactId>");
        assertThat(pom).contains("<showWarnings>true</showWarnings>");
        assertThat(pom).contains("<failOnWarning>true</failOnWarning>");
        assertThat(pom).contains("<arg>-Xlint:all</arg>");
        assertThat(pom).contains("<arg>-Xlint:-rawtypes</arg>");
        assertThat(pom).contains("<arg>-Xlint:-processing</arg>");
    }

    @Test
    void mavenSurefireUsesMockitoJavaAgent() throws Exception {
        String pom = Files.readString(Path.of("pom.xml"));

        assertThat(pom).contains("<artifactId>maven-surefire-plugin</artifactId>");
        assertThat(pom).contains("-javaagent:${settings.localRepository}/org/mockito/mockito-core/");
        assertThat(pom).contains("/mockito-core-${mockito.version}.jar");
        assertThat(pom).contains("-Xshare:off");
    }

    @Test
    void swaggerUiUsesAuditablePatchedDirectDependencyAndMatchingRuntimeVersion() throws Exception {
        DocumentBuilderFactory factory = DocumentBuilderFactory.newInstance();
        factory.setNamespaceAware(true);
        Document pom = factory.newDocumentBuilder().parse(Path.of("pom.xml").toFile());
        var xpath = XPathFactory.newInstance().newXPath();

        String version = xpath.evaluate(
                "string(/*[local-name()='project']/*[local-name()='properties']"
                        + "/*[local-name()='swagger-ui.version'])",
                pom);
        Double directDependencyCount = (Double) xpath.evaluate(
                "count(/*[local-name()='project']/*[local-name()='dependencies']"
                        + "/*[local-name()='dependency'][*[local-name()='groupId']='org.webjars'"
                        + " and *[local-name()='artifactId']='swagger-ui'"
                        + " and *[local-name()='version']='${swagger-ui.version}'])",
                pom,
                XPathConstants.NUMBER);

        assertThat(version).isEqualTo("5.32.11");
        assertThat(directDependencyCount).isEqualTo(1D);
        assertThat(swaggerUiRuntimeVersion(Path.of("src", "main", "resources", "application.yml")))
                .isEqualTo(version);
        assertThat(swaggerUiRuntimeVersion(Path.of("src", "test", "resources", "application.yml")))
                .isEqualTo(version);
    }

    @Test
    void resolvedSwaggerUiWebJarMatchesPatchedRuntimeVersion() throws Exception {
        var classLoader = BuildToolingContractTest.class.getClassLoader();
        try (var metadata = classLoader.getResourceAsStream(
                "META-INF/maven/org.webjars/swagger-ui/pom.properties")) {
            assertThat(metadata).as("resolved Swagger UI WebJar metadata").isNotNull();
            var properties = new Properties();
            properties.load(metadata);
            assertThat(properties.getProperty("version")).isEqualTo("5.32.11");
        }

        assertThat(classLoader.getResource(
                        "META-INF/resources/webjars/swagger-ui/5.32.11/swagger-ui-bundle.js"))
                .as("patched Swagger UI runtime bundle")
                .isNotNull();
    }

    private String swaggerUiRuntimeVersion(Path applicationConfig) {
        YamlMapFactoryBean yaml = new YamlMapFactoryBean();
        yaml.setResources(new FileSystemResource(applicationConfig));
        var root = yaml.getObject();

        assertThat(root).as("YAML config %s must be readable", applicationConfig).isNotNull();
        assertThat(root.get("springdoc")).isInstanceOf(java.util.Map.class);
        var springdoc = (java.util.Map<?, ?>) root.get("springdoc");
        assertThat(springdoc.get("swagger-ui")).isInstanceOf(java.util.Map.class);
        var swaggerUi = (java.util.Map<?, ?>) springdoc.get("swagger-ui");
        return String.valueOf(swaggerUi.get("version"));
    }
}
