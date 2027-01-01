/**
 * dsh-panel-fold: keep the sidebar's global-panel block folded into 更多.
 *
 * DSH renders one row per global panel above the session list. The built-in pin
 * button on a hovered row moves that panel into the More menu, but the choice
 * lives in an in-memory store, so every reload restores all rows. This client
 * module persists the folded panel labels in localStorage, re-applies the
 * built-in unpin button on every boot, and stays in sync when the user pins or
 * unpins a panel by hand.
 *
 * `state.hidden` is the single source of truth: every remember/forget updates it
 * together with localStorage, so a poll that runs right after a pin click never
 * re-folds the panel the user just pinned.
 *
 * The built-in Plugins launcher is a fixed panel: DSH never offers an unpin
 * button for it and always omits it from More. This module folds that row too
 * (moving it out of the sidebar with an attribute/inline display) and registers
 * its own row at the top of the More menu through `sidebar.panellist.actions`.
 */
window.__ModuleLoader__.load({
  id: 'dsh-panel-fold',
  factory(require) {
    var STORAGE_KEY = 'dsh-panel-fold:hidden-panels:v1'
    var ENTRY = /panelEntry$/
    var ROW = /panelRow$/
    var UNPIN = /panelUnpin$/
    var PIN_BUTTON = /pinButton$/
    var ENTRY_TITLE = /entryTitle$/
    var MAX_APPLY = 48
    var PLUGIN_PANEL_ID = 'plugins'
    var PLUGIN_LABELS = ['插件', 'Plugins', 'プラグイン', 'Complementos', 'Плагины', 'Plug-ins']
    var HIDDEN_PLUGIN_ATTR = 'data-dsh-panel-fold-hidden'
    var PINWHEEL_PATHS = [
      'M7.84457 5.06199C11.6605 4.93876 14.7962 6.14848 14.8484 7.76397C14.8875 8.97461 13.1838 10.0696 10.7215 10.5942',
      'M5.12742 8.07731C5.00419 4.26138 6.21391 1.12568 7.8294 1.07351C9.04004 1.03441 10.135 2.73808 10.6596 5.20037',
      'M8.02457 10.6802C4.20865 10.8034 1.07294 9.5937 1.02077 7.97821C0.981678 6.76758 2.68535 5.67262 5.14763 5.14798',
      'M10.7476 7.89535C10.8708 11.7113 9.66109 14.847 8.0456 14.8991C6.83496 14.9382 5.74 13.2346 5.21536 10.7723',
    ]
    var CHECK_PATH = 'M2.25 8.5L5.49732 11.7473C5.90519 12.1552 6.57263 12.1344 6.95426 11.7018L13.75 4'
    var PIN_SHAPE_PATH = 'M9.96976 1.70572L13.1554 3.93629L10.9019 8.12317L11.5158 11.605L10.7192 12.7427L2.52767 7.00693L3.3243 5.86922L6.80612 5.25528L9.96976 1.70572Z'
    var PIN_TIP_PATH = 'M6.05285 9.47511C6.27284 9.16094 6.70586 9.08458 7.02003 9.30457C7.3342 9.52455 7.41055 9.95757 7.19057 10.2717L3.98587 14.4708L3.21223 13.9291L6.05285 9.47511Z'
    var PLUGIN_PINNED_KEY = 'dsh-panel-fold:plugin-pinned:v1'
    var PLUGIN_ENTRY_ATTR = 'data-dsh-panel-fold-plugin-entry'
    var PLUGIN_UNPIN_ATTR = 'data-dsh-panel-fold-plugin-unpin'
    var PLUGIN_UNPIN_CLASS = 'dsh-panel-fold-unpin'
    var MORE_PIN_CLASS = 'dsh-panel-fold-more-pin'
    var FLUID_WIDTH_STYLE_ID = 'dsh-panel-fold-fluid-chat'
    var PLUGIN_STYLE_ID = 'dsh-panel-fold-plugin-control'
    var PLUGIN_CSS = [
      '.dsh-panel-fold-unpin {',
      '  position: absolute; right: 0; top: 2px; display: inline-flex; align-items: center; justify-content: center;',
      '  width: 28px; height: 28px; padding: 0; border: 0; border-radius: var(--dsw-radius-sm);',
      '  background: transparent; color: var(--dsw-alias-label-caption); cursor: pointer;',
      '}',
      '.dsh-panel-fold-unpin:hover { color: var(--dsw-alias-label-primary); }',
      '.dsh-panel-fold-unpin:focus-visible {',
      '  outline: var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary));',
      '  outline-offset: -2px;',
      '}',
      '@media (hover: hover) {',
      '  .dsh-panel-fold-unpin { opacity: 0; }',
      '  [data-dsh-panel-fold-plugin-entry="plugins"]:hover .dsh-panel-fold-unpin,',
      '  [data-dsh-panel-fold-plugin-entry="plugins"]:has(:focus-visible) .dsh-panel-fold-unpin { opacity: 1; }',
      '}',
      '.dsh-panel-fold-more-pin {',
      '  width: 22px; height: 22px; padding: 0; border: 0; border-radius: var(--dsw-radius-sm);',
      '  background: transparent; color: var(--dsw-alias-label-tertiary); cursor: pointer;',
      '  display: inline-flex; align-items: center; justify-content: center;',
      '}',
      '.dsh-panel-fold-more-pin:hover { color: var(--dsw-alias-label-primary); background: transparent; }',
    ].join('\n')
    /*
     * Make the main conversation column fill the space left of the window
     * instead of staying inside DSH's draggable max-width. DSH derives the
     * composer width, the bubble cap and the session-panel end reserve from
     * --dsh-chat-content-width-resolved, so overriding that one length keeps
     * all of them consistent.
     *
     * DSH's transcript side gutter is composer clearance + 16px. Keeping the
     * clearance at 48px gives the transcript its 64px gutters. The composer is
     * narrowed separately: its card uses the same 64px side inset as the
     * transcript column, so the input box no longer overhangs the content above.
     * With the session panel pinned, C = viewport - 412px leaves exactly the
     * 64px gutter + 348px the panel asks for (40px clear + 300px panel + 8px
     * edge). That value also keeps DSH's dock probe satisfied, so the panel
     * stays docked and the transcript/composer grow/shrink beside it.
     * Below 1072px the extra term makes C huge: the transcript fills the full
     * width and the built-in probe drops the panel to its narrow-window
     * behaviour instead of letting it squeeze the conversation to nothing.
     *
     * The new-session hero uses the same composer but keeps it inside
     * dsh-claude-style's 720px-capped stack. Widening that stack would move the
     * greeting and overview panel too, so only the composer host root is
     * widened on the hero phase and its card cap is lifted. The hero workspace
     * row (workspace and mode selectors) is widened to exactly the same
     * composer width and centered on the same axis, so its first control
     * aligns with the input's left edge instead of the 720px stack's indented
     * edge. The hero phase has its own resolved content width (832px) and the
     * composer DOM resets the conversation viewport variable, so the
     * full-width length is computed on the conversation root and inherited as
     * a private custom property.
     */
    var FLUID_TRANSCRIPT_GUTTER = 64
    var FLUID_COMPOSER_CLEARANCE = FLUID_TRANSCRIPT_GUTTER - 16
    // The viewport custom property is rounded to whole pixels; the hero seat
    // can end on a half pixel, so account for that when filling its width.
    var FLUID_VIEWPORT_ROUNDING = 0.5
    // Composer card width when no docked panel shrinks the column: the same
    // 64px side inset as the transcript column above it.
    var FLUID_COMPOSER_FULL_WIDTH = 'calc(var(--dsh-conversation-viewport-width) - ' + (FLUID_TRANSCRIPT_GUTTER * 2 + FLUID_VIEWPORT_ROUNDING) + 'px)'
    var FLUID_PANEL_RESERVE = 348
    var FLUID_DOCK_DEDUCTION = FLUID_COMPOSER_CLEARANCE + 16 + FLUID_PANEL_RESERVE
    var FLUID_MIN_COLUMN = 660
    var FLUID_DOCK_MIN_VIEWPORT = FLUID_DOCK_DEDUCTION + FLUID_MIN_COLUMN
    // The dsh-claude-style mascot is pinned to the composer's right edge and
    // overlaps the right-aligned change/context readouts. Nudge the whole
    // mascot root (sprite, hit area and speech bubble) left without touching
    // its animation transforms or the composer geometry.
    var MASCOT_LEFT_SHIFT_PX = 20
    // DSH's composer input starts at one 24px line and grows with its content.
    // Reserve two lines before typing so the empty composer has a taller,
    // steadier target; the native auto-grow still takes over beyond two lines.
    var COMPOSER_DEFAULT_LINES = 2
    var COMPOSER_LINE_HEIGHT_PX = 24
    var COMPOSER_MIN_INPUT_HEIGHT_PX = COMPOSER_DEFAULT_LINES * COMPOSER_LINE_HEIGHT_PX
    var FLUID_WIDTH_CSS = [
      '[data-conversation-content][data-conversation-variant="main"] {',
      '  --dsh-composer-side-clearance: ' + FLUID_COMPOSER_CLEARANCE + 'px !important;',
      '  --dsh-panel-fold-composer-width: ' + FLUID_COMPOSER_FULL_WIDTH + ';',
      '}',
      '[data-conversation-content][data-conversation-variant="main"][data-content-phase="hero"] [data-dsh-claude-part~="composer-hero"] [data-dsh-claude-holds~="composer-card"][data-dsh-claude-part="host-root"] {',
      '  align-self: center !important;',
      '  width: var(--dsh-panel-fold-composer-width) !important;',
      '  max-width: none !important;',
      '}',
      '[data-conversation-content][data-conversation-variant="main"][data-content-phase="hero"] [data-dsh-claude-part~="composer-hero"] [data-dsh-claude-holds~="composer-card"][data-dsh-claude-part="host-root"] [data-composer-card] {',
      '  width: 100% !important;',
      '  max-width: 100% !important;',
      '}',
      '[data-conversation-content][data-conversation-variant="main"][data-content-phase="hero"] [data-dsh-claude-part~="composer-hero"] > [data-dsh-claude-part~="hero-workspace-row"] {',
      '  align-self: center !important;',
      '  width: var(--dsh-panel-fold-composer-width) !important;',
      '  max-width: none !important;',
      '  padding-left: 0 !important;',
      '  padding-right: 0 !important;',
      '}',
      '[data-conversation-content][data-conversation-variant="main"][data-content-phase="active"] {',
      '  --dsh-chat-content-width-resolved: 100000px !important;',
      '  --dsh-panel-fold-composer-width: min(var(--dsh-chat-content-width-resolved), ' + FLUID_COMPOSER_FULL_WIDTH + ');',
      '}',
      '[data-conversation-content][data-conversation-variant="main"][data-content-phase="active"][data-session-panel-reserve] {',
      '  --dsh-chat-content-width-resolved: calc(',
      '    var(--dsh-conversation-viewport-width) - ' + FLUID_DOCK_DEDUCTION + 'px',
      '    + max(0px, ' + FLUID_DOCK_MIN_VIEWPORT + 'px - var(--dsh-conversation-viewport-width)) * 100000',
      '  ) !important;',
      '}',
      '[data-conversation-content][data-conversation-variant="main"][data-content-phase="active"] [data-composer-card] {',
      '  width: var(--dsh-panel-fold-composer-width) !important;',
      '  max-width: 100% !important;',
      '}',
      '[data-conversation-content][data-conversation-variant="main"] [data-width-handle] {',
      '  display: none !important;',
      '}',
      'body[data-dsh-claude-style] .dsh-claude-crab,',
      'body[data-dsh-claude-style] .dsh-claude-deepy,',
      'body[data-dsh-claude-style] .dsh-claude-whalegirl,',
      'body[data-dsh-claude-style] .dsh-claude-pack {',
      '  transform: translateX(-' + MASCOT_LEFT_SHIFT_PX + 'px) !important;',
      '}',
      '[data-composer-card] [data-composer-input] {',
      '  min-height: ' + COMPOSER_MIN_INPUT_HEIGHT_PX + 'px !important;',
      '}',
    ].join('\n')

    /** Label/visibility of the moved Plugins launcher, shared with the More row. */
    var observedPluginLabel = ''
    var pluginMoved = false
    /** Live state and rescan hook while the sidebar plugin is mounted. */
    var runtime = null

    /** Whether one of the element's class tokens matches the pattern. */
    function hasToken(element, pattern) {
      if (!element || element.nodeType !== 1) return false
      var className = element.className
      if (typeof className !== 'string' || !className) return false
      var tokens = className.split(/\s+/)
      for (var index = 0; index < tokens.length; index += 1) {
        if (pattern.test(tokens[index])) return true
      }
      return false
    }

    function isElement(value) {
      return !!value && value.nodeType === 1
    }

    function readHidden() {
      try {
        var raw = window.localStorage.getItem(STORAGE_KEY)
        if (raw === null) return null
        var parsed = JSON.parse(raw)
        if (!parsed || Object.prototype.toString.call(parsed.hidden) !== '[object Array]') return null
        return parsed.hidden.filter(function (label) { return typeof label === 'string' })
      } catch (error) {
        return null
      }
    }

    function writeHidden(hidden) {
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ version: 1, hidden: hidden }))
      } catch (error) {
        // A full or blocked storage keeps the page working for this visit only.
      }
    }

    function readPluginPinned() {
      try {
        var raw = window.localStorage.getItem(PLUGIN_PINNED_KEY)
        if (raw === null) return false
        var parsed = JSON.parse(raw)
        return !!(parsed && parsed.pinned === true)
      } catch (error) {
        return false
      }
    }

    function writePluginPinned(pinned) {
      try {
        window.localStorage.setItem(PLUGIN_PINNED_KEY, JSON.stringify({ version: 1, pinned: !!pinned }))
      } catch (error) {
        // A full or blocked storage keeps the page working for this visit only.
      }
    }

    /** Keep 插件 in the sidebar when the user pins it from More. */
    function setPluginPinned(pinned) {
      var next = !!pinned
      writePluginPinned(next)
      if (!runtime) return
      runtime.state.pluginPinned = next
      runtime.refresh()
    }

    function pinLabelFor(label) {
      return /[\u3400-\u9fff]/.test(label) ? '将' + label + '固定到侧边栏' : 'Pin ' + label + ' to sidebar'
    }

    function unpinLabelFor(label) {
      return /[\u3400-\u9fff]/.test(label) ? '从侧边栏取消固定' + label : 'Unpin ' + label + ' from sidebar'
    }

    function remember(state, label) {
      var hidden = state.hidden === null ? readHidden() : state.hidden
      if (hidden === null) hidden = []
      if (hidden.indexOf(label) >= 0) {
        state.hidden = hidden
        return
      }
      var next = hidden.concat([label])
      state.hidden = next
      writeHidden(next)
    }

    function forget(state, label) {
      var hidden = state.hidden === null ? readHidden() : state.hidden
      if (hidden === null) {
        // Pinned before the first wide-layout scan seeded the defaults: persist an
        // explicit empty set so the next scan does not fold this panel again.
        state.hidden = []
        writeHidden([])
        return
      }
      var next = hidden.filter(function (entry) { return entry !== label })
      state.hidden = next
      if (next.length !== hidden.length) writeHidden(next)
    }

    /** The sidebar's panel navigation: the nav whose More launcher is a panel row. */
    function findNav() {
      var navs = document.querySelectorAll('nav')
      for (var index = 0; index < navs.length; index += 1) {
        var nav = navs[index]
        var more = nav.querySelector('button[aria-haspopup="menu"]')
        if (!more) continue
        if (hasToken(more, ROW)) return nav
        var blocks = nav.children
        for (var child = 0; child < blocks.length; child += 1) {
          if (hasToken(blocks[child], ENTRY)) return nav
        }
      }
      return null
    }

    /** One launcher per registered panel: its label and, while the sidebar is wide, its unpin button. */
    function collect(nav) {
      var found = []
      var candidates = nav.querySelectorAll('div')
      for (var index = 0; index < candidates.length; index += 1) {
        var entry = candidates[index]
        if (!hasToken(entry, ENTRY)) continue
        var row = null
        var unpin = null
        var buttons = entry.querySelectorAll('button')
        for (var button = 0; button < buttons.length; button += 1) {
          if (hasToken(buttons[button], ROW)) row = buttons[button]
          else if (hasToken(buttons[button], UNPIN)) unpin = buttons[button]
        }
        var label = row ? row.getAttribute('aria-label') : null
        if (label) found.push({ label: label, unpin: unpin, entry: entry, row: row })
      }
      return found
    }

    function isMoreRow(row) {
      return !!(row && typeof row.getAttribute === 'function' && row.getAttribute('aria-haspopup') === 'menu')
    }

    /** Plugins is the permanent launcher that never gets an unpin button. */
    function findPluginEntry(nav, entries) {
      var items = entries || collect(nav)
      var hasUnpin = false
      var fixed = []
      for (var index = 0; index < items.length; index += 1) {
        if (items[index].unpin) hasUnpin = true
        else if (!isMoreRow(items[index].row)) fixed.push(items[index])
      }
      for (var candidate = 0; candidate < fixed.length; candidate += 1) {
        if (PLUGIN_LABELS.indexOf(fixed[candidate].label) >= 0) return fixed[candidate]
      }
      // In a wide sidebar every customizable panel has an unpin button, so a lone
      // unpin-less launcher is Plugins even when its localized label is unknown.
      if (hasUnpin && fixed.length === 1) return fixed[0]
      return null
    }

    /** Pin-fill icon markup used by the injected sidebar unpin button. */
    function pluginUnpinSvg() {
      return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" width="14" height="14" fill="none" stroke-width="1" aria-hidden="true" style="display:block">'
        + '<path vector-effect="non-scaling-stroke" d="' + PIN_SHAPE_PATH + '" fill="currentColor" stroke="currentColor" stroke-linejoin="round"></path>'
        + '<path d="' + PIN_TIP_PATH + '" fill="currentColor"></path></svg>'
    }

    /** The fixed launcher has no official unpin control, so add one while it is pinned. */
    function syncPluginUnpinButton(entry, wide) {
      var existing = entry.querySelector('[' + PLUGIN_UNPIN_ATTR + ']')
      if (!wide) {
        if (existing && existing.parentNode) existing.parentNode.removeChild(existing)
        return
      }
      var label = unpinLabelFor(observedPluginLabel || '插件')
      if (existing) {
        if (existing.getAttribute('aria-label') !== label) existing.setAttribute('aria-label', label)
        return
      }
      var button = document.createElement('button')
      button.type = 'button'
      button.className = PLUGIN_UNPIN_CLASS
      button.setAttribute(PLUGIN_UNPIN_ATTR, PLUGIN_PANEL_ID)
      button.setAttribute('aria-label', label)
      button.title = label
      button.innerHTML = pluginUnpinSvg()
      button.addEventListener('click', function (event) {
        event.preventDefault()
        event.stopPropagation()
        var navigation = typeof button.closest === 'function' ? button.closest('nav') : null
        var more = navigation ? navigation.querySelector('button[aria-haspopup="menu"]') : null
        if (more && typeof more.focus === 'function') more.focus({ preventScroll: true })
        setPluginPinned(false)
      })
      entry.appendChild(button)
    }

    /** Show the built-in Plugins row when pinned; fold it into the More row otherwise. */
    function syncPluginEntry(nav, entries, state) {
      var plugin = findPluginEntry(nav, entries)
      if (!plugin || !plugin.entry) return
      if (plugin.label) observedPluginLabel = plugin.label
      var entry = plugin.entry
      var wide = hasToken(entry, /panelEntryWide$/)
      if (state.pluginPinned) {
        if (entry.getAttribute(HIDDEN_PLUGIN_ATTR) === PLUGIN_PANEL_ID) entry.removeAttribute(HIDDEN_PLUGIN_ATTR)
        if (entry.style.display === 'none') entry.style.display = ''
        if (entry.getAttribute(PLUGIN_ENTRY_ATTR) !== PLUGIN_PANEL_ID) entry.setAttribute(PLUGIN_ENTRY_ATTR, PLUGIN_PANEL_ID)
        syncPluginUnpinButton(entry, wide)
        pluginMoved = false
      } else {
        if (entry.getAttribute(PLUGIN_ENTRY_ATTR)) entry.removeAttribute(PLUGIN_ENTRY_ATTR)
        syncPluginUnpinButton(entry, false)
        if (entry.getAttribute(HIDDEN_PLUGIN_ATTR) !== PLUGIN_PANEL_ID) entry.setAttribute(HIDDEN_PLUGIN_ATTR, PLUGIN_PANEL_ID)
        if (entry.style.display !== 'none') entry.style.display = 'none'
        pluginMoved = true
      }
    }

    function restorePluginEntries() {
      if (typeof document === 'undefined') return
      var nodes = document.querySelectorAll('[' + HIDDEN_PLUGIN_ATTR + '="' + PLUGIN_PANEL_ID + '"]')
      for (var index = 0; index < nodes.length; index += 1) {
        nodes[index].removeAttribute(HIDDEN_PLUGIN_ATTR)
        nodes[index].style.display = ''
      }
      var controls = document.querySelectorAll('[' + PLUGIN_UNPIN_ATTR + ']')
      for (var control = 0; control < controls.length; control += 1) {
        if (controls[control].parentNode) controls[control].parentNode.removeChild(controls[control])
      }
      var pinned = document.querySelectorAll('[' + PLUGIN_ENTRY_ATTR + ']')
      for (var pin = 0; pin < pinned.length; pin += 1) pinned[pin].removeAttribute(PLUGIN_ENTRY_ATTR)
      pluginMoved = false
      observedPluginLabel = ''
    }

    /** The unpin button focuses More; hand the focus back so boot does not move the caret. */
    function restoreFocus(previous) {
      var current = document.activeElement
      if (!current || current === previous) return
      if (previous && previous !== document.body && previous.isConnected && typeof previous.focus === 'function') {
        previous.focus({ preventScroll: true })
        return
      }
      if (typeof current.blur === 'function') current.blur()
    }

    /** Click the built-in unpin button for every folded panel; each click re-renders the nav. */
    function applyFolded(nav, hidden) {
      var changed = false
      for (var attempt = 0; attempt < MAX_APPLY; attempt += 1) {
        if (!nav || !nav.isConnected) nav = findNav()
        if (!nav) break
        var pending = collect(nav).filter(function (item) {
          return item.unpin && hidden.indexOf(item.label) >= 0
        })
        if (!pending.length) break
        pending[0].unpin.click()
        changed = true
      }
      return changed
    }

    function scan(state) {
      var nav = findNav()
      if (!nav) return
      var entries = collect(nav)
      if (!entries.length) return
      syncPluginEntry(nav, entries, state)
      var hidden = state.hidden
      if (hidden === null) {
        var foldable = entries.filter(function (item) { return !!item.unpin })
        // A narrow sidebar renders no unpin buttons; wait for the wide layout.
        if (!foldable.length) return
        hidden = foldable.map(function (item) { return item.label })
        state.hidden = hidden
        writeHidden(hidden)
      }
      var previous = document.activeElement
      if (applyFolded(nav, hidden)) restoreFocus(previous)
    }

    /** The hidden Plugins launcher's active state stays observable in the DOM. */
    function pluginIsActive() {
      if (typeof document === 'undefined') return false
      var buttons = document.querySelectorAll('nav button[aria-label]')
      for (var index = 0; index < buttons.length; index += 1) {
        var name = buttons[index].getAttribute('aria-label')
        if (observedPluginLabel ? name !== observedPluginLabel : PLUGIN_LABELS.indexOf(name) < 0) continue
        return buttons[index].getAttribute('aria-current') === 'page'
      }
      return false
    }

    /**
     * Row contributed to the built-in More menu. It follows the menu's visual
     * tokens and role=menuitem contract without importing Harness internals.
     */
    function PluginsMoreRow(props) {
      var React = require('react')
      var h = React.createElement
      // Hooks must run unconditionally, before the possible empty render below.
      var litState = React.useState(false)
      var lit = litState[0]
      var setLit = litState[1]
      if (!pluginMoved) return null
      var label = observedPluginLabel || '插件'
      var active = pluginIsActive()
      var icon = h('span', {
        'aria-hidden': true,
        style: { display: 'inline-flex', flex: 'none', width: '14px', height: '14px', alignItems: 'center', justifyContent: 'center', color: 'var(--dsw-alias-menu-icon)' },
      }, h('svg', { viewBox: '0 0 16 16', width: 14, height: 14, fill: 'none', strokeWidth: 1, style: { display: 'block' } },
        PINWHEEL_PATHS.map(function (d, index) {
          return h('path', { key: 'p' + index, d: d, stroke: 'currentColor', vectorEffect: 'non-scaling-stroke' })
        })))
      var pinLabel = pinLabelFor(label)
      var check = active ? h('svg', {
        viewBox: '0 0 16 16', width: 14, height: 14, fill: 'none', strokeWidth: 1, 'aria-hidden': true,
        style: { position: 'absolute', right: '9px', top: '50%', transform: 'translateY(-50%)', opacity: lit ? 0 : 1, pointerEvents: 'none', flex: 'none', color: 'var(--dsw-alias-label-primary)' },
      }, h('path', { d: CHECK_PATH, stroke: 'currentColor', vectorEffect: 'non-scaling-stroke' })) : null
      return h('div', {
        'data-dsh-panel-fold-more-row': PLUGIN_PANEL_ID,
        onMouseEnter: function () { setLit(true) },
        onMouseLeave: function () { setLit(false) },
        onFocus: function () { setLit(true) },
        onBlur: function () { setLit(false) },
        style: { position: 'relative', display: 'flex', alignItems: 'center' },
      },
        h('button', {
          type: 'button',
          role: 'menuitem',
          'data-dsh-panel-fold-more': PLUGIN_PANEL_ID,
          'aria-label': label,
          onClick: function () {
            if (props && typeof props.onDismiss === 'function') props.onDismiss()
            if (props && typeof props.onOpen === 'function') props.onOpen(PLUGIN_PANEL_ID)
          },
          style: {
            display: 'flex', alignItems: 'center', gap: '6px', width: '100%',
            minHeight: 'var(--dsh-menu-row-height, 34px)', padding: '6px 34px 6px 8px', border: 'none',
            borderRadius: 'var(--dsw-radius-md)',
            background: lit ? 'var(--dsw-alias-interactive-bg-hover)' : 'transparent',
            cursor: 'pointer', fontFamily: 'inherit', fontSize: '13px', lineHeight: '20px',
            color: 'var(--dsw-alias-label-primary)', textAlign: 'left', outline: 'none', boxSizing: 'border-box',
          },
        }, [
          icon,
          h('span', { key: 'label', style: { flex: '1', minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, label),
        ]),
        check,
        h('button', {
          type: 'button',
          role: 'menuitem',
          'data-dsh-panel-fold-more-pin': PLUGIN_PANEL_ID,
          'aria-label': pinLabel,
          title: pinLabel,
          className: MORE_PIN_CLASS,
          onClick: function (event) {
            event.stopPropagation()
            if (props && typeof props.onDismiss === 'function') props.onDismiss()
            setPluginPinned(true)
          },
          style: {
            position: 'absolute', right: '6px', top: '50%', transform: 'translateY(-50%)',
            opacity: lit ? 1 : 0, width: '22px', height: '22px', padding: 0, border: 'none',
            borderRadius: 'var(--dsw-radius-sm)', background: 'transparent',
            color: 'var(--dsw-alias-label-tertiary)', cursor: 'pointer',
            display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
          },
        }, h('svg', { viewBox: '0 0 16 16', width: 14, height: 14, fill: 'none', strokeWidth: 1, 'aria-hidden': true, style: { display: 'block' } },
          h('path', { d: PIN_SHAPE_PATH, stroke: 'currentColor', strokeLinejoin: 'round', vectorEffect: 'non-scaling-stroke' }),
          h('path', { d: PIN_TIP_PATH, fill: 'currentColor' })))
      )
    }

    /** Label of the panel entry that owns one of its buttons. */
    function entryLabel(button) {
      var node = button.parentElement
      while (node && node !== document.body && !hasToken(node, ENTRY)) node = node.parentElement
      if (!node || node === document.body) return ''
      var rows = node.querySelectorAll('button')
      for (var index = 0; index < rows.length; index += 1) {
        if (!hasToken(rows[index], ROW)) continue
        return rows[index].getAttribute('aria-label') || ''
      }
      return ''
    }

    /** Label of the More-menu row that owns its pin button. */
    function menuRowLabel(button) {
      var node = button.parentElement
      for (var depth = 0; node && node !== document.body && depth < 8; depth += 1) {
        var parts = node.querySelectorAll('[class]')
        for (var part = 0; part < parts.length; part += 1) {
          if (!hasToken(parts[part], ENTRY_TITLE)) continue
          var title = (parts[part].textContent || '').trim()
          if (title) return title
        }
        var buttons = node.querySelectorAll('button')
        for (var index = 0; index < buttons.length; index += 1) {
          if (buttons[index] === button) continue
          var text = (buttons[index].textContent || '').trim()
          if (text) return text
        }
        node = node.parentElement
      }
      // Fall back to the accessible name when the row markup changes.
      var aria = (button.getAttribute('aria-label') || '').trim()
      var zh = /^将(.+)固定到侧边栏$/.exec(aria)
      if (zh) return zh[1].trim()
      var en = /^Pin (.+) to sidebar$/.exec(aria)
      return en ? en[1].trim() : ''
    }

    /** Record a manual unpin, and drop a panel the user re-pinned from the More menu. */
    function onDocumentClick(state, event) {
      var target = event.target
      if (!isElement(target) || typeof target.closest !== 'function') return
      var button = target.closest('button')
      if (!button) return
      if (hasToken(button, UNPIN)) {
        var label = entryLabel(button)
        if (label) remember(state, label)
        return
      }
      if (hasToken(button, PIN_BUTTON)) {
        var name = menuRowLabel(button)
        if (name) forget(state, name)
      }
    }

    function start() {
      if (typeof document === 'undefined') return function () {}
      var state = { hidden: readHidden(), pluginPinned: readPluginPinned() }
      pluginMoved = false
      observedPluginLabel = ''
      var stopped = false
      var timer = 0
      var observer = null

      /** Attach the observer once the document has a body (boot scripts may run earlier). */
      function connect() {
        if (observer || !document.body) return
        try {
          observer = new MutationObserver(function () { tick() })
          observer.observe(document.body, { childList: true, subtree: true })
        } catch (error) {
          observer = null
        }
      }

      /** The poll catches mounts the observer cannot see (it is attached late, once the body exists). */
      function tick() {
        if (stopped) return
        connect()
        try {
          scan(state)
        } catch (error) {
          // A changed sidebar must never break the page.
        }
      }

      /** Another window changed the folded set: adopt it instead of fighting it. */
      function onStorage(event) {
        if (event.key !== null && event.key !== STORAGE_KEY && event.key !== PLUGIN_PINNED_KEY) return
        state.hidden = readHidden()
        state.pluginPinned = readPluginPinned()
        tick()
      }

      function handleClick(event) {
        onDocumentClick(state, event)
      }

      runtime = { state: state, refresh: tick }
      timer = window.setInterval(tick, 400)
      document.addEventListener('click', handleClick, true)
      window.addEventListener('storage', onStorage)
      tick()

      return function stop() {
        stopped = true
        if (timer) window.clearInterval(timer)
        if (observer) observer.disconnect()
        document.removeEventListener('click', handleClick, true)
        window.removeEventListener('storage', onStorage)
        if (runtime && runtime.state === state) runtime = null
        restorePluginEntries()
      }
    }

    /** Install the plugin stylesheets; returns their cleanup. */
    function startStyles() {
      if (typeof document === 'undefined') return function () {}
      var fluid = document.getElementById(FLUID_WIDTH_STYLE_ID)
      if (!fluid) {
        fluid = document.createElement('style')
        fluid.id = FLUID_WIDTH_STYLE_ID
        fluid.textContent = FLUID_WIDTH_CSS
        ;(document.head || document.documentElement).appendChild(fluid)
      } else {
        fluid.textContent = FLUID_WIDTH_CSS
      }
      var pluginStyle = document.getElementById(PLUGIN_STYLE_ID)
      if (!pluginStyle) {
        pluginStyle = document.createElement('style')
        pluginStyle.id = PLUGIN_STYLE_ID
        pluginStyle.textContent = PLUGIN_CSS
        ;(document.head || document.documentElement).appendChild(pluginStyle)
      } else {
        pluginStyle.textContent = PLUGIN_CSS
      }
      return function stop() {
        if (fluid && fluid.parentNode) fluid.parentNode.removeChild(fluid)
        if (pluginStyle && pluginStyle.parentNode) pluginStyle.parentNode.removeChild(pluginStyle)
      }
    }

    return {
      inject: ['slots'],
      apply: function (ctx) {
        if (ctx && ctx.slots && typeof ctx.slots.inject === 'function' && typeof ctx.slots.register === 'function') {
          try {
            ctx.slots.inject('sidebar.panellist.actions', function () {
              return ctx.slots.register({
                name: 'sidebar.panellist.actions',
                id: 'panel-fold-plugins',
                order: -10,
              }, PluginsMoreRow)
            })
          } catch (error) {
            // Older builds without this slot still get the folded launcher.
          }
        }
        if (ctx && typeof ctx.effect === 'function') {
          try {
            ctx.effect(start, 'panel-fold: folded panel block')
            ctx.effect(startStyles, 'panel-fold: fluid conversation width')
            return
          } catch (error) {
            // Fall through to an unmanaged start.
          }
        }
        start()
        startStyles()
      },
    }
  },
})
