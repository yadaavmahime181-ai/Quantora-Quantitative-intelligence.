import { useSyncExternalStore } from "react";

const noopSubscribe = () => () => {};

/** true after hydration on the client, false during SSR — without setState in an effect. */
export default function useMounted() {
  return useSyncExternalStore(noopSubscribe, () => true, () => false);
}
