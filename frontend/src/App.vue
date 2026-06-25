<script setup lang="ts">
import { onLaunch, onShow, onHide } from "@dcloudio/uni-app";
onLaunch(() => {
  // 不输出敏感信息到控制台（安全准则 §3）
});
onShow(() => {});
onHide(() => {});
</script>
<style lang="scss">
@use './styles/theme.scss';
@use './styles/global.scss';
@use './styles/animations.scss';
</style>
