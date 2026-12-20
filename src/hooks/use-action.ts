import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

/** Runs a server action, refreshes what is on screen and reports the outcome. */
export function useAction<TIn, TOut>(
  action: (input: TIn) => Promise<TOut>,
  opts: { success?: string | ((result: TOut) => string | undefined); onDone?: (result: TOut) => void } = {},
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: action,
    onSuccess: async (result) => {
      await queryClient.invalidateQueries();
      const msg = typeof opts.success === "function" ? opts.success(result) : opts.success;
      if (msg) toast.success(msg);
      opts.onDone?.(result);
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Something went wrong."),
  });
}
