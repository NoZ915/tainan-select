import { createTheme, Notification } from '@mantine/core'

// 通知沿用各處傳入的 red／green／orange／blue 語意，改成貼近專案的配色。
const NOTIFICATION_ACCENT_COLORS: Record<string, string> = {
  red: 'var(--mantine-color-brick-red-6)',
  green: '#2f7d4a',
  orange: '#f08c00',
  blue: '#111827',
}

const BRICK_RED = [
  '#ffeded',
  '#f5dad9',
  '#e8b3b1',
  '#dc8986',
  '#d16662',
  '#cb504a',
  '#c9443e',
  '#b23631',
  '#9f2e2a',
  '#8c2422'
] as const

export const theme = createTheme({
  primaryColor: 'brick-red', // 自訂顏色名稱
  colors: {
    'brick-red': BRICK_RED,
    // 各處的 color='red'、錯誤狀態與 --mantine-color-red-* 統一改用專案的磚紅色。
    red: BRICK_RED,
  },
  fontFamily:
    'Verdana, "Noto Sans TC", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif, "Apple Color Emoji", "Segoe UI Emoji", "Segoe UI Symbol"',
  components: {
    Pagination: {
      styles: {
        control: {
          border: '2px solid black',
        },
      },
    },
    Notification: Notification.extend({
      vars: (_theme, props) => ({
        root: {
          '--notification-color': props.color
            ? NOTIFICATION_ACCENT_COLORS[props.color]
            : undefined,
        },
      }),
      styles: {
        root: {
          border: '2px solid black',
          borderRadius: '10px',
          boxShadow: '4px 4px 0 black',
        },
        title: {
          fontWeight: 700,
          color: 'black',
        },
        description: {
          color: '#4b5563',
        },
      },
    }),
    Modal: {
      styles: {
        content: {
          border: '2px solid black',
          boxShadow: '6px 6px 0 black',
          borderRadius: '12px',
        },
        header: {
          borderBottom: '1px solid #e5e7eb',
          paddingBottom: '12px',
          marginBottom: '4px',
        },
        title: {
          fontWeight: 700,
          fontSize: '1rem',
        },
      },
    },
  },
})