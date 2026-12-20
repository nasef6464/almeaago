export type FigureLabelValue = string | number;

export interface FigureDimensions {
  width?: number;
  height?: number;
}

export interface FigureTemplateBase {
  facts: readonly (string | number)[];
  dimensions?: FigureDimensions;
  title?: string;
}

export interface TriangleTemplateSpec extends FigureTemplateBase {
  kind: 'triangle';
  rightAngle?: boolean;
  vertices?: readonly [string, string, string];
  sides?: {
    a?: FigureLabelValue;
    b?: FigureLabelValue;
    c?: FigureLabelValue;
  };
  angles?: {
    A?: FigureLabelValue;
    B?: FigureLabelValue;
    C?: FigureLabelValue;
  };
}

export interface CircleTemplateSpec extends FigureTemplateBase {
  kind: 'circle';
  centerLabel?: string;
  radiusLabel?: FigureLabelValue;
  diameterLabel?: FigureLabelValue;
  chordLabel?: FigureLabelValue;
  centralAngleLabel?: FigureLabelValue;
}

export interface RectangleTemplateSpec extends FigureTemplateBase {
  kind: 'rectangle';
  square?: boolean;
  widthLabel?: FigureLabelValue;
  heightLabel?: FigureLabelValue;
  diagonalLabel?: FigureLabelValue;
  rightAngles?: boolean;
  vertices?: readonly [string, string, string, string];
}

export interface ParallelLinesTemplateSpec extends FigureTemplateBase {
  kind: 'parallel_lines';
  topLineLabel?: string;
  bottomLineLabel?: string;
  transversalLabel?: string;
  angles?: {
    upperRight?: FigureLabelValue;
    upperLeft?: FigureLabelValue;
    lowerRight?: FigureLabelValue;
    lowerLeft?: FigureLabelValue;
  };
}

export interface NumberLinePoint {
  value: number;
  label?: string;
  open?: boolean;
}

export interface NumberLineTemplateSpec extends FigureTemplateBase {
  kind: 'number_line';
  min: number;
  max: number;
  step?: number;
  showBoundaryNumbers?: boolean;
  tickLabels?: readonly number[];
  points?: readonly NumberLinePoint[];
  ray?: {
    from: number;
    direction: 'left' | 'right';
    inclusive?: boolean;
  };
}

export interface CoordinatePoint {
  x: number;
  y: number;
  label?: string;
  showCoords?: boolean;
}

export interface CoordinateSegment {
  from: readonly [number, number];
  to: readonly [number, number];
  dashed?: boolean;
}

export interface CoordinateAxesTemplateSpec extends FigureTemplateBase {
  kind: 'coordinate_axes';
  xRange?: readonly [number, number];
  yRange?: readonly [number, number];
  xLabel?: string;
  yLabel?: string;
  tickLabels?: {
    x?: readonly number[];
    y?: readonly number[];
  };
  points?: readonly CoordinatePoint[];
  segments?: readonly CoordinateSegment[];
}

export interface CircuitResistorSpec {
  label: string;
  valueLabel?: FigureLabelValue;
}

export interface SimpleCircuitTemplateSpec extends FigureTemplateBase {
  kind: 'simple_circuit';
  topology: 'series' | 'parallel';
  voltageLabel?: FigureLabelValue;
  resistors: readonly CircuitResistorSpec[];
  ammeterLabel?: string;
  voltmeterLabel?: string;
}

export type FigureTemplateSpec =
  | TriangleTemplateSpec
  | CircleTemplateSpec
  | RectangleTemplateSpec
  | ParallelLinesTemplateSpec
  | NumberLineTemplateSpec
  | CoordinateAxesTemplateSpec
  | SimpleCircuitTemplateSpec;

export interface ValidatedFigureSuccess {
  ok: true;
  svg: string;
  width: number | null;
  height: number | null;
  svgNumbers: string[];
  allowedNumbers: string[];
}

export interface ValidatedFigureFailure {
  ok: false;
  svg: '';
  reasons: string[];
  unexpectedNumbers: string[];
}

export type ValidatedFigureResult = ValidatedFigureSuccess | ValidatedFigureFailure;
