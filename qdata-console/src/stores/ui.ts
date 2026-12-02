import { defineStore } from 'pinia'

const DARK_KEY = 'qdata_console_dark'
const COLLAPSE_KEY = 'qdata_console_sidebar_collapsed'

function applyDark(isDark: boolean) {
  const root = document.documentElement
  root.classList.toggle('dark', isDark)
  root.style.colorScheme = isDark ? 'dark' : 'light'
}

export const useUiStore = defineStore('ui', {
  state: () => ({
    isDark: localStorage.getItem(DARK_KEY) === '1',
    sidebarCollapsed: localStorage.getItem(COLLAPSE_KEY) === '1',
  }),
  actions: {
    init() {
      applyDark(this.isDark)
    },
    toggleDark() {
      this.isDark = !this.isDark
      localStorage.setItem(DARK_KEY, this.isDark ? '1' : '0')
      applyDark(this.isDark)
    },
    toggleSidebar() {
      this.sidebarCollapsed = !this.sidebarCollapsed
      localStorage.setItem(COLLAPSE_KEY, this.sidebarCollapsed ? '1' : '0')
    },
  },
})
