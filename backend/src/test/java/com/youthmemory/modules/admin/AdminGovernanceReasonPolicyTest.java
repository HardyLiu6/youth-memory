package com.youthmemory.modules.admin;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.youthmemory.common.exception.BusinessException;
import com.youthmemory.modules.admin.service.AdminGovernanceReasonPolicy;
import org.junit.jupiter.api.Test;

class AdminGovernanceReasonPolicyTest {

    @org.junit.jupiter.params.ParameterizedTest
    @org.junit.jupiter.params.provider.ValueSource(strings = {"REJECT", "DISABLE", "HIDE", "DELETE"})
    void requiresNonBlankReasonForDestructiveActions(String action) {
        assertThatThrownBy(() -> AdminGovernanceReasonPolicy.require(action, "   "))
                .isInstanceOf(BusinessException.class)
                .hasMessage("REJECT".equals(action) ? "拒绝审核必须填写原因" : "请填写操作原因");
    }

    @org.junit.jupiter.params.ParameterizedTest
    @org.junit.jupiter.params.provider.ValueSource(strings = {"APPROVE", "ENABLE", "RESTORE"})
    void permitsBlankReasonForReversibleActions(String action) {
        assertThat(AdminGovernanceReasonPolicy.require(action, "   ")).isEmpty();
    }

    @Test
    void trimsReasonBeforeReturningIt() {
        assertThat(AdminGovernanceReasonPolicy.require("HIDE", "  例行治理  ")).isEqualTo("例行治理");
    }

    @Test
    void rejectsReasonsLongerThanTheSharedLimit() {
        assertThatThrownBy(() -> AdminGovernanceReasonPolicy.require("DELETE", "x".repeat(201)))
                .isInstanceOf(BusinessException.class)
                .hasMessage("操作原因长度不能超过 200 个字符");
    }
}
