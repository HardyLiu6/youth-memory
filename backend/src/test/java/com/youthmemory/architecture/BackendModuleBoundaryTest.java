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
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

class BackendModuleBoundaryTest {

    private static final Path MODULES_ROOT = Path.of("src/main/java/com/youthmemory/modules");
    private static final Pattern BLOCK_COMMENT = Pattern.compile("/\\*.*?\\*/", Pattern.DOTALL);
    private static final Pattern LINE_COMMENT = Pattern.compile("//.*?(?=\\R|$)");
    private static final Pattern PERSISTENCE_IMPORT = Pattern.compile(
            "^\\s*import\\s+(?:static\\s+)?com\\s*\\.\\s*youthmemory\\s*\\.\\s*modules\\s*"
                    + "\\.\\s*([A-Za-z0-9_]+)\\s*\\.\\s*(?:entity|repository)\\s*\\.[^;]+;",
            Pattern.MULTILINE);

    @ParameterizedTest
    @ValueSource(strings = {
        "import com.youthmemory.modules.invite.repository.InviteCodeRepository;",
        "    import com.youthmemory.modules.invite.entity.InviteCodeEntity;",
        "import com.youthmemory.modules.invite.\n repository.InviteCodeRepository;",
        "import static com.youthmemory.modules.invite.repository.InviteCodeRepository.consumeUsableCode;"
    })
    void crossModulePersistenceImportsAreRejected(String source) {
        assertThat(findForbiddenImports("auth", source)).hasSize(1);
    }

    @Test
    void sameModulePersistenceImportsAreAllowed() {
        assertThat(findForbiddenImports(
                        "invite",
                        "import com.youthmemory.modules.invite.repository.InviteCodeRepository;"))
                .isEmpty();
    }

    @Test
    void adminMediaGovernanceCannotImportMediaPersistenceTypes() {
        assertThat(findForbiddenImports("admin",
                "import com.youthmemory.modules.media.entity.MediaAssetEntity;\n"
                        + "import com.youthmemory.modules.media.repository.MediaAssetRepository;"))
                .hasSize(2);
        assertThat(findForbiddenImports("admin",
                "import com.youthmemory.modules.media.dto.MediaGovernanceAssetResponse;\n"
                        + "import com.youthmemory.modules.media.service.MediaGovernanceService;"))
                .isEmpty();
    }

    @ParameterizedTest
    @ValueSource(strings = {
        "// import com.youthmemory.modules.invite.repository.InviteCodeRepository;",
        "/* import com.youthmemory.modules.invite.entity.InviteCodeEntity; */",
        "/*\n import com.youthmemory.modules.invite.repository.InviteCodeRepository;\n*/"
    })
    void commentedPseudoImportsAreIgnored(String source) {
        assertThat(findForbiddenImports("auth", source)).isEmpty();
    }

    @Test
    void modulesDoNotImportOtherModulesEntitiesOrRepositories() throws IOException {
        List<String> violations = new ArrayList<>();

        try (var sources = Files.walk(MODULES_ROOT)) {
            for (Path source : sources.filter(path -> path.toString().endsWith(".java")).toList()) {
                String sourceModule = MODULES_ROOT.relativize(source).getName(0).toString();
                findForbiddenImports(sourceModule, Files.readString(source)).stream()
                        .map(importStatement -> MODULES_ROOT.relativize(source) + " -> " + importStatement)
                        .forEach(violations::add);
            }
        }

        assertThat(violations)
                .as("跨业务模块只能调用公开应用服务，不得导入对方 Entity 或 Repository")
                .isEmpty();
    }

    static List<String> findForbiddenImports(String sourceModule, String source) {
        String withoutComments = LINE_COMMENT.matcher(BLOCK_COMMENT.matcher(source).replaceAll(""))
                .replaceAll("");
        List<String> violations = new ArrayList<>();
        Matcher matcher = PERSISTENCE_IMPORT.matcher(withoutComments);
        while (matcher.find()) {
            if (!sourceModule.equals(matcher.group(1))) {
                violations.add(matcher.group().trim());
            }
        }
        return violations;
    }
}
