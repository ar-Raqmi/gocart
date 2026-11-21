import type { RequestEventRow } from "./types";

export interface Receiver { name: string; title: string }

/**
 * Who took the goods according to a `receive` event: the person named on it. Events written before the receiver was
 * recorded (and any event without one) fall back to the acting user.
 */
export function receiverOf(event: RequestEventRow | undefined): Receiver {
  if (!event) return { name: "", title: "" };
  if (event.receiver_name) return { name: event.receiver_name, title: event.receiver_title };
  return { name: event.actor_name ?? "", title: event.actor_title ?? "" };
}
