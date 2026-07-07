package com.youthmemory;

import static org.assertj.core.api.Assertions.assertThat;

import java.nio.file.Files;
import java.nio.file.Path;
import org.junit.jupiter.api.Test;

class BuildToolingContractTest {

    @Test
    void mavenSurefireUsesMockitoJavaAgent() throws Exception {
        String pom = Files.readString(Path.of("pom.xml"));

        assertThat(pom).contains("<artifactId>maven-surefire-plugin</artifactId>");
        assertThat(pom).contains("-javaagent:${settings.localRepository}/org/mockito/mockito-core/");
        assertThat(pom).contains("/mockito-core-${mockito.version}.jar");
        assertThat(pom).contains("-Xshare:off");
    }
}
