import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState } from "react";
import { createRoot } from "react-dom/client";
import { TooltipProvider } from "./src/components/ui/tooltip";
import { INDICATOR_REGISTRY, type IndicatorType } from "./src/lib/indicators";
import { ChartPanel } from "./src/pages/trading/ChartPanel";
import type { DrawingLine, DrawingTool, Timeframe } from "./src/pages/trading/constants";
import type { Candle } from "./src/services/schemas";
import type { SeriesMarker, Time } from "lightweight-charts";

interface DeskChartProps {
  candles: Candle[];
  symbol: string;
  timeframe: Timeframe;
  theme: string;
  markers: SeriesMarker<Time>[];
  pipDigits: number;
}

function DeskChart({ candles, symbol, timeframe, theme, markers, pipDigits }: DeskChartProps) {
  const [drawings, setDrawings] = useState<DrawingLine[]>([]);
  const [tool, setTool] = useState<DrawingTool>("none");
  const [indicators, setIndicators] = useState<IndicatorType[]>([]);
  const dark = theme !== "light";

  return (
    <div className={dark ? "opencharts dark" : "opencharts light"}>
      <div className="desk-opencharts-controls">
        <details>
          <summary>Indicators{indicators.length ? ` (${indicators.length})` : ""}</summary>
          <div>
            {INDICATOR_REGISTRY.map(({ type, label }) => (
              <label key={type}>
                <input type="checkbox" checked={indicators.includes(type)} onChange={() =>
                  setIndicators((current) => current.includes(type)
                    ? current.filter((item) => item !== type) : [...current, type])
                } />
                {label}
              </label>
            ))}
          </div>
        </details>
        {drawings.length > 0 && <button type="button" onClick={() => setDrawings([])}>Clear drawings</button>}
      </div>
      <div className="desk-opencharts-canvas">
        <ChartPanel
          candles={candles} selectedSymbol={symbol} timeframe={timeframe} isDark={dark}
          pipDigits={pipDigits} activeIndicators={indicators} drawingTool={tool} drawings={drawings}
          onDrawingToolSelect={setTool} onDrawingComplete={() => setTool("none")}
          onAddDrawing={(drawing) => setDrawings((current) => [...current, drawing])}
          onUpdateDrawing={(drawing) => setDrawings((current) => current.map((item) => item.id === drawing.id ? drawing : item))}
          onRemoveDrawing={(id) => setDrawings((current) => current.filter((item) => item.id !== id))}
          onClearDrawings={() => setDrawings([])} onClearIndicators={() => setIndicators([])}
          positions={[]} orders={[]} deskMarkers={markers}
        />
      </div>
    </div>
  );
}

export function mount(host: HTMLElement) {
  const root = createRoot(host);
  const queryClient = new QueryClient();
  return {
    render(props: DeskChartProps) {
      root.render(
        <QueryClientProvider client={queryClient}>
          <TooltipProvider><DeskChart {...props} /></TooltipProvider>
        </QueryClientProvider>,
      );
    },
    dispose() {
      root.unmount();
      queryClient.clear();
    },
  };
}
