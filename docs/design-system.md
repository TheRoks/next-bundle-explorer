# Dashboard design system

The dashboard uses a restrained, local developer-workspace aesthetic. The
system font stack keeps the interface available offline. Monospace is reserved
for paths and numeric measurements.

## Foundations

| Token                                    | Purpose                                  |
| ---------------------------------------- | ---------------------------------------- |
| `--ink`, `--muted`                       | Primary and supporting text              |
| `--surface`, `--surface-muted`, `--line` | Surfaces, secondary areas and boundaries |
| `--purple`, `--purple-soft`              | Selection, focus and primary actions     |
| `--orange`, `--orange-soft`              | Increases and investigation warnings     |
| `--green`                                | Decreases and positive status            |
| `--space-1` through `--space-6`          | 4–32 px spacing scale                    |
| `--mono`                                 | Paths and tabular numbers                |

Use visible labels alongside semantic color, preserve keyboard focus and
support both themes. Honor reduced-motion preferences. Avoid external fonts
and assets in the local dashboard.

## Visual review

The [usage guide](usage.md) includes screenshots from synthetic data. Regenerate
them with `pnpm docs:screenshots` after installing Playwright Chromium.

## Workspace hierarchy

The workspace heading identifies the current task and keeps the mode switch
alongside it when space permits. A restrained violet accent marks selection
and focus. Neutral surfaces separate controls, summaries and investigation
panels. Warning and positive colors retain their existing evidence meanings.
The interface uses system fonts and works offline in both themes.

## Spatial inspection

The optional Three.js landscape uses a subtle grid, outlined blocks and a
highlight on hover. Height represents reported package attribution. Drag
horizontally to rotate, use the rotation buttons, or reset the view. The ranked
package list remains available without WebGL and provides keyboard access to
the same package details. The scene loads only when opened and releases GPU
resources when closed. No continuous animation runs.
