import React, { useEffect, useRef, useState } from "react";
import type { CSSProperties, ReactNode } from "react";

const viewportStyle: CSSProperties = { position: "absolute", inset: 0, zIndex: 0 };

type ViewportSize = { width: number; height: number };

export const MapViewport = ({ children, label = "Map view", className, onAvailabilityChange }: {
  children: ReactNode | ((size: ViewportSize) => ReactNode);
  label?: string;
  className?: string;
  onAvailabilityChange?: (available: boolean) => void;
}) => {
  const hostRef = useRef<HTMLDivElement>(null);
  const availabilityCallback = useRef(onAvailabilityChange);
  availabilityCallback.current = onAvailabilityChange;
  const [size, setSize] = useState<ViewportSize | null>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    let frame = 0;
    const refreshViewport = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const { clientWidth, clientHeight } = host;
        setSize((current) => {
          if (!clientWidth || !clientHeight) return null;
          if (current?.width === clientWidth && current.height === clientHeight) return current;
          return { width: clientWidth, height: clientHeight };
        });
        if (clientWidth && clientHeight && host.firstElementChild?.firstElementChild) {
          window.dispatchEvent(new Event("resize"));
        }
      });
    };

    const resizeObserver = new ResizeObserver(refreshViewport);
    resizeObserver.observe(host);

    // The SDK may populate its container after its script finishes loading.
    const timeout = window.setTimeout(() => availabilityCallback.current?.(false), 12000);
    const sdkObserver = new MutationObserver(() => {
      if (!host.firstElementChild?.firstElementChild) return;
      sdkObserver.disconnect();
      window.clearTimeout(timeout);
      availabilityCallback.current?.(true);
      refreshViewport();
    });
    sdkObserver.observe(host, { childList: true, subtree: true });
    refreshViewport();

    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(timeout);
      resizeObserver.disconnect();
      sdkObserver.disconnect();
    };
  }, []);

  return (
    <div ref={hostRef} style={viewportStyle} className={className ? `bing-map-layer ${className}` : "bing-map-layer"} role="region" aria-label={label}>
      {size && (typeof children === "function" ? children(size) : children)}
    </div>
  );
};

