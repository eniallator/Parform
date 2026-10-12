import type { UnionToTuple } from "niall-utils/core";

import type { InitParserObject } from "./parser.ts";
import type { AnyParserRecord, AnySiblingContext } from "./types.ts";

export namespace PathFlags {
  export type Parent = "..";
  export type Root = "~";
}

export const PATH_PARENT: PathFlags.Parent = "..";
export const PATH_ROOT: PathFlags.Root = "~";

export type Path = readonly PropertyKey[];

declare const dependencySymbol: unique symbol;
declare const dependencyModeSymbol: unique symbol;

/** What a dependency's `T` means: `"accepts"` is the type its consumer is prepared to receive (so
 * it has to cover everything the path might resolve to, `undefined` included), `"value"` is a
 * value the path's content is merely compared against (so it only has to fit within that type). */
export type DependencyMode = "accepts" | "value";

export interface Dependency<
  T,
  P extends Path = Path,
  M extends DependencyMode = "accepts",
> {
  readonly [dependencySymbol]: T;
  readonly [dependencyModeSymbol]: M;
  readonly path: P;
}

export type AnyDependency = Dependency<unknown, Path, DependencyMode>;
export type AnyDependencies = readonly AnyDependency[];

export const dependency =
  <T>() =>
  <const P extends Path, M extends DependencyMode = "accepts">(
    ...path: P
  ): Dependency<T, P, M> =>
    ({ path }) as Dependency<T, P, M>;

/** Maps a tuple of `Dependency<T, P>` to the tuple of their `T`s, e.g. for spreading resolved
 * values positionally into a multi-dependency compute function. */
export type DependencyValues<Deps extends AnyDependencies> = {
  [K in keyof Deps]: Deps[K] extends Dependency<infer T, Path, DependencyMode>
    ? T
    : never;
};

/** Cancels every adjacent `[key, ".."]` pair, left to right - a leftover leading `".."` means the
 * path reaches further up than this reduction alone can tell. `PrevItem` holds the one real key
 * (if any) seen just before the current position, not yet emitted because it might still be
 * cancelled by what comes next; it's cleared (defaults to `never`) whenever the held-back key
 * actually gets cancelled or committed. Without tracking this, a bare `First extends
 * PathFlags.Parent` check on its own can't tell "a leftover `".."` with nothing before it to
 * cancel" apart from "a real key that's about to be cancelled" - both look like `PropertyKey` at
 * that position - so two consecutive `".."` (e.g. two real levels up, written as `["..", "..",
 * "plan"]`) would wrongly cancel each other out instead of staying as two leftover hops. */
export type ResolvePath<P extends Path, PrevItem = never> = P extends readonly [
  infer First extends PropertyKey,
  ...infer Rest extends Path,
]
  ? First extends PathFlags.Parent
    ? [PrevItem] extends [never]
      ? readonly [First, ...ResolvePath<Rest>]
      : ResolvePath<Rest>
    : [PrevItem] extends [never]
      ? ResolvePath<Rest, First>
      : readonly [PrevItem, ...ResolvePath<Rest, First>]
  : [PrevItem] extends [never]
    ? readonly []
    : readonly [PrevItem];

/** Runtime mirror of {@link ResolvePath} - JS has no fixed-point recursive conditional types, so
 * this collapses each `[key, ".."]` pair with a single stack pass instead. */
export const resolvePath = (path: Path): Path => {
  const resolved: PropertyKey[] = [];
  for (const segment of path) {
    if (
      segment === PATH_PARENT &&
      resolved.length > 0 &&
      resolved.at(-1) !== PATH_PARENT
    ) {
      resolved.pop();
    } else {
      resolved.push(segment);
    }
  }
  return resolved;
};

export interface DependencyError<
  Declared extends Path = Path,
  Resolved extends Path = Path,
  Kind extends "missing-path" | "type-mismatch" =
    "missing-path" | "type-mismatch",
  Expected = unknown,
  Found = unknown,
> {
  readonly __error: `dependency ${Kind}`;
  readonly declaredPath: Declared;
  readonly resolvedPath: Resolved;
  readonly expected?: Expected;
  readonly found?: Found;
}

/** True when `A`'s length isn't a fixed literal - a table's row-array or a list's item-array,
 * whose real length is a runtime fact (rows/items can be added or removed), as opposed to one
 * table row's own fixed-width column tuple, whose arity is known up front. */
