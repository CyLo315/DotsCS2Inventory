import { useEffect, useState } from "react";
import type { ServiceResult } from "./types";

type State<T> = { data: T | null; origin: ServiceResult<T>["origin"] | null; loading: boolean; error: string | null };

/** Runs a service call and tracks loading/error state. Re-runs when deps change. */
export function useService<T>(call: () => Promise<ServiceResult<T>>, deps: unknown[]): State<T> {
  const [state, setState] = useState<State<T>>({ data: null, origin: null, loading: true, error: null });
  useEffect(() => {
    let alive = true;
    setState((s) => ({ ...s, loading: true, error: null }));
    call()
      .then((r) => alive && setState({ data: r.data, origin: r.origin, loading: false, error: null }))
      .catch((e: unknown) => alive && setState({ data: null, origin: null, loading: false, error: e instanceof Error ? e.message : String(e) }));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return state;
}
