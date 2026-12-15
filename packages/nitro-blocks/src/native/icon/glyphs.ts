import type { ImageLoader } from "nitro-ui-renderer/hybrids";
import type { AndroidGlyphName } from "./android-glyphs";
import arrowClockwise from "./glyphs/arrow-clockwise.svg";
import arrowLeftArrowRight from "./glyphs/arrow-left-arrow-right.svg";
import arrowUpArrowDown from "./glyphs/arrow-up-arrow-down.svg";
import arrowUpRight from "./glyphs/arrow-up-right.svg";
import bellFill from "./glyphs/bell-fill.svg";
import checkmarkCircleFill from "./glyphs/checkmark-circle-fill.svg";
import checkmark from "./glyphs/checkmark.svg";
import chevronDown from "./glyphs/chevron-down.svg";
import chevronLeft from "./glyphs/chevron-left.svg";
import chevronRight from "./glyphs/chevron-right.svg";
import chevronUp from "./glyphs/chevron-up.svg";
import deleteLeft from "./glyphs/delete-left.svg";
import ellipsis from "./glyphs/ellipsis.svg";
import exclamationmarkOctagonFill from "./glyphs/exclamationmark-octagon-fill.svg";
import exclamationmarkTriangleFill from "./glyphs/exclamationmark-triangle-fill.svg";
import infoCircleFill from "./glyphs/info-circle-fill.svg";
import line3Horizontal from "./glyphs/line-3-horizontal.svg";
import line3HorizontalDecrease from "./glyphs/line-3-horizontal-decrease.svg";
import listBullet from "./glyphs/list-bullet.svg";
import lockFill from "./glyphs/lock-fill.svg";
import magnifyingglass from "./glyphs/magnifyingglass.svg";
import minus from "./glyphs/minus.svg";
import personFill from "./glyphs/person-fill.svg";
import playFill from "./glyphs/play-fill.svg";
import plus from "./glyphs/plus.svg";
import squareAndArrowDown from "./glyphs/square-and-arrow-down.svg";
import squareAndArrowUp from "./glyphs/square-and-arrow-up.svg";
import squareAndPencil from "./glyphs/square-and-pencil.svg";
import starFill from "./glyphs/star-fill.svg";
import tray from "./glyphs/tray.svg";
import xmarkCircleFill from "./glyphs/xmark-circle-fill.svg";
import xmark from "./glyphs/xmark.svg";

/** The image for each kit glyph. Imported SVGs become vector drawables in the Android build. */
export const androidGlyphImages: Readonly<Record<AndroidGlyphName, ImageLoader>> = {
  "chevron-right": chevronRight,
  "chevron-left": chevronLeft,
  "chevron-down": chevronDown,
  "chevron-up": chevronUp,
  checkmark,
  xmark,
  "xmark-circle-fill": xmarkCircleFill,
  magnifyingglass,
  ellipsis,
  plus,
  minus,
  "arrow-up-right": arrowUpRight,
  "delete-left": deleteLeft,
  "info-circle-fill": infoCircleFill,
  "checkmark-circle-fill": checkmarkCircleFill,
  "exclamationmark-triangle-fill": exclamationmarkTriangleFill,
  "exclamationmark-octagon-fill": exclamationmarkOctagonFill,
  tray,
  "star-fill": starFill,
  "square-and-arrow-up": squareAndArrowUp,
  "square-and-arrow-down": squareAndArrowDown,
  "square-and-pencil": squareAndPencil,
  "arrow-clockwise": arrowClockwise,
  "arrow-left-arrow-right": arrowLeftArrowRight,
  "arrow-up-arrow-down": arrowUpArrowDown,
  "line-3-horizontal": line3Horizontal,
  "line-3-horizontal-decrease": line3HorizontalDecrease,
  "list-bullet": listBullet,
  "person-fill": personFill,
  "bell-fill": bellFill,
  "play-fill": playFill,
  "lock-fill": lockFill,
};