type IsDynamicArray<A extends readonly unknown[]> = number extends A["length"]
  ? true
  : false;

/** Whether a dependency declaring `T` is compatible with what a path actually resolves to
 * (`Found`) - accepting subtyping in EITHER direction, since a `Dependency` is built two
 * different ways with two different natural directions: `dependency<T>()(...)` lets a caller
 * declare a (possibly wider) type it'll treat the value as (`Found extends T`), while
 * `equals`/`satisfies` infer `T` as the narrow literal value being compared against a (possibly
 * wider) real type, e.g. a `selectParser`'s `"a" | "b"` (`T extends Found`). Tuple-wrapped so a
 * union `Found` is checked as one whole type, not distributed member-by-member. Whichever
 * direction matches, `Found`'s own possible `undefined` (from indexing a dynamic array - see
 * {@link ResolveValue}) must still show up in `T` too - matching one specific case can't
 * let a caller silently ignore that the value might not exist at all. */
type Compatible<Found, T, M extends DependencyMode> = (
  [Found] extends [T] ? true : [T] extends [Found] ? true : false
) extends true
  ? M extends "value"
    ? true
    : undefined extends Found
      ? undefined extends T
        ? true
        : false
      : true
  : false;

declare const missingPathSymbol: unique symbol;

/** Stands in for "this path doesn't exist" while resolving a value type, so it can't be confused
 * with a value that exists but is `undefined`. */
type MissingPath = typeof missingPathSymbol;

/** The type found at `Remaining` below `V`, including `undefined` if any step along the way might
 * not exist - `undefined` in `V` is stripped only to index into the rest, then unioned back into
 * the result so it bubbles up to the final type. Indexing a dynamic array (a table's rows, a
 * list's items) adds `undefined` itself, since its real length is a runtime fact; a fixed-width
 * tuple needs no such widening - TS's own indexed access already resolves an out-of-range literal
 * index to `undefined`, and an in-range one to the exact element type. Resolves to
 * {@link MissingPath} (in the union) wherever a key doesn't exist. */
type ResolveValue<V, Remaining extends Path> = Remaining extends readonly [
  infer I extends PropertyKey,
  ...infer Rest extends Path,
]
  ? | (undefined extends V ? undefined : never)
    | ResolveStep<NonNullable<V>, I, Rest>
  : V;

type ResolveStep<
  V,
  I extends PropertyKey,
  Rest extends Path,
> = V extends AnyParserRecord
  ? I extends keyof V
    ? ResolveValue<V[I], Rest>
    : MissingPath
  : V extends readonly unknown[]
    ? I extends keyof V
      ? ResolveValue<
          IsDynamicArray<V> extends true ? V[I] | undefined : V[I],
          Rest
        >
      : MissingPath
    : MissingPath;

/** Checks an already-resolved (no `".."` left) path against `O`: existence, then type. */
type CheckDepExists<
  O extends AnyParserRecord,
  Declared extends Path,
  Resolved extends Path,
  T,
  M extends DependencyMode,
> = Resolved extends readonly []
  ? { pending: null }
  : ResolveValue<O, Resolved> extends infer Found
    ? [Extract<Found, MissingPath>] extends [never]
      ? Compatible<Found, T, M> extends true
        ? { pending: null }
        : DependencyError<Declared, Resolved, "type-mismatch", T, Found>
      : DependencyError<Declared, Resolved, "missing-path">
    : never;

/** Per-dependency step of the per-container algorithm: resolve what this container's own `O`
 * can answer immediately, defer the rest (one `".."` hop consumed) for the parent to try. */
type ResolveDependency<
  O extends AnyParserRecord,
  Dep extends AnyDependency,
  IsRoot extends boolean,
> =
  Dep extends Dependency<
    infer T,
    infer Declared extends Path,
    infer M extends DependencyMode
  >
    ? Declared extends readonly [PathFlags.Root, ...infer Rest extends Path]
      ? IsRoot extends true
        ? CheckDepExists<O, Declared, Rest, T, M>
        : { pending: Dep }
      : ResolvePath<Declared> extends infer Resolved extends Path
        ? Resolved extends readonly [
            PathFlags.Parent,
            ...infer Rest extends Path,
          ]
          ? IsRoot extends true
            ? DependencyError<Declared, Resolved, "missing-path">
            : { pending: Dependency<T, Rest, M> }
          : CheckDepExists<O, Declared, Resolved, T, M>
        : never
    : never;

