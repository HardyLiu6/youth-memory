package com.youthmemory.modules.media;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.youthmemory.common.exception.BusinessException;
import com.youthmemory.modules.media.repository.MediaAssetRepository;
import com.youthmemory.modules.media.service.MediaGovernanceService;
import org.junit.jupiter.api.Test;

class MediaGovernanceServiceTest {
    private final MediaAssetRepository repository = mock(MediaAssetRepository.class);
    private final MediaGovernanceService service = new MediaGovernanceService(repository);

    @Test
    void rejectsOutOfRangePaginationBeforeQueryingRepository() {
        assertThatThrownBy(() -> service.list(null, null, 0, 20)).isInstanceOf(BusinessException.class);
        assertThatThrownBy(() -> service.list(null, null, 1, 0)).isInstanceOf(BusinessException.class);
        assertThatThrownBy(() -> service.list(null, null, 1, 51)).isInstanceOf(BusinessException.class);

        verifyNoInteractions(repository);
    }

    @Test
    void blankFiltersAreOmittedAndValidFiltersAreCanonicalized() {
        when(repository.pageGovernanceAssets(null, null, 1, 20)).thenReturn(new Page<>(1, 20));
        when(repository.pageGovernanceAssets("ACTIVE", "AVATAR", 2, 10)).thenReturn(new Page<>(2, 10));

        assertThat(service.list(" ", "\t", 1, 20).items()).isEmpty();
        assertThat(service.list(" active ", " avatar ", 2, 10).items()).isEmpty();

        verify(repository).pageGovernanceAssets(null, null, 1, 20);
        verify(repository).pageGovernanceAssets("ACTIVE", "AVATAR", 2, 10);
    }

    @Test
    void unsupportedStatusAndPurposeAreRejectedWithoutRepositoryAccess() {
        assertThatThrownBy(() -> service.list("unknown", null, 1, 20))
                .isInstanceOf(BusinessException.class);
        assertThatThrownBy(() -> service.list(null, "unknown", 1, 20))
                .isInstanceOf(BusinessException.class);

        verifyNoInteractions(repository);
    }
}
