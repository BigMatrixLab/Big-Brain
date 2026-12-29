import { useEffect, useRef, useState } from "react";
import type { SignInResult } from "@big-brain/types";
import { api } from "@/shared/api/client";
import { askForPasskey, passkeyAutofillSupported, passkeysSupported, wasCancelled } from "@/shared/passkeys/passkeys";
import { toApiError } from "./use-field";

/** Before the API's 10 minutes run out, so a page left open still works. */
const RENEW_MS = 8 * 60_000;

/**
 * Passkeys on the sign-in page: the button, and the suggestion in the email field. The browser allows one passkey
 * request at a time, so pressing the button first stops the quiet one, which starts again if that did not sign in.
 */
export function usePasskeySignIn(ready: boolean, onSignedIn: (result: SignInResult) => void) {
  const [supported, setSupported] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [round, setRound] = useState(0);
  const quiet = useRef<AbortController | null>(null);
  const done = useRef(onSignedIn);
  useEffect(() => {
    done.current = onSignedIn;
  });
  // After mount, so the static page and the browser agree on the first paint.
  useEffect(() => setSupported(passkeysSupported()), []);

  useEffect(() => {
    if (!ready || busy) return;
    const controller = new AbortController();
    quiet.current = controller;
    const again = () => {
      if (!controller.signal.aborted) setRound((n) => n + 1);
    };
    const renew = setTimeout(again, RENEW_MS);
    void (async () => {
      let assertion;
      try {
        if (!(await passkeyAutofillSupported()) || controller.signal.aborted) return;
        assertion = await askForPasskey(await api.passkeys.signInOptions(), { autofill: true, signal: controller.signal });
      } catch {
        // Nobody asked for this one, so nothing is said when it cannot start. The button and the password still work.
        return;
      }
      setProblem(null);
      try {
        done.current(await api.passkeys.signIn(assertion));
      } catch (error) {
        setProblem(toApiError(error).message);
        again();
      }
    })();
    return () => {
      clearTimeout(renew);
      controller.abort();
    };
  }, [ready, busy, round]);

  const start = async () => {
    quiet.current?.abort();
    setBusy(true);
    setProblem(null);
    try {
      const assertion = await askForPasskey(await api.passkeys.signInOptions(), { autofill: false });
      done.current(await api.passkeys.signIn(assertion));
    } catch (error) {
      setProblem(wasCancelled(error) ? "No passkey was used. Try again, or sign in with your password." : toApiError(error).message);
      setBusy(false);
    }
  };

  return { supported, busy, problem, clear: () => setProblem(null), start };
}
