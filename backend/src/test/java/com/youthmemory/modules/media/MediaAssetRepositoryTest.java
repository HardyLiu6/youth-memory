package com.youthmemory.modules.media;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.baomidou.mybatisplus.core.conditions.update.LambdaUpdateWrapper;
import com.baomidou.mybatisplus.core.MybatisConfiguration;
import com.baomidou.mybatisplus.core.metadata.TableInfoHelper;
import com.youthmemory.modules.media.entity.MediaAssetEntity;
import com.youthmemory.modules.media.repository.MediaAssetMapper;
import com.youthmemory.modules.media.repository.MediaAssetRepository;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.BeforeAll;
import org.mockito.ArgumentCaptor;
import org.apache.ibatis.builder.MapperBuilderAssistant;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

class MediaAssetRepositoryTest {

    @BeforeAll
    static void initializeTableMetadata() {
        TableInfoHelper.initTableInfo(
                new MapperBuilderAssistant(new MybatisConfiguration(), "media-repository-test"),
                MediaAssetEntity.class);
    }

    @Test
    void persistsLifecycleTransitionsInIndependentTransactions() throws Exception {
        assertThat(MediaAssetRepository.class.getMethod("insert", MediaAssetEntity.class)
                .getAnnotation(Transactional.class).propagation()).isEqualTo(Propagation.REQUIRES_NEW);
        assertThat(MediaAssetRepository.class.getMethod("activateTemporary", UUID.class)
                .getAnnotation(Transactional.class).propagation()).isEqualTo(Propagation.REQUIRES_NEW);
    }

    @Test
    void activatesOnlyMatchingUndeletedTemporaryRecord() {
        MediaAssetMapper mapper = mock(MediaAssetMapper.class);
        MediaAssetRepository repository = new MediaAssetRepository(mapper);
        when(mapper.update(isNull(), org.mockito.ArgumentMatchers.<LambdaUpdateWrapper<MediaAssetEntity>>any()))
                .thenReturn(1);

        assertThat(repository.activateTemporary(UUID.randomUUID())).isTrue();

        @SuppressWarnings("unchecked")
        ArgumentCaptor<LambdaUpdateWrapper<MediaAssetEntity>> update =
                ArgumentCaptor.forClass(LambdaUpdateWrapper.class);
        verify(mapper).update(isNull(), update.capture());
        assertThat(update.getValue().getSqlSet()).contains("status");
        assertThat(update.getValue().getSqlSegment())
                .contains("id", "status", "deleted_at");
    }

    @Test
    void reportsActivationRejectionWhenNoTemporaryRecordMatches() {
        MediaAssetMapper mapper = mock(MediaAssetMapper.class);
        MediaAssetRepository repository = new MediaAssetRepository(mapper);
        when(mapper.update(isNull(), org.mockito.ArgumentMatchers.<LambdaUpdateWrapper<MediaAssetEntity>>any()))
                .thenReturn(0);

        assertThat(repository.activateTemporary(UUID.randomUUID())).isFalse();
    }
}
