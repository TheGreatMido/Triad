import { useState, useEffect } from "react";
import { useSetAtom } from "jotai";
import { isMobileKeyboardOpenAtom } from "@/atoms/mobileAtoms";

export interface VisualViewportInfo {
  height: number;
  width: number;
  offsetTop: number;
  isKeyboardOpen: boolean;
}

export function useVisualViewport(): VisualViewportInfo {
  const setIsKeyboardOpenAtom = useSetAtom(isMobileKeyboardOpenAtom);

  const [state, setState] = useState<VisualViewportInfo>(() => {
    if (typeof window !== "undefined" && window.visualViewport) {
      return {
        height: window.visualViewport.height,
        width: window.visualViewport.width,
        offsetTop: window.visualViewport.offsetTop,
        isKeyboardOpen: false,
      };
    }
    return {
      height: typeof window !== "undefined" ? window.innerHeight : 0,
      width: typeof window !== "undefined" ? window.innerWidth : 0,
      offsetTop: 0,
      isKeyboardOpen: false,
    };
  });

  useEffect(() => {
    if (typeof window === "undefined") return;

    let initialMaxHeight =
      window.visualViewport?.height || window.innerHeight || 800;

    const update = () => {
      const vv = window.visualViewport;
      const currentHeight = vv ? vv.height : window.innerHeight;
      const currentWidth = vv ? vv.width : window.innerWidth;
      const currentOffsetTop = vv ? vv.offsetTop : 0;

      if (currentHeight > initialMaxHeight) {
        initialMaxHeight = currentHeight;
      }

      // Check if an input or contenteditable element has focus
      const activeEl = document.activeElement;
      const isInputFocused =
        activeEl instanceof HTMLInputElement ||
        activeEl instanceof HTMLTextAreaElement ||
        (activeEl instanceof HTMLElement &&
          (activeEl.isContentEditable ||
            activeEl.getAttribute("contenteditable") === "true"));

      // Keyboard detection heuristics:
      // A drop of >= 150px from initial max height, or >= 80px when an input is focused.
      const heightDrop = initialMaxHeight - currentHeight;
      const isKeyboard =
        heightDrop >= 150 || (isInputFocused && heightDrop >= 80);

      setIsKeyboardOpenAtom(isKeyboard);
      setState({
        height: currentHeight,
        width: currentWidth,
        offsetTop: currentOffsetTop,
        isKeyboardOpen: isKeyboard,
      });
    };

    const handleScroll = () => {
      // In a fixed-viewport mobile app layout, prevent window-level scroll offsets
      if (window.scrollY !== 0 || window.scrollX !== 0) {
        window.scrollTo(0, 0);
      }
      update();
    };

    const handleFocus = () => {
      // Schedule checks to catch animation frames as the soft keyboard opens
      update();
      setTimeout(update, 100);
      setTimeout(update, 300);
    };

    const vv = window.visualViewport;
    if (vv) {
      vv.addEventListener("resize", update);
      vv.addEventListener("scroll", handleScroll);
    }
    window.addEventListener("resize", update);
    window.addEventListener("orientationchange", update);
    window.addEventListener("focusin", handleFocus);
    window.addEventListener("focusout", handleFocus);

    update();

    return () => {
      if (vv) {
        vv.removeEventListener("resize", update);
        vv.removeEventListener("scroll", handleScroll);
      }
      window.removeEventListener("resize", update);
      window.removeEventListener("orientationchange", update);
      window.removeEventListener("focusin", handleFocus);
      window.removeEventListener("focusout", handleFocus);
    };
  }, [setIsKeyboardOpenAtom]);

  return state;
}
