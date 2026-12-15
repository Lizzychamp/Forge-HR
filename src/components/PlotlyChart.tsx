import { useEffect, useRef } from 'react';
import Plotly from 'plotly.js-dist-min';

export type PlotlyData = Plotly.Data;
export type PlotlyLayout = Partial<Plotly.Layout>;
export type PlotlyConfig = Partial<Plotly.Config>;

interface PlotlyChartProps {
  data: PlotlyData[];
  layout: PlotlyLayout;
  config?: PlotlyConfig;
  className?: string;
  height?: number;
}

export function PlotlyChart({
  data,
  layout,
  config,
  className = '',
  height = 320,
}: PlotlyChartProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const mergedLayout: PlotlyLayout = {
      autosize: true,
      paper_bgcolor: 'rgba(0,0,0,0)',
      plot_bgcolor: 'rgba(0,0,0,0)',
      font: {
        family: 'DM Sans, system-ui, sans-serif',
        size: 12,
      },
      ...layout,
      height,
    };

    const mergedConfig: PlotlyConfig = {
      responsive: true,
      displaylogo: false,
      modeBarButtonsToRemove: ['lasso2d', 'select2d', 'autoScale2d'],
      ...config,
    };

    Plotly.react(el, data, mergedLayout, mergedConfig);

    const observer = new ResizeObserver(() => {
      if (el && el.offsetWidth > 0) {
        Plotly.Plots.resize(el);
      }
    });
    observer.observe(el);

    return () => {
      observer.disconnect();
    };
  }, [data, layout, config, height]);

  useEffect(() => {
    const el = containerRef.current;
    return () => {
      if (el) {
        Plotly.purge(el);
      }
    };
  }, []);

  return <div ref={containerRef} className={`w-full ${className}`} style={{ minHeight: height }} />;
}

export function getPlotlyTheme(isDark: boolean) {
  return {
    textColor: isDark ? '#E5E7EB' : '#171717',
    mutedColor: isDark ? '#9CA3AF' : '#52525B',
    gridColor: isDark ? 'rgba(255,255,255,0.08)' : 'rgba(23,23,23,0.08)',
    zeroLineColor: isDark ? 'rgba(255,255,255,0.16)' : 'rgba(23,23,23,0.16)',
    hoverBg: isDark ? '#1F1F23' : '#171717',
    hoverText: '#FFFFFF',
    sceneBg: isDark ? '#141416' : '#FAFAFC',
  };
}
