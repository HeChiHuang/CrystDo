// 首帧前定主题，避免浅色主题闪一下深色背景。
// 必须写成独立文件：index.html 的 CSP 是 script-src 'self'，内联脚本会被拦。
try {
  if (localStorage.getItem('hl.theme') === 'light') {
    document.documentElement.classList.remove('dark')
  }
} catch (e) {
  /* localStorage 被禁用时保持默认的深色 */
}
