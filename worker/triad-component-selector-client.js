(() => {
  const OVERLAY_CLASS = "__triad_overlay__";
  let overlays = [];
  let hoverOverlay = null;
  let hoverLabel = null;
  let currentHoveredElement = null;
  let highlightedElement = null;
  let componentCoordinates = null; // Store the last selected component's coordinates
  let isProMode = true; // Component selection features are available to all users
  //detect if the user is using Mac
  const isMac = navigator.platform.toUpperCase().indexOf("MAC") >= 0;

  // The possible states are:
  // { type: 'inactive' }
  // { type: 'inspecting', element: ?HTMLElement }
  // { type: 'selected', element: HTMLElement }
  let state = { type: "inactive" };

  /* ---------- helpers --------------------------------------------------- */
  const css = (el, obj) => Object.assign(el.style, obj);

  const INSPECTING_STYLE_ID = "__triad_inspecting_style__";

  function setInspectingCursor(active) {
    let style = document.getElementById(INSPECTING_STYLE_ID);
    if (active) {
      if (!style) {
        style = document.createElement("style");
        style.id = INSPECTING_STYLE_ID;
        style.textContent = `* { cursor: crosshair !important; }`;
        (document.head || document.documentElement).appendChild(style);
      }
    } else {
      if (style) {
        style.remove();
      }
    }
  }

  function getComponentId(el) {
    return el ? el.dataset.triadId || el.dataset.dyadId || null : null;
  }

  function getComponentName(el) {
    return el ? el.dataset.triadName || el.dataset.dyadName || null : null;
  }

  function getComponentRuntimeId(el) {
    return el
      ? el.dataset.triadRuntimeId || el.dataset.dyadRuntimeId || null
      : null;
  }

  const RN_PRIMITIVES = new Set([
    "View",
    "Text",
    "TextAncestor",
    "ScrollView",
    "ScrollViewBase",
    "TextInput",
    "Image",
    "ImageBackground",
    "Pressable",
    "TouchableOpacity",
    "TouchableHighlight",
    "TouchableWithoutFeedback",
    "SafeAreaView",
    "KeyboardAvoidingView",
    "Modal",
    "StatusBar",
    "ActivityIndicator",
    "Switch",
    "FlatList",
    "SectionList",
    "VirtualizedList",
    "CellRenderer",
  ]);

  const REACT_INTERNAL_NAMES = new Set([
    "Fragment",
    "Suspense",
    "StrictMode",
    "Profiler",
    "Consumer",
    "Provider",
    "Context",
  ]);

  const ROOT_CONTAINER_IDS = new Set(["root", "app", "__next", "root-element"]);

  function isRootOrViewportShell(el) {
    if (!el || el === document.body || el === document.documentElement) {
      return true;
    }
    if (el.id && ROOT_CONTAINER_IDS.has(el.id)) {
      return true;
    }
    // Elements occupying >= 90% of both viewport dimensions that contain children
    // are full-screen page wrappers/shells, never individual targetable components.
    if (el.firstElementChild) {
      const rect = el.getBoundingClientRect();
      if (
        rect.width >= window.innerWidth * 0.9 &&
        rect.height >= window.innerHeight * 0.9
      ) {
        return true;
      }
    }
    return false;
  }

  function isDecorativeOverlay(el) {
    if (!el || el.children.length > 0) return false;
    const tag = el.tagName.toLowerCase();
    if (
      tag === "img" ||
      tag === "video" ||
      tag === "canvas" ||
      tag === "svg" ||
      tag === "input" ||
      tag === "button"
    ) {
      return false;
    }
    const text = (el.innerText || el.textContent || "").trim();
    if (text.length > 0) return false;
    try {
      const style = window.getComputedStyle(el);
      if (style.position === "absolute" || style.position === "fixed") {
        return true;
      }
    } catch {
      // ignore
    }
    return false;
  }

  function isUserComponentName(name) {
    if (!name || typeof name !== "string") return false;
    if (name.startsWith("_")) return false;
    if (RN_PRIMITIVES.has(name)) return false;
    if (REACT_INTERNAL_NAMES.has(name)) return false;
    if (/^[a-z]+$/.test(name)) return false;
    return true;
  }

  function getFiber(node) {
    if (!node || node.nodeType !== 1) return null;
    for (const key in node) {
      if (
        key.startsWith("__reactFiber$") ||
        key.startsWith("__reactInternalInstance$")
      ) {
        return node[key];
      }
    }
    return null;
  }

  function getComponentNameFromFiber(fiber) {
    if (!fiber) return null;
    const type = fiber.type || fiber;
    if (!type) return null;
    if (typeof type === "string") return type;
    if (typeof type === "function")
      return type.displayName || type.name || null;
    if (typeof type === "object") {
      if (type.displayName) return type.displayName;
      if (type.name) return type.name;
      if (type.render)
        return type.render.displayName || type.render.name || null;
      if (type.type) return getComponentNameFromFiber({ type: type.type });
    }
    return null;
  }

  function cleanSourceFileName(rawPath) {
    if (!rawPath) return "";
    let normalized = rawPath.replace(/\\/g, "/");
    if (normalized.includes("/node_modules/")) return "";
    const match = normalized.match(
      /(?:^|\/)(src\/.*|app\/.*|components\/.*|pages\/.*|lib\/.*)$/,
    );
    if (match) return match[1];
    normalized = normalized.replace(/^[A-Za-z]:\//, "");
    return normalized;
  }

  function extractDebugSource(fiber) {
    if (!fiber) return null;
    // 1. Direct _debugSource (React 16-18)
    if (fiber._debugSource) {
      const cleaned = cleanSourceFileName(fiber._debugSource.fileName);
      if (cleaned) {
        return {
          fileName: cleaned,
          lineNumber: fiber._debugSource.lineNumber || 1,
          columnNumber: fiber._debugSource.columnNumber || 0,
        };
      }
    }
    // 2. _debugOwner._debugSource
    if (fiber._debugOwner && fiber._debugOwner._debugSource) {
      const cleaned = cleanSourceFileName(
        fiber._debugOwner._debugSource.fileName,
      );
      if (cleaned) {
        return {
          fileName: cleaned,
          lineNumber: fiber._debugOwner._debugSource.lineNumber || 1,
          columnNumber: fiber._debugOwner._debugSource.columnNumber || 0,
        };
      }
    }
    // 3. React 19 _debugStack or _debugOwner.stack
    const stack =
      (typeof fiber._debugStack === "string" ? fiber._debugStack : "") ||
      (fiber._debugOwner && typeof fiber._debugOwner.stack === "string"
        ? fiber._debugOwner.stack
        : "");
    if (stack) {
      const match = stack.match(
        /(?:at\s+.*?\s+\()?([A-Za-z0-9_./\\-]+):(\d+):(\d+)/,
      );
      if (match) {
        const cleaned = cleanSourceFileName(match[1]);
        if (cleaned) {
          return {
            fileName: cleaned,
            lineNumber: parseInt(match[2], 10) || 1,
            columnNumber: parseInt(match[3], 10) || 0,
          };
        }
      }
    }
    if (Array.isArray(fiber._debugInfo)) {
      for (const info of fiber._debugInfo) {
        if (info && typeof info.stack === "string") {
          const match = info.stack.match(
            /(?:at\s+.*?\s+\()?([A-Za-z0-9_./\\-]+):(\d+):(\d+)/,
          );
          if (match) {
            const cleaned = cleanSourceFileName(match[1]);
            if (cleaned) {
              return {
                fileName: cleaned,
                lineNumber: parseInt(match[2], 10) || 1,
                columnNumber: parseInt(match[3], 10) || 0,
              };
            }
          }
        }
      }
    }
    return null;
  }

  function getElementLineNumber(el) {
    let str = (el.tagName || "").toLowerCase();
    if (el.id) str += "#" + el.id;
    if (el.className && typeof el.className === "string") {
      str += "." + el.className.trim().split(/\s+/).slice(0, 2).join(".");
    }
    const role = el.getAttribute("role") || el.getAttribute("aria-label") || "";
    if (role) str += `[${role}]`;
    const text = (el.innerText || el.textContent || "")
      .trim()
      .replace(/\s+/g, " ")
      .slice(0, 40);
    if (text) str += `:${text}`;
    let hash = 0;
    for (let i = 0; i < str.length; i++) {
      hash = ((hash << 5) - hash + str.charCodeAt(i)) | 0;
    }
    return (Math.abs(hash) % 980) + 10;
  }

  function getComponentInfoFromNode(startEl) {
    if (!startEl || isRootOrViewportShell(startEl) || startEl.nodeType !== 1) {
      return null;
    }

    let el = startEl;
    let fiber = null;
    let steps = 0;
    while (el && !isRootOrViewportShell(el) && !fiber && steps < 3) {
      fiber = getFiber(el);
      if (!fiber) {
        el = el.parentElement;
        steps++;
      }
    }

    if (!fiber) return null;

    let curr = fiber;
    let userDebugSource = null;
    let userComponentName = null;
    let leafComponentName = null;

    while (curr) {
      if (!userDebugSource) {
        userDebugSource = extractDebugSource(curr);
      }

      const name = getComponentNameFromFiber(curr);
      if (name && typeof curr.type !== "string") {
        if (!leafComponentName) {
          leafComponentName = name;
        }
        if (!userComponentName && isUserComponentName(name)) {
          userComponentName = name;
        }
      }

      if (userDebugSource && userComponentName) {
        break;
      }
      curr = curr.return;
    }

    const textContent = (startEl.innerText || startEl.textContent || "").trim();
    const singleLineText = textContent.replace(/\s+/g, " ");

    let displayName = "";
    if (userComponentName) {
      if (singleLineText) {
        const previewText =
          singleLineText.length > 25
            ? singleLineText.slice(0, 25) + "…"
            : singleLineText;
        displayName = `${userComponentName} ("${previewText}")`;
      } else if (
        leafComponentName &&
        leafComponentName !== userComponentName &&
        !RN_PRIMITIVES.has(leafComponentName)
      ) {
        displayName = `${userComponentName} > ${leafComponentName}`;
      } else {
        displayName = userComponentName;
      }
    } else if (leafComponentName) {
      if (singleLineText) {
        const previewText =
          singleLineText.length > 25
            ? singleLineText.slice(0, 25) + "…"
            : singleLineText;
        displayName = `${leafComponentName} ("${previewText}")`;
      } else {
        displayName = leafComponentName;
      }
    } else {
      displayName = `<${startEl.tagName.toLowerCase()}>`;
    }

    let componentId = "";
    if (userDebugSource) {
      componentId = `${userDebugSource.fileName}:${userDebugSource.lineNumber}:${userDebugSource.columnNumber}`;
    } else {
      const fileName = userComponentName
        ? `${userComponentName}.tsx`
        : leafComponentName
          ? `${leafComponentName}.tsx`
          : "index.html";
      const line = getElementLineNumber(startEl);
      componentId = `${fileName}:${line}:0`;
    }

    return {
      id: componentId,
      name: displayName,
      element: startEl,
    };
  }

  function getDomComponentInfo(startEl) {
    if (!startEl || isRootOrViewportShell(startEl)) {
      return null;
    }
    const tag = startEl.tagName.toLowerCase();
    const idStr = startEl.id ? `#${startEl.id}` : "";
    let classStr = "";
    if (typeof startEl.className === "string" && startEl.className.trim()) {
      const firstClass = startEl.className.trim().split(/\s+/)[0];
      if (firstClass && !firstClass.startsWith("__triad")) {
        classStr = `.${firstClass}`;
      }
    }
    const name = `<${tag}${idStr}${classStr}>`;
    const line = getElementLineNumber(startEl);
    const id = `index.html:${line}:0`;
    return {
      id,
      name,
      element: startEl,
    };
  }

  function getInnermostElementAtPoint(x, y, fallback) {
    if (typeof document.elementsFromPoint === "function") {
      const elements = document.elementsFromPoint(x, y);
      for (const el of elements) {
        if (!el || isRootOrViewportShell(el) || isDecorativeOverlay(el)) {
          continue;
        }
        if (
          el.classList?.contains(OVERLAY_CLASS) ||
          el.closest?.(`.${OVERLAY_CLASS}`)
        ) {
          continue;
        }
        return el;
      }
    }
    if (
      fallback &&
      !isRootOrViewportShell(fallback) &&
      !isDecorativeOverlay(fallback)
    ) {
      return fallback;
    }
    return null;
  }

  function resolveTargetComponent(targetEl) {
    if (!targetEl || isRootOrViewportShell(targetEl)) {
      return null;
    }

    // Don't select our own overlays
    if (
      targetEl.classList?.contains(OVERLAY_CLASS) ||
      targetEl.closest?.(`.${OVERLAY_CLASS}`)
    ) {
      return null;
    }

    // 1. Check for explicit compile-time data-triad-id or data-dyad-id on element
    if (getComponentId(targetEl)) {
      const el = skipOverlayElement(targetEl);
      if (!isRootOrViewportShell(el)) {
        return {
          id: getComponentId(el),
          name: getComponentName(el) || el.tagName.toLowerCase(),
          element: el,
        };
      }
    }

    // 2. Try React Fiber inspection (works for Expo, React Native Web, Next.js, etc.)
    const fiberInfo = getComponentInfoFromNode(targetEl);
    if (fiberInfo && !isRootOrViewportShell(fiberInfo.element)) {
      return fiberInfo;
    }

    // 3. If no fiber on targetEl, check close ancestors with explicit data-triad-id
    let el = targetEl.parentElement;
    let depth = 0;
    while (el && depth < 5 && !isRootOrViewportShell(el)) {
      if (getComponentId(el)) {
        el = skipOverlayElement(el);
        if (!isRootOrViewportShell(el)) {
          return {
            id: getComponentId(el),
            name: getComponentName(el) || el.tagName.toLowerCase(),
            element: el,
          };
        }
      }
      el = el.parentElement;
      depth++;
    }

    // 4. Fallback to DOM element
    const domInfo = getDomComponentInfo(targetEl);
    if (domInfo && !isRootOrViewportShell(domInfo.element)) {
      return domInfo;
    }

    return null;
  }

  function makeOverlay() {
    const overlay = document.createElement("div");
    overlay.className = OVERLAY_CLASS;
    css(overlay, {
      position: "absolute",
      border: "2px solid #7f22fe",
      background: "rgba(0,170,255,.05)",
      pointerEvents: "none",
      zIndex: "2147483647", // max
      borderRadius: "4px",
      boxShadow: "0 2px 8px rgba(0, 0, 0, 0.15)",
    });

    const label = document.createElement("div");
    css(label, {
      position: "absolute",
      left: "0",
      top: "100%",
      transform: "translateY(4px)",
      background: "#7f22fe",
      color: "#fff",
      fontFamily: "monospace",
      fontSize: "12px",
      lineHeight: "1.2",
      padding: "3px 5px",
      whiteSpace: "nowrap",
      borderRadius: "4px",
      boxShadow: "0 1px 4px rgba(0, 0, 0, 0.1)",
      pointerEvents: "none",
    });
    overlay.appendChild(label);
    document.body.appendChild(overlay);

    return { overlay, label };
  }

  function updateOverlay(
    el,
    isSelected = false,
    isHighlighted = false,
    comp = null,
  ) {
    // If no element, hide hover overlay
    if (!el) {
      if (hoverOverlay) hoverOverlay.style.display = "none";
      return;
    }

    if (isSelected) {
      if (overlays.some((item) => item.el === el)) {
        return;
      }

      const { overlay, label } = makeOverlay();
      overlays.push({ overlay, label, el });

      const rect = el.getBoundingClientRect();
      const borderColor = isHighlighted ? "#00ff00" : "#7f22fe";
      const backgroundColor = isHighlighted
        ? "rgba(0, 255, 0, 0.05)"
        : "rgba(127, 34, 254, 0.05)";

      css(overlay, {
        top: `${rect.top + window.scrollY}px`,
        left: `${rect.left + window.scrollX}px`,
        width: `${rect.width}px`,
        height: `${rect.height}px`,
        display: "block",
        border: `3px solid ${borderColor}`,
        background: backgroundColor,
      });

      css(label, { display: "none" });

      return;
    }

    // Otherwise, this is a hover overlay: reuse the hover overlay node
    if (!hoverOverlay || !hoverLabel) {
      const o = makeOverlay();
      hoverOverlay = o.overlay;
      hoverLabel = o.label;
    }

    const rect = el.getBoundingClientRect();
    css(hoverOverlay, {
      top: `${rect.top + window.scrollY}px`,
      left: `${rect.left + window.scrollX}px`,
      width: `${rect.width}px`,
      height: `${rect.height}px`,
      display: "block",
      border: "2px solid #7f22fe",
      background: "rgba(0,170,255,.05)",
    });
    css(hoverLabel, { background: "#7f22fe" });
    while (hoverLabel.firstChild) hoverLabel.removeChild(hoverLabel.firstChild);
    const name = (comp && comp.name) || getComponentName(el) || "<unknown>";
    const compId = (comp && comp.id) || getComponentId(el) || "";
    const match = compId.match(/^(.*?):(\d+)(?::(\d+))?$/);
    const file = match ? match[1] : compId.split(":")[0];
    const nameEl = document.createElement("div");
    nameEl.textContent = name;
    hoverLabel.appendChild(nameEl);
    if (file) {
      const fileEl = document.createElement("span");
      css(fileEl, { fontSize: "10px", opacity: ".8" });
      fileEl.textContent = file.replace(/\\/g, "/");
      hoverLabel.appendChild(fileEl);
    }

    // Update positions after showing hover label in case it caused layout shift
    requestAnimationFrame(updateAllOverlayPositions);
  }

  function updateAllOverlayPositions() {
    // Update all selected overlays
    overlays.forEach(({ overlay, el }) => {
      const rect = el.getBoundingClientRect();
      css(overlay, {
        top: `${rect.top + window.scrollY}px`,
        left: `${rect.left + window.scrollX}px`,
        width: `${rect.width}px`,
        height: `${rect.height}px`,
      });
    });

    // Update hover overlay if visible
    if (
      hoverOverlay &&
      hoverOverlay.style.display !== "none" &&
      state.element
    ) {
      const rect = state.element.getBoundingClientRect();
      css(hoverOverlay, {
        top: `${rect.top + window.scrollY}px`,
        left: `${rect.left + window.scrollX}px`,
        width: `${rect.width}px`,
        height: `${rect.height}px`,
      });
    }

    // Send updated coordinates for highlighted or selected component to parent
    if (highlightedElement) {
      // Multi-selector mode: send coordinates for the highlighted component
      const highlightedItem = overlays.find(
        ({ el }) => el === highlightedElement,
      );

      if (highlightedItem) {
        const rect = highlightedItem.el.getBoundingClientRect();
        window.parent.postMessage(
          {
            type: "triad-component-coordinates-updated",
            coordinates: {
              top: rect.top,
              left: rect.left,
              width: rect.width,
              height: rect.height,
            },
          },
          "*",
        );
      }
    }
  }

  function clearOverlays() {
    overlays.forEach(({ overlay, el }) => {
      overlay.remove();
      if (el) {
        delete el.dataset.triadId;
        delete el.dataset.triadName;
        delete el.dataset.triadRuntimeId;
      }
    });
    overlays = [];

    if (hoverOverlay) {
      hoverOverlay.remove();
      hoverOverlay = null;
      hoverLabel = null;
    }

    currentHoveredElement = null;
    highlightedElement = null;
  }

  function removeOverlayById(componentId) {
    // Remove all overlays with the same componentId
    const indicesToRemove = [];
    overlays.forEach((item, index) => {
      if (getComponentId(item.el) === componentId) {
        indicesToRemove.push(index);
      }
    });

    // Remove in reverse order to maintain correct indices
    for (let i = indicesToRemove.length - 1; i >= 0; i--) {
      const { overlay, el } = overlays[indicesToRemove[i]];
      overlay.remove();
      if (el && el.dataset.triadId === componentId) {
        delete el.dataset.triadId;
        delete el.dataset.triadName;
        delete el.dataset.triadRuntimeId;
      }
      overlays.splice(indicesToRemove[i], 1);
    }

    if (
      highlightedElement &&
      getComponentId(highlightedElement) === componentId
    ) {
      highlightedElement = null;
    }
  }

  /**
   * Detects if an element is a non-interactive overlay (e.g. a gradient div
   * with absolute positioning covering its parent). When such an element is
   * the click target it blocks selection of the meaningful content underneath.
   * Returns the parent tagged element if the current one is an overlay,
   * or the element itself otherwise.
   */
  function skipOverlayElement(el) {
    if (!el || !el.parentElement) return el;

    // Never skip content-bearing elements
    const tag = el.tagName.toLowerCase();
    if (
      tag === "img" ||
      tag === "video" ||
      tag === "canvas" ||
      tag === "svg" ||
      tag === "iframe"
    ) {
      return el;
    }

    const style = getComputedStyle(el);

    // Only consider absolutely/fixed positioned elements
    if (style.position !== "absolute" && style.position !== "fixed") return el;

    // Don't skip scrollable containers (e.g. message lists with overflow-y-auto)
    if (style.overflowY === "auto" || style.overflowY === "scroll") return el;

    // Must cover a large portion of its parent (inset-0 pattern)
    const parentRect = el.parentElement.getBoundingClientRect();
    const elRect = el.getBoundingClientRect();

    if (parentRect.width === 0 || parentRect.height === 0) return el;

    const widthRatio = elRect.width / parentRect.width;
    const heightRatio = elRect.height / parentRect.height;

    // 98% accounts for sub-pixel rounding from borders/box-sizing while
    // being tight enough to only match true inset-0 overlays.
    if (widthRatio < 0.98 || heightRatio < 0.98) return el;

    // This looks like an overlay — walk up to the parent with a component id
    let parent = el.parentElement;
    while (parent && !getComponentId(parent)) parent = parent.parentElement;

    return parent || el;
  }

  // Helper function to check if mouse is over the toolbar
  function isMouseOverToolbar(mouseX, mouseY) {
    if (!componentCoordinates) return false;

    // Toolbar is positioned at bottom of component: top = coordinates.top + coordinates.height + 4px
    const toolbarTop =
      componentCoordinates.top + componentCoordinates.height + 4;
    const toolbarLeft = componentCoordinates.left;
    const toolbarHeight = 60;
    // Add some padding to the width since we don't know exact width
    const toolbarWidth = componentCoordinates.width || 400;

    return (
      mouseY >= toolbarTop &&
      mouseY <= toolbarTop + toolbarHeight &&
      mouseX >= toolbarLeft &&
      mouseX <= toolbarLeft + toolbarWidth
    );
  }

  // Helper function to check if the highlighted component is inside another selected component
  function isHighlightedComponentChildOfSelected() {
    if (!highlightedElement) return null;

    const highlightedItem = overlays.find(
      ({ el }) => el === highlightedElement,
    );
    if (!highlightedItem) return null;

    // Check if any other selected component contains the highlighted element
    for (const item of overlays) {
      if (item.el === highlightedItem.el) continue; // Skip the highlighted component itself
      if (item.el.contains(highlightedItem.el)) {
        return item; // Return the parent component
      }
    }
    return null;
  }

  // Helper function to show/hide and populate label for a selected overlay
  function updateSelectedOverlayLabel(item, show) {
    const { label, el } = item;

    if (!show) {
      css(label, { display: "none" });
      // Update positions after hiding label in case it caused layout shift
      requestAnimationFrame(updateAllOverlayPositions);
      return;
    }

    // Clear and populate label
    css(label, { display: "block", background: "#7f22fe" });
    while (label.firstChild) label.removeChild(label.firstChild);

    // Add "Edit with AI" line
    const editLine = document.createElement("div");
    const svgNS = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(svgNS, "svg");
    svg.setAttribute("width", "12");
    svg.setAttribute("height", "12");
    svg.setAttribute("viewBox", "0 0 16 16");
    svg.setAttribute("fill", "none");
    Object.assign(svg.style, {
      display: "inline-block",
      verticalAlign: "-2px",
      marginRight: "4px",
    });
    const path = document.createElementNS(svgNS, "path");
    path.setAttribute(
      "d",
      "M8 0L9.48528 6.51472L16 8L9.48528 9.48528L8 16L6.51472 9.48528L0 8L6.51472 6.51472L8 0Z",
    );
    path.setAttribute("fill", "white");
    svg.appendChild(path);
    editLine.appendChild(svg);
    editLine.appendChild(document.createTextNode("Edit with AI"));
    label.appendChild(editLine);

    // Add component name and file
    const name = getComponentName(el) || "<unknown>";
    const match = (getComponentId(el) || "").match(/^(.*?):(\d+)(?::(\d+))?$/);
    const file = match ? match[1] : (getComponentId(el) || "").split(":")[0];
    const nameEl = document.createElement("div");
    nameEl.textContent = name;
    label.appendChild(nameEl);
    if (file) {
      const fileEl = document.createElement("span");
      css(fileEl, { fontSize: "10px", opacity: ".8" });
      fileEl.textContent = file.replace(/\\/g, "/");
      label.appendChild(fileEl);
    }

    // Update positions after showing label in case it caused layout shift
    requestAnimationFrame(updateAllOverlayPositions);
  }

  /* ---------- event handlers -------------------------------------------- */
  function onMouseMove(e) {
    // Check if mouse is over toolbar - if so, hide the label and treat as if mouse left component
    if (isMouseOverToolbar(e.clientX, e.clientY)) {
      if (currentHoveredElement) {
        const previousItem = overlays.find(
          (item) => item.el === currentHoveredElement,
        );
        if (previousItem) {
          updateSelectedOverlayLabel(previousItem, false);
        }
        currentHoveredElement = null;
      }
      return;
    }

    const innermost = getInnermostElementAtPoint(
      e.clientX,
      e.clientY,
      e.target,
    );
    const comp = resolveTargetComponent(innermost);
    const el =
      comp && !isRootOrViewportShell(comp.element) ? comp.element : null;

    const hoveredItem = overlays.find((item) => item.el === el);

    // Check if the highlighted component is a child of another selected component
    const parentOfHighlighted = isHighlightedComponentChildOfSelected();

    // If hovering over the highlighted component and it has a parent, hide the parent's label
    if (
      hoveredItem &&
      hoveredItem.el === highlightedElement &&
      parentOfHighlighted
    ) {
      // Hide the parent component's label
      updateSelectedOverlayLabel(parentOfHighlighted, false);
      // Also clear currentHoveredElement if it's the parent
      if (currentHoveredElement === parentOfHighlighted.el) {
        currentHoveredElement = null;
      }
      return;
    }

    if (currentHoveredElement && currentHoveredElement !== el) {
      const previousItem = overlays.find(
        (item) => item.el === currentHoveredElement,
      );
      if (previousItem) {
        updateSelectedOverlayLabel(previousItem, false);
      }
    }

    currentHoveredElement = el;

    // If hovering over a selected component, show its label only if it's not highlighted
    if (hoveredItem && hoveredItem.el !== highlightedElement) {
      updateSelectedOverlayLabel(hoveredItem, true);
      if (hoverOverlay) hoverOverlay.style.display = "none";
    }

    // Handle inspecting state (component selector is active)
    if (state.type === "inspecting") {
      if (state.element === el) return;
      state.element = el;

      if (!hoveredItem && el) {
        updateOverlay(el, false, false, comp);
      } else if (!el) {
        if (hoverOverlay) hoverOverlay.style.display = "none";
      }
    }
  }

  function onMouseLeave(e) {
    if (!e.relatedTarget) {
      if (hoverOverlay) {
        hoverOverlay.style.display = "none";
        requestAnimationFrame(updateAllOverlayPositions);
      }
      currentHoveredElement = null;
      if (state.type === "inspecting") {
        state.element = null;
      }
    }
  }

  function onClick(e) {
    if (state.type !== "inspecting") return;
    e.preventDefault();
    e.stopPropagation();

    const innermost = getInnermostElementAtPoint(
      e.clientX,
      e.clientY,
      e.target,
    );
    const comp =
      resolveTargetComponent(innermost) ||
      (state.element && !isRootOrViewportShell(state.element)
        ? {
            id: getComponentId(state.element),
            name: getComponentName(state.element),
            element: state.element,
          }
        : null);

    if (!comp || !comp.element || isRootOrViewportShell(comp.element)) return;
    const targetEl = comp.element;
    const clickedComponentId = comp.id;
    const selectedItem = overlays.find((item) => item.el === targetEl);

    // If clicking on the currently highlighted component, deselect it
    if (selectedItem && (highlightedElement === targetEl || !isProMode)) {
      if (targetEl.contentEditable === "true") {
        return;
      }

      removeOverlayById(clickedComponentId);
      requestAnimationFrame(updateAllOverlayPositions);
      highlightedElement = null;

      // Only post message once for all elements with the same ID
      window.parent.postMessage(
        {
          type: "triad-component-deselected",
          componentId: clickedComponentId,
        },
        "*",
      );
      return;
    }

    // Update only the previously highlighted component
    if (highlightedElement && highlightedElement !== targetEl) {
      const previousItem = overlays.find(
        (item) => item.el === highlightedElement,
      );
      if (previousItem) {
        css(previousItem.overlay, {
          border: `3px solid #7f22fe`,
          background: "rgba(127, 34, 254, 0.05)",
        });
      }
    }

    highlightedElement = targetEl;

    if (selectedItem && isProMode) {
      css(selectedItem.overlay, {
        border: `3px solid #00ff00`,
        background: "rgba(0, 255, 0, 0.05)",
      });
    }

    // Set dataset attributes ON CLICK on the specifically selected element
    if (!targetEl.dataset.triadId) {
      targetEl.dataset.triadId = clickedComponentId;
      targetEl.dataset.triadName = comp.name;
    }

    if (!selectedItem) {
      updateOverlay(targetEl, true, isProMode);
      requestAnimationFrame(updateAllOverlayPositions);
    }

    // Assign a unique runtime ID to this element if it doesn't have one
    if (!getComponentRuntimeId(targetEl)) {
      const runtimeId = `triad-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
      targetEl.dataset.triadRuntimeId = runtimeId;
    }

    const rect = targetEl.getBoundingClientRect();
    window.parent.postMessage(
      {
        type: "triad-component-selected",
        component: {
          id: clickedComponentId,
          name: comp.name || getComponentName(targetEl),
          runtimeId: getComponentRuntimeId(targetEl),
        },
        coordinates: {
          top: rect.top,
          left: rect.left,
          width: rect.width,
          height: rect.height,
        },
      },
      "*",
    );
  }

  function onKeyDown(e) {
    const key = e.key.toLowerCase();
    const hasCtrlOrMeta = isMac ? e.metaKey : e.ctrlKey;

    // Electron's native reload accelerators target the whole Triad renderer.
    // Keep reload shortcuts scoped to the preview even while it owns focus.
    const hasUnexpectedReloadModifier =
      e.altKey || (isMac ? e.ctrlKey : e.metaKey);
    if (key === "r" && hasCtrlOrMeta) {
      if (hasUnexpectedReloadModifier) {
        // Chromium still treats mixed primary-modifier chords as reloads. Let
        // real AltGr input through, but suppress those other browser defaults.
        if (!e.getModifierState("AltGraph")) e.preventDefault();
        return;
      }
      e.preventDefault();
      window.parent.postMessage(
        {
          type: "triad-preview-reload-shortcut",
        },
        "*",
      );
      return;
    }

    // Ignore keystrokes if the user is typing in an input field, textarea, or editable element
    if (
      e.target.tagName === "INPUT" ||
      e.target.tagName === "TEXTAREA" ||
      e.target.isContentEditable
    ) {
      return;
    }

    // Forward shortcuts to parent window
    const hasShift = e.shiftKey;
    if (key === "c" && hasShift && hasCtrlOrMeta) {
      e.preventDefault();
      window.parent.postMessage(
        {
          type: "triad-select-component-shortcut",
        },
        "*",
      );
    }
  }

  /* ---------- activation / deactivation --------------------------------- */
  function activate() {
    if (state.type === "inactive") {
      window.addEventListener("click", onClick, true);
    }
    setInspectingCursor(true);
    state = { type: "inspecting", element: null };
  }

  function deactivate() {
    if (state.type === "inactive") return;

    window.removeEventListener("click", onClick, true);
    setInspectingCursor(false);
    // Don't clear overlays on deactivate - keep selected components visible
    // Hide only the hover overlay and all labels
    if (hoverOverlay) {
      hoverOverlay.style.display = "none";
    }

    // Hide all labels when deactivating
    overlays.forEach((item) => updateSelectedOverlayLabel(item, false));
    currentHoveredElement = null;

    state = { type: "inactive" };
  }

  /* ---------- message bridge -------------------------------------------- */
  window.addEventListener("message", (e) => {
    // The shim can also run inside iframes nested in the app preview. Bubble a
    // child's shortcut request one frame at a time until the top preview frame
    // can deliver it to Triad with the source identity the parent expects.
    if (
      e.source !== window.parent &&
      e.origin === window.location.origin &&
      (e.data?.type === "triad-preview-reload-shortcut" ||
        e.data?.type === "dyad-preview-reload-shortcut")
    ) {
      window.parent.postMessage(e.data, "*");
      return;
    }
    if (e.source !== window.parent) return;
    if (e.data.type === "triad-pro-mode" || e.data.type === "dyad-pro-mode") {
      isProMode = e.data.enabled;
    }
    if (
      e.data.type === "activate-triad-component-selector" ||
      e.data.type === "activate-dyad-component-selector"
    ) {
      activate();
    }
    if (
      e.data.type === "deactivate-triad-component-selector" ||
      e.data.type === "deactivate-dyad-component-selector"
    ) {
      deactivate();
    }
    if (
      e.data.type === "activate-triad-visual-editing" ||
      e.data.type === "activate-dyad-visual-editing"
    ) {
      activate();
    }
    if (
      e.data.type === "deactivate-triad-visual-editing" ||
      e.data.type === "deactivate-dyad-visual-editing"
    ) {
      deactivate();
      clearOverlays();
    }
    if (
      e.data.type === "clear-triad-component-overlays" ||
      e.data.type === "clear-dyad-component-overlays"
    ) {
      clearOverlays();
    }
    if (
      e.data.type === "update-triad-overlay-positions" ||
      e.data.type === "update-dyad-overlay-positions"
    ) {
      updateAllOverlayPositions();
    }
    if (e.data.type === "update-component-coordinates") {
      // Store component coordinates for toolbar hover detection
      componentCoordinates = e.data.coordinates;
    }
    if (
      e.data.type === "remove-triad-component-overlay" ||
      e.data.type === "remove-dyad-component-overlay" ||
      e.data.type === "deselect-triad-component" ||
      e.data.type === "deselect-dyad-component"
    ) {
      if (e.data.componentId) {
        removeOverlayById(e.data.componentId);
      }
    }
    if (
      e.data.type === "restore-triad-component-overlays" ||
      e.data.type === "restore-dyad-component-overlays"
    ) {
      const componentIds = e.data.componentIds;
      if (Array.isArray(componentIds)) {
        clearOverlays();
        for (const id of componentIds) {
          const el = document.querySelector(
            `[data-triad-id="${CSS.escape(id)}"], [data-dyad-id="${CSS.escape(id)}"]`,
          );
          if (el) {
            updateOverlay(el, true);
          }
        }
        requestAnimationFrame(updateAllOverlayPositions);
      }
    }
  });

  // Always listen for keyboard shortcuts
  window.addEventListener("keydown", onKeyDown, true);

  // Always listen for mouse move to show/hide labels on selected overlays
  window.addEventListener("mousemove", onMouseMove, true);

  document.addEventListener("mouseleave", onMouseLeave, true);

  // Update overlay positions on window resize and scroll
  window.addEventListener("resize", updateAllOverlayPositions);
  window.addEventListener("scroll", updateAllOverlayPositions, true);

  function initializeComponentSelector() {
    if (!document.body) {
      console.error(
        "Triad component selector initialization failed: document.body not found.",
      );
      return;
    }

    window.parent.postMessage(
      {
        type: "triad-component-selector-initialized",
      },
      "*",
    );
    console.debug("Triad component selector initialized");
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initializeComponentSelector);
  } else {
    initializeComponentSelector();
  }
})();
