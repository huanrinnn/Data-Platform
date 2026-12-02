import type { GlobalThemeOverrides } from 'naive-ui'

/**
 * Naive UI theme bridge.
 * Every value here mirrors a CSS token in src/styles/tokens.css so components and
 * hand-written Tailwind markup never drift apart.
 */
export const themeOverrides: GlobalThemeOverrides = {
  common: {
    primaryColor: '#1E40AF',
    primaryColorHover: '#2563EB',
    primaryColorPressed: '#1B3796',
    primaryColorSuppl: '#2563EB',
    infoColor: '#2563EB',
    successColor: '#059669',
    warningColor: '#D97706',
    errorColor: '#DC2626',

    textColorBase: '#0F172A',
    textColor1: '#0F172A',
    textColor2: '#334155',
    textColor3: '#64748B',
    placeholderColor: '#94A3B8',

    borderColor: '#E2E8F0',
    dividerColor: '#E2E8F0',
    hoverColor: '#F1F5F9',

    bodyColor: '#F8FAFC',
    cardColor: '#FFFFFF',
    modalColor: '#FFFFFF',
    popoverColor: '#FFFFFF',
    tableColor: '#FFFFFF',
    inputColor: '#FFFFFF',

    borderRadius: '8px',
    borderRadiusSmall: '6px',

    fontFamily:
      'Inter, "Noto Sans SC", "PingFang SC", "Microsoft YaHei", system-ui, sans-serif',
    fontFamilyMono: '"Fira Code", "JetBrains Mono", ui-monospace, Consolas, monospace',
    fontSize: '14px',
    fontSizeMini: '12px',
    fontSizeTiny: '12px',
    fontSizeSmall: '13px',
    fontSizeMedium: '14px',
    fontSizeLarge: '15px',
    fontSizeHuge: '20px',

    heightTiny: '24px',
    heightSmall: '28px',
    heightMedium: '32px',
    heightLarge: '38px',
    heightHuge: '44px',

    lineHeight: '1.5715',
  },
  DataTable: {
    thColor: '#F8FAFC',
    thTextColor: '#334155',
    thFontWeight: '600',
    tdColorHover: '#F8FAFC',
    thPaddingSmall: '8px 12px',
    tdPaddingSmall: '8px 12px',
    borderColor: '#E2E8F0',
    borderRadius: '8px',
    fontSizeSmall: '13px',
  },
  Card: {
    borderRadius: '10px',
    paddingSmall: '16px',
    color: '#FFFFFF',
    borderColor: '#E2E8F0',
  },
  Input: {
    borderRadius: '8px',
  },
  Button: {
    borderRadiusMedium: '8px',
    fontWeight: '500',
  },
  Drawer: {
    color: '#FFFFFF',
    borderRadius: '10px',
  },
  Menu: {
    itemHeight: '36px',
    itemColorActive: '#EEF3FF',
    itemColorActiveHover: '#DCE6FE',
    itemColorActiveCollapsed: '#EEF3FF',
    itemTextColorActive: '#1E40AF',
    itemTextColorActiveHover: '#1E40AF',
    itemTextColorChildActive: '#1E40AF',
    itemIconColorActive: '#1E40AF',
    itemIconColorActiveHover: '#1E40AF',
    itemIconColorChildActive: '#1E40AF',
    itemBorderRadius: '8px',
    arrowColorActive: '#1E40AF',
  },
  Tag: {
    borderRadius: '6px',
  },
  Form: {
    labelTextColor: '#334155',
    labelFontWeight: '500',
  },
  Descriptions: {
    thColor: '#F8FAFC',
    thTextColor: '#334155',
  },
  Tree: {
    nodeTextColor: '#0F172A',
    nodeTextColorSelected: '#1E40AF',
    nodeColorActive: '#EEF3FF',
  },
  Pagination: {
    itemBorderRadius: '6px',
  },
  Tabs: {
    tabTextColorActiveLine: '#1E40AF',
    barColor: '#1E40AF',
  },
}
