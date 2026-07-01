<template>
  <view />
</template>

<script setup lang="ts">
// 旧入口保留作兼容：统一跳转到单页认证入口
uni.redirectTo({ url: '/pages/auth/index?view=register' })
</script>
