export { run, DEFAULT_THEME } from "./glide.ts";
export type {
  RunOpts,
  Glide,
  Direction,
  SwapContext,
  SwapHandler,
  ChangeDetail,
  StepContext,
  StepDetail,
  StepHandler,
  MountContext,
  GlideScript,
  GlideEvents,
  TransitionDetail,
} from "./glide.ts";
export { parse } from "./parse.ts";
export type { ParsedDeck, Slide, StepDefaults } from "./parse.ts";
export {
  DEFAULT_TRANSITION,
  DEFAULT_DURATION,
  DEFAULT_STEP_TRANSITION,
  DEFAULT_STEP_DURATION,
  DEFAULT_PRINT_SIZE,
} from "./frontmatter.ts";
export type {
  Frontmatter,
  HeaderItem,
  Layout,
  PrintSize,
  Transition,
} from "./frontmatter.ts";
export { registerTransition } from "./transitions/index.ts";
export type { TransitionDef, TransitionParams } from "./transitions/index.ts";
