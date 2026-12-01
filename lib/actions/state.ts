// Client-safe action state shared by forms (client) and server actions.
// Must not import anything server-only: client components import this file.

/** Uniform return type for every server action used with useActionState. */
export type ActionState =
  | { status: "idle" }
  | { status: "success"; message: string }
  | {
      status: "error";
      message: string;
      fieldErrors?: Record<string, string[] | undefined>;
      /** Submitted values, so the form can restore them (React 19 resets forms after an action). */
      values?: Record<string, string>;
    };

export const IDLE_STATE: ActionState = { status: "idle" };
