/** 公开预览中可互斥展示的面板。 */
export type PreviewPane = 'info' | 'foodmap' | 'contact'

/** 公开预览标签的稳定显示顺序。 */
export const PREVIEW_PANES: readonly PreviewPane[] = ['info', 'foodmap', 'contact']

export interface PreviewTabKeyboardEvent {
  readonly key: string
  preventDefault(): void
}

export interface PreviewTabKeyboardActions {
  selectPane(pane: PreviewPane): void
  focusTab(pane: PreviewPane): void
}

/**
 * 根据 WAI-ARIA 标签键盘操作解析下一个公开预览面板。
 *
 * @returns 未处理的按键返回 null。
 */
export function getPreviewPaneAfterKey(
  currentPane: PreviewPane,
  key: string,
): PreviewPane | null {
  const currentIndex = PREVIEW_PANES.indexOf(currentPane)

  switch (key) {
    case 'ArrowLeft':
      return PREVIEW_PANES[(currentIndex + PREVIEW_PANES.length - 1) % PREVIEW_PANES.length]
    case 'ArrowRight':
      return PREVIEW_PANES[(currentIndex + 1) % PREVIEW_PANES.length]
    case 'Home':
      return PREVIEW_PANES[0]
    case 'End':
      return PREVIEW_PANES[PREVIEW_PANES.length - 1]
    case 'Enter':
    case ' ':
      return currentPane
    default:
      return null
  }
}

/**
 * 激活公开预览标签，并把焦点同步到被激活的真实标签元素。
 *
 * DOM 聚焦由调用方注入，避免此纯交互模块依赖页面或浏览器实现。
 */
export function handlePreviewTabKeydown(
  event: PreviewTabKeyboardEvent,
  currentPane: PreviewPane,
  actions: PreviewTabKeyboardActions,
): void {
  const nextPane = getPreviewPaneAfterKey(currentPane, event.key)
  if (!nextPane) return

  event.preventDefault()
  actions.selectPane(nextPane)
  actions.focusTab(nextPane)
}
