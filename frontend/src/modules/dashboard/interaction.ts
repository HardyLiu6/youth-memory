/** 禁用中的地图开关必须在任何鼠标或键盘分支前直接返回。 */
export function shouldIgnoreMapToggle(disabled: boolean): boolean {
  return disabled
}
