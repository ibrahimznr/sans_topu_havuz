/** @type {import('tailwindcss').Config} */
const palette = require("tailwindcss/colors");

// Tema renkleri CSS değişkeninden gelir (src/theme.css): açık temada slate ölçeği tersine döner,
// vurgu renklerinin açık tonları koyulaşır. Böylece bileşenlerdeki sınıflar iki temada da çalışır.
const themed = (name) => `rgb(var(--${name}) / <alpha-value>)`;
const SLATE = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950];
const ACCENT_SHADES = [100, 200, 300, 400];
const accent = (name) => ({
  ...palette[name],
  ...Object.fromEntries(ACCENT_SHADES.map((n) => [n, themed(`${name}-${n}`)])),
});

module.exports = {
    // `overline` is a Tailwind utility; without this an app's own eyebrow-label class draws a line above the text.
    blocklist: ["overline"],
    darkMode: ["class"],
    content: [
    "./src/**/*.{js,jsx,ts,tsx}",
    "./public/index.html"
  ],
  theme: {
    extend: {
      borderRadius: {
        lg: 'var(--radius)',
        md: 'calc(var(--radius) - 2px)',
        sm: 'calc(var(--radius) - 4px)'
      },
      colors: {
        slate: Object.fromEntries(SLATE.map((n) => [n, themed(`slate-${n}`)])),
        amber: accent("amber"),
        emerald: accent("emerald"),
        rose: accent("rose"),
        red: accent("red"),
        blue: accent("blue"),
        // her iki temada koyu kalan yazı (amber/yeşil düğmelerin üstünde)
        ink: "#0b0f19",
        page: themed("page"), // sayfa zemini
        dock: themed("dock"), // kupon kutusu zemini
        background: 'hsl(var(--background))',
        foreground: 'hsl(var(--foreground))',
        card: {
          DEFAULT: 'hsl(var(--card))',
          foreground: 'hsl(var(--card-foreground))'
        },
        popover: {
          DEFAULT: 'hsl(var(--popover))',
          foreground: 'hsl(var(--popover-foreground))'
        },
        primary: {
          DEFAULT: 'hsl(var(--primary))',
          foreground: 'hsl(var(--primary-foreground))'
        },
        secondary: {
          DEFAULT: 'hsl(var(--secondary))',
          foreground: 'hsl(var(--secondary-foreground))'
        },
        muted: {
          DEFAULT: 'hsl(var(--muted))',
          foreground: 'hsl(var(--muted-foreground))'
        },
        accent: {
          DEFAULT: 'hsl(var(--accent))',
          foreground: 'hsl(var(--accent-foreground))'
        },
        destructive: {
          DEFAULT: 'hsl(var(--destructive))',
          foreground: 'hsl(var(--destructive-foreground))'
        },
        border: 'hsl(var(--border))',
        input: 'hsl(var(--input))',
        ring: 'hsl(var(--ring))',
        chart: {
          '1': 'hsl(var(--chart-1))',
          '2': 'hsl(var(--chart-2))',
          '3': 'hsl(var(--chart-3))',
          '4': 'hsl(var(--chart-4))',
          '5': 'hsl(var(--chart-5))'
        }
      },
      keyframes: {
        'accordion-down': {
          from: {
            height: '0'
          },
          to: {
            height: 'var(--radix-accordion-content-height)'
          }
        },
        'accordion-up': {
          from: {
            height: 'var(--radix-accordion-content-height)'
          },
          to: {
            height: '0'
          }
        }
      },
      animation: {
        'accordion-down': 'accordion-down 0.2s ease-out',
        'accordion-up': 'accordion-up 0.2s ease-out'
      }
    }
  },
  plugins: [require("tailwindcss-animate")],
};