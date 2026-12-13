export { run, DEFAULT_THEME } from "./deck.ts";
export type {
  RunOpts,
  Deck,
  Direction,
  SwapContext,
  SwapHandler,
  ChangeDetail,
  StepContext,
  StepDetail,
  StepHandler,
  DeckScript,
  DeckEvents,
  TransitionDetail,
} from "./deck.ts";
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
export { onUnmount, currentSlide } from "./scripts.ts";
