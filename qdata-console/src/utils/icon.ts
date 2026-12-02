import { type Component } from 'vue'
import {
  PhArchive,
  PhChartLineUp,
  PhRobot,
  PhDatabase,
  PhTreeStructure,
  PhCube,
  PhSquaresFour,
  PhTable,
  PhUsers,
  PhUserGear,
  PhListChecks,
  PhBuildings,
  PhBriefcase,
  PhBookOpen,
  PhSliders,
  PhMegaphone,
  PhFileText,
  PhSignIn,
  PhPulse,
  PhClock,
  PhGauge,
  PhHardDrives,
  PhCode,
  PhPlugs,
  PhTag,
  PhFolder,
  PhFile,
  PhShieldCheck,
  PhChartPie,
  PhKanban,
} from '@phosphor-icons/vue'

/**
 * The backend menu table stores Remix Icon names (e.g. "settings-line",
 * "icon-data-service"). This maps them to Phosphor equivalents — the icon set our
 * design system standardises on — with a deterministic fallback.
 */
const iconMap: Record<string, Component> = {
  'settings-line': PhSliders,
  'slideshow-3-line': PhGauge,
  'slideshow-2-line': PhChartPie,
  'slideshow-4-line': PhPulse,
  'briefcase-2-line': PhBriefcase,
  'user-3-line': PhUsers,
  'group-3-line': PhUserGear,
  'list-view': PhListChecks,
  'contacts-book-line': PhBuildings,
  'node-tree': PhTreeStructure,
  'book-2-line': PhBookOpen,
  'exchange-funds-line': PhSliders,
  'megaphone-line': PhMegaphone,
  'book-marked-line': PhFileText,
  'calendar-schedule-line': PhClock,
  'file-list-2-line': PhHardDrives,
  'code-box-line': PhCode,
  'equalizer-line': PhPlugs,
  'archive-drawer-line': PhArchive,
  'icon-data-service': PhDatabase,
  'icon-data-research-development': PhKanban,
  'icon-call-log': PhFileText,
  'icon-category': PhFolder,
  'shield-check-line': PhShieldCheck,
  'line-chart-line': PhChartLineUp,
  'database-2-line': PhDatabase,
  'robot-line': PhRobot,
  'cube-line': PhCube,
  'table-line': PhTable,
  'price-tag-3-line': PhTag,
  'apps-line': PhSquaresFour,
  'login-box-line': PhSignIn,
}

export function resolveIcon(name?: string): Component {
  if (!name) return PhSquaresFour
  return iconMap[name] || iconMap[name.toLowerCase()] || PhFile
}
