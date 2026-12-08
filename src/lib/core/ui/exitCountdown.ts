import { mount, unmount } from "svelte";
import ExitCountdown from "#lib/components/settings/ExitCountdown.svelte";

// Resolves when the countdown runs out or the user closes it, for the caller to quit Moku.
export function showExitCountdown(title: string, body: string): Promise<void> {
  return new Promise(resolve => {
    const instance = mount(ExitCountdown, {
      target: document.body,
      props: { title, body, onDone: () => { void unmount(instance); resolve(); } },
    });
  });
}