/** `Deps extends readonly [...] ? ... : ...` below is a bare-type-parameter (distributive)
 * conditional, which for `Deps = never` (a field with no deps at all - the common case)
 * collapses the WHOLE conditional straight to `never`, skipping both branches, rather than
 * hitting the empty-tuple fallback. Guarding `[Deps] extends [never]` first (the standard
 * tuple-wrap idiom for testing never-ness non-distributively) heads that off before the
 * distributive check ever sees a `never` input. */
type ValidateDeps<
  O extends AnyParserRecord,
  Deps extends AnyDependencies,
  IsRoot extends boolean,
> = [Deps] extends [never]
  ? { valid: true; pending: readonly [] }
  : Deps extends readonly [
        infer Head extends AnyDependency,
        ...infer Tail extends AnyDependencies,
      ]
    ? ResolveDependency<O, Head, IsRoot> extends infer HeadResult
      ? HeadResult extends DependencyError
        ? HeadResult
        : HeadResult extends { pending: infer P }
          ? ValidateDeps<O, Tail, IsRoot> extends infer TailResult
            ? TailResult extends DependencyError
              ? TailResult
              : TailResult extends {
                    valid: true;
                    pending: infer TP extends AnyDependencies;
                  }
                ? {
                    valid: true;
                    pending: P extends AnyDependency ? readonly [P, ...TP] : TP;
                  }
                : never
            : never
          : never
      : never
    : { valid: true; pending: readonly [] };

/** Flattens every field's own `deps` (declared relative to this container) into one tuple.
 * Guarded against the all-fields-have-no-deps case (`AllDeps` is `never`) before ever calling
 * `UnionToTuple` on it - `niall-utils`' `UnionToTuple<never>` doesn't return `never` or `readonly
 * []`, it returns `[never]` (a real one-element tuple wrapping a `never` element, an artifact of
 * its `Exclude`-based recursion), which would otherwise flow on and collapse a later distributive
 * check (`ResolveDependency`) straight to `never`. */
type FieldDeps<Fields> = {
  [K in keyof Fields]: Fields[K] extends {
    deps?: infer D extends AnyDependencies;
  }
    ? D[number]
    : never;
}[keyof Fields] extends infer AllDeps
  ? [AllDeps] extends [never]
    ? readonly []
    : UnionToTuple<AllDeps>
  : never;

/** The per-container validation gate shared by `groupParser` and `createParsers`. Resolves
 * whatever dependencies this container's own `O` can answer, and returns the still-pending
 * remainder (always empty when `IsRoot` is true, since there's nowhere left to defer to). */
export type ValidateScope<
  O extends AnyParserRecord,
  Fields extends InitParserObject<O>,
  IsRoot extends boolean,
> =
  FieldDeps<Fields> extends infer Deps extends AnyDependencies
    ? ValidateDeps<O, Deps, IsRoot>
    : never;

/** Runtime mirror of {@link ResolveDependency}'s path algebra (existence/type checks are
 * compile-time only - JS has no use for them at runtime). Used by `groupParser` to compute the
 * actual `deps` it exposes to whatever contains it. */
export const resolveDependency = (
  dep: { path: Path },
  isRoot: boolean
): { path: Path } | null => {
  if (dep.path[0] === PATH_ROOT) {
    return isRoot ? null : dep;
  }

  const resolved = resolvePath(dep.path);
  if (resolved[0] === PATH_PARENT) {
    return isRoot ? null : { path: resolved.slice(1) };
  }

  return null;
};

/** `"~"` needs no registry-level handling - it's dispatched to the absolute variant here, once,
 * before the path ever reaches a `FieldRegistry`. */
export const getPath = (siblings: AnySiblingContext, path: Path): unknown =>
  path[0] === PATH_ROOT
    ? siblings.getAbsolute(path.slice(1))
    : siblings.get(path);

export const subscribePath = (
  siblings: AnySiblingContext,
  path: Path,
  cb: (value: unknown) => void
): (() => void) =>
  path[0] === PATH_ROOT
    ? siblings.subscribeAbsolute(path.slice(1), cb)
    : siblings.subscribe(path, cb);
