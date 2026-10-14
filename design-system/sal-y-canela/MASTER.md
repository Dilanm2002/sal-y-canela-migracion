# Design System Master File

> **LOGIC:** When building a specific page, first check `design-system/pages/[page-name].md`.
> If that file exists, its rules **override** this Master file.
> If not, strictly follow the rules below.

---

**Project:** Sal y Canela
**Generated:** 2026-10-13 12:18:10
**Category:** Restaurant/Food Service

---

## Global Rules

### Color Palette

> **OVERRIDE DE MARCA (manda sobre la sugerencia automática roja/dorada):** la paleta y las
> tipografías son las REALES de Sal y Canela, tomadas de `Sal-y-Canela/assets/styles.css`
> (sitio en producción). La estructura de componentes es la de DescubreEC.

| Role | Hex | CSS Variable (base.css) |
|------|-----|--------------|
| Marca oscura (header, sidebar admin, encabezados de tabla) | `#3B1A08` | `--brown-dark` |
| Header público | `#2A1006` | — |
| Barra de categorías | `#4A1E08` | — |
| Café medio | `#6B3015` | `--brown-mid` |
| Canela (acento, precios, badges) | `#C8561A` | `--cinnamon` |
| Canela claro (botón "Ordenar", hover) | `#E07B3A` | `--cinnamon-lt` |
| Primario de botones/enlaces (contraste ≥ 4.5:1 sobre blanco) | `#A9481A` | `--primary` |
| Fondo | `#FDF6EE` | `--cream` |
| Fondo secundario | `#F4E8D6` | `--cream-dk` |
| Texto | `#2C1505` | `--text` |
| Texto secundario | `#7A5640` | `--text-muted` |
| Bordes | `#E0C9B0` | `--border` |
| Colores por categoría | `cat_color` de la base (`--cat-c`) | — |

**Color Notes:** cálidos de café/canela/crema; nada de teal (DescubreEC) ni rojo/dorado genérico.

### Typography

- **Marca y títulos de sección:** Dancing Script (700) — "Sal y Canela", "Platos Destacados", "Catálogo de Productos", títulos de modal
- **Interfaz y cuerpo:** Inter (400/500/600/700/800)

**CSS Import:**
```css
@import url('https://fonts.googleapis.com/css2?family=Dancing+Script:wght@600;700&family=Inter:wght@400;500;600;700;800&display=swap');
```

### Referencias visuales obligatorias (copiar del HTML estático)

- **Login/registro:** MODAL (no página), cabecera café oscuro con "Sal y Canela" en Dancing Script + "RESTAURANTE ARTESANAL", pestañas "Iniciar Sesión" / "Registrarse" (subrayado canela en la activa), campos USUARIO y CONTRASEÑA con fondo crema, botón "Ingresar" canela a ancho completo. Botón de Google opcional (oculto por defecto).
- **Catálogo admin (Productos):** grupos por categoría con franja horizontal del color de la categoría + contador; cuadrícula de tarjetas con imagen (o ícono de plato), nombre, precio canela; insignias "Oculto" (tarjeta en gris) y "Nuevo"; overlay de acciones al pasar/tocar (patrón DescubreEC).
- **Inicio público:** hero con foto, título en Dancing Script ("Sabor que / enamora el alma"), barra de categorías con "Destacados" primero y bordes del color de cada categoría, tarjetas de plato con insignia de categoría, precio y botón "+ Ordenar", sección Contáctanos.
- **Panel admin:** sidebar café oscuro con grupos GENERAL/NEGOCIO/PERSONAS/ANÁLISIS e íconos lucide, ítem activo canela, título de página en Dancing Script, chip del usuario arriba a la derecha.

### Spacing Variables

| Token | Value | Usage |
|-------|-------|-------|
| `--space-xs` | `4px` / `0.25rem` | Tight gaps |
| `--space-sm` | `8px` / `0.5rem` | Icon gaps, inline spacing |
| `--space-md` | `16px` / `1rem` | Standard padding |
| `--space-lg` | `24px` / `1.5rem` | Section padding |
| `--space-xl` | `32px` / `2rem` | Large gaps |
| `--space-2xl` | `48px` / `3rem` | Section margins |
| `--space-3xl` | `64px` / `4rem` | Hero padding |

