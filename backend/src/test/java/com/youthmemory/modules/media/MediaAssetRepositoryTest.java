package com.youthmemory.modules.media;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.core.conditions.update.LambdaUpdateWrapper;
import com.baomidou.mybatisplus.core.MybatisConfiguration;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.baomidou.mybatisplus.core.metadata.TableInfoHelper;
import com.youthmemory.modules.media.entity.MediaAssetEntity;
import com.youthmemory.modules.media.repository.MediaAssetMapper;
import com.youthmemory.modules.media.repository.MediaAssetRepository;
import java.time.OffsetDateTime;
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

    @Test
    void stagedAvatarActivationRequiresMatchingOwnerPurposeStatusAndUndeletedRow() {
        MediaAssetMapper mapper = mock(MediaAssetMapper.class);
        MediaAssetRepository repository = new MediaAssetRepository(mapper);
        when(mapper.update(isNull(), org.mockito.ArgumentMatchers.<LambdaUpdateWrapper<MediaAssetEntity>>any()))
                .thenReturn(0);
        UUID ownerId = UUID.randomUUID();
        UUID assetId = UUID.randomUUID();

        assertThat(repository.activateStagedAvatar(ownerId, assetId)).isFalse();

        @SuppressWarnings("unchecked")
        ArgumentCaptor<LambdaUpdateWrapper<MediaAssetEntity>> update =
                ArgumentCaptor.forClass(LambdaUpdateWrapper.class);
        verify(mapper).update(isNull(), update.capture());
        assertThat(update.getValue().getSqlSet()).contains("status");
        assertThat(update.getValue().getSqlSegment())
                .contains("id", "owner_id", "purpose", "status", "deleted_at");
        assertThat(update.getValue().getParamNameValuePairs().values())
                .contains(ownerId, assetId, "AVATAR", "TEMPORARY", "ACTIVE");
    }

    @Test
    void softDeleteRequiresPendingAndUndeletedRow() {
        MediaAssetMapper mapper = mock(MediaAssetMapper.class);
        MediaAssetRepository repository = new MediaAssetRepository(mapper);
        when(mapper.update(isNull(), org.mockito.ArgumentMatchers.<LambdaUpdateWrapper<MediaAssetEntity>>any()))
                .thenReturn(0);
        UUID assetId = UUID.randomUUID();
        OffsetDateTime now = OffsetDateTime.parse("2026-08-21T12:00:00Z");

        assertThat(repository.softDeletePending(assetId, now)).isFalse();

        @SuppressWarnings("unchecked")
        ArgumentCaptor<LambdaUpdateWrapper<MediaAssetEntity>> update =
                ArgumentCaptor.forClass(LambdaUpdateWrapper.class);
        verify(mapper).update(isNull(), update.capture());
        assertThat(update.getValue().getSqlSet()).contains("status", "deleted_at");
        assertThat(update.getValue().getSqlSegment()).contains("id", "status", "deleted_at");
        assertThat(update.getValue().getParamNameValuePairs().values())
                .contains(assetId, "PENDING_DELETE", "DELETED", now);
    }

    @Test
    void pendingDeleteAttemptRejectsRowsOutsideThePendingUndeletedState() {
        MediaAssetMapper mapper = mock(MediaAssetMapper.class);
        MediaAssetRepository repository = new MediaAssetRepository(mapper);
        when(mapper.update(isNull(), org.mockito.ArgumentMatchers.<LambdaUpdateWrapper<MediaAssetEntity>>any()))
                .thenReturn(0);
        UUID assetId = UUID.randomUUID();
        OffsetDateTime attemptedAt = OffsetDateTime.parse("2026-08-21T12:00:00Z");

        assertThat(repository.refreshPendingDeleteAttempt(assetId, attemptedAt)).isFalse();

        assertPendingDeleteAttemptWrapper(mapper, assetId, attemptedAt);
    }

    @Test
    void pendingDeleteAttemptRefreshesExactlyOneMatchingRow() {
        MediaAssetMapper mapper = mock(MediaAssetMapper.class);
        MediaAssetRepository repository = new MediaAssetRepository(mapper);
        when(mapper.update(isNull(), org.mockito.ArgumentMatchers.<LambdaUpdateWrapper<MediaAssetEntity>>any()))
                .thenReturn(1);
        UUID assetId = UUID.randomUUID();
        OffsetDateTime attemptedAt = OffsetDateTime.parse("2026-08-21T12:01:00Z");

        assertThat(repository.refreshPendingDeleteAttempt(assetId, attemptedAt)).isTrue();

        assertPendingDeleteAttemptWrapper(mapper, assetId, attemptedAt);
    }

    @Test
    void governancePagingWithoutFiltersKeepsStableDescendingOrderAndRequestedPage() {
        MediaAssetMapper mapper = mock(MediaAssetMapper.class);
        MediaAssetRepository repository = new MediaAssetRepository(mapper);
        Page<MediaAssetEntity> empty = new Page<>(2, 17);
        when(mapper.selectPage(
                org.mockito.ArgumentMatchers.<Page<MediaAssetEntity>>any(),
                org.mockito.ArgumentMatchers.<LambdaQueryWrapper<MediaAssetEntity>>any()))
                .thenReturn(empty);

        assertThat(repository.pageGovernanceAssets(null, null, 2, 17)).isSameAs(empty);

        CapturedPageQuery captured = capturePageQuery(mapper);
        assertThat(captured.page().getCurrent()).isEqualTo(2);
        assertThat(captured.page().getSize()).isEqualTo(17);
        assertThat(captured.query().getSqlSegment())
                .doesNotContain("status", "purpose")
                .contains("updated_at", "id", "DESC");
        assertThat(captured.query().getParamNameValuePairs()).isEmpty();
    }

    @Test
    void governancePagingBindsFilterValuesAndKeepsStableDescendingOrder() {
        MediaAssetMapper mapper = mock(MediaAssetMapper.class);
        MediaAssetRepository repository = new MediaAssetRepository(mapper);
        Page<MediaAssetEntity> empty = new Page<>(3, 11);
        when(mapper.selectPage(
                org.mockito.ArgumentMatchers.<Page<MediaAssetEntity>>any(),
                org.mockito.ArgumentMatchers.<LambdaQueryWrapper<MediaAssetEntity>>any()))
                .thenReturn(empty);

        assertThat(repository.pageGovernanceAssets("ACTIVE", "AVATAR", 3, 11)).isSameAs(empty);

        CapturedPageQuery captured = capturePageQuery(mapper);
        assertThat(captured.page().getCurrent()).isEqualTo(3);
        assertThat(captured.page().getSize()).isEqualTo(11);
        assertThat(captured.query().getSqlSegment())
                .contains("status", "purpose", "updated_at", "id", "DESC");
        assertThat(captured.query().getParamNameValuePairs().values()).contains("ACTIVE", "AVATAR");
    }

    private static void assertPendingDeleteAttemptWrapper(
            MediaAssetMapper mapper, UUID assetId, OffsetDateTime attemptedAt) {
        @SuppressWarnings("unchecked")
        ArgumentCaptor<LambdaUpdateWrapper<MediaAssetEntity>> update =
                ArgumentCaptor.forClass(LambdaUpdateWrapper.class);
        verify(mapper).update(isNull(), update.capture());
        assertThat(update.getValue().getSqlSet()).contains("updated_at");
        assertThat(update.getValue().getSqlSegment()).contains("id", "status", "deleted_at");
        assertThat(update.getValue().getParamNameValuePairs().values())
                .contains(assetId, "PENDING_DELETE", attemptedAt);
    }

    private static CapturedPageQuery capturePageQuery(MediaAssetMapper mapper) {
        @SuppressWarnings("unchecked")
        ArgumentCaptor<Page<MediaAssetEntity>> page = ArgumentCaptor.forClass(Page.class);

        @SuppressWarnings("unchecked")
        ArgumentCaptor<LambdaQueryWrapper<MediaAssetEntity>> query =
                ArgumentCaptor.forClass(LambdaQueryWrapper.class);
        verify(mapper).selectPage(page.capture(), query.capture());
        return new CapturedPageQuery(page.getValue(), query.getValue());
    }

    private record CapturedPageQuery(
            Page<MediaAssetEntity> page, LambdaQueryWrapper<MediaAssetEntity> query) {
    }
}
