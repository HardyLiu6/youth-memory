package com.youthmemory.architecture;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.junit.jupiter.api.Test;

class BackendModuleBoundaryTest {

    private static final Path MODULES_ROOT = Path.of("src/main/java/com/youthmemory/modules");
    private static final Pattern FORBIDDEN_IMPORT = Pattern.compile(
            "^import\\s+com\\.youthmemory\\.modules\\.([^.]+)\\.(?:entity|repository)\\..+;$",
            Pattern.MULTILINE);

    @Test
    void modulesDoNotImportOtherModulesEntitiesOrRepositories() throws IOException {
        List<String> violations = new ArrayList<>();

        try (var sources = Files.walk(MODULES_ROOT)) {
            for (Path source : sources.filter(path -> path.toString().endsWith(".java")).toList()) {
                String sourceModule = MODULES_ROOT.relativize(source).getName(0).toString();
                Matcher matcher = FORBIDDEN_IMPORT.matcher(Files.readString(source));
                while (matcher.find()) {
                    String targetModule = matcher.group(1);
                    if (!sourceModule.equals(targetModule)) {
                        violations.add(MODULES_ROOT.relativize(source) + " -> " + matcher.group());
                    }
                }
            }
        }

        assertThat(violations)
                .as("跨业务模块只能调用公开应用服务，不得导入对方 Entity 或 Repository")
                .isEmpty();
    }
}