### Shadow Depths

| Level | Value | Usage |
|-------|-------|-------|
| `--shadow-sm` | `0 1px 2px rgba(0,0,0,0.05)` | Subtle lift |
| `--shadow-md` | `0 4px 6px rgba(0,0,0,0.1)` | Cards, buttons |
| `--shadow-lg` | `0 10px 15px rgba(0,0,0,0.1)` | Modals, dropdowns |
| `--shadow-xl` | `0 20px 25px rgba(0,0,0,0.15)` | Hero images, featured cards |

---

## Component Specs

### Buttons

```css
/* Primary Button */
.btn-primary {
  background: #CA8A04;
  color: white;
  padding: 12px 24px;
  border-radius: 8px;
  font-weight: 600;
  transition: all 200ms ease;
  cursor: pointer;
}

.btn-primary:hover {
  opacity: 0.9;
  transform: translateY(-1px);
}

/* Secondary Button */
.btn-secondary {
  background: transparent;
  color: #DC2626;
  border: 2px solid #DC2626;
  padding: 12px 24px;
  border-radius: 8px;
  font-weight: 600;
  transition: all 200ms ease;
  cursor: pointer;
}
```

### Cards

```css
.card {
  background: #FEF2F2;
  border-radius: 12px;
  padding: 24px;
  box-shadow: var(--shadow-md);
  transition: all 200ms ease;
  cursor: pointer;
}

.card:hover {
  box-shadow: var(--shadow-lg);
  transform: translateY(-2px);
}
```

### Inputs

```css
.input {
  padding: 12px 16px;
  border: 1px solid #E2E8F0;
  border-radius: 8px;
  font-size: 16px;
  transition: border-color 200ms ease;
}

.input:focus {
  border-color: #DC2626;
  outline: none;
  box-shadow: 0 0 0 3px #DC262620;
}
```

### Modals

```css
.modal-overlay {
  background: rgba(0, 0, 0, 0.5);
  backdrop-filter: blur(4px);
}

.modal {
  background: white;
  border-radius: 16px;
  padding: 32px;
  box-shadow: var(--shadow-xl);
  max-width: 500px;
  width: 90%;
}
```

---

## Style Guidelines

**Style:** Vibrant & Block-based

**Keywords:** Bold, energetic, playful, block layout, geometric shapes, high color contrast, duotone, modern, energetic

**Best For:** Startups, creative agencies, gaming, social media, youth-focused, entertainment, consumer

**Key Effects:** Large sections (48px+ gaps), animated patterns, bold hover (color shift), scroll-snap, large type (32px+), 200-300ms

### Page Pattern

**Pattern Name:** Hero-Centric + Conversion

- **CTA Placement:** Above fold
- **Section Order:** Hero > Features > CTA

---

## Anti-Patterns (Do NOT Use)

- ❌ Low-quality imagery
- ❌ Outdated hours

### Additional Forbidden Patterns

- ❌ **Emojis as icons** — Use SVG icons (Heroicons, Lucide, Simple Icons)
- ❌ **Missing cursor:pointer** — All clickable elements must have cursor:pointer
- ❌ **Layout-shifting hovers** — Avoid scale transforms that shift layout
- ❌ **Low contrast text** — Maintain 4.5:1 minimum contrast ratio
- ❌ **Instant state changes** — Always use transitions (150-300ms)
- ❌ **Invisible focus states** — Focus states must be visible for a11y

---

## Pre-Delivery Checklist

Before delivering any UI code, verify:

- [ ] No emojis used as icons (use SVG instead)
- [ ] All icons from consistent icon set (Heroicons/Lucide)
- [ ] `cursor-pointer` on all clickable elements
- [ ] Hover states with smooth transitions (150-300ms)
- [ ] Light mode: text contrast 4.5:1 minimum
- [ ] Focus states visible for keyboard navigation
- [ ] `prefers-reduced-motion` respected
- [ ] Responsive: 375px, 768px, 1024px, 1440px
- [ ] No content hidden behind fixed navbars
- [ ] No horizontal scroll on mobile
