import { mount, unmount } from "svelte";
import StorageWarningDialog from "#lib/components/downloads/StorageWarningDialog.svelte";

let open: Promise<boolean> | null = null;

// Asks whether to queue downloads that may not fit; a second request while it is open gets the same answer.
export function confirmStorageOverrun(): Promise<boolean> {
  open ??= new Promise<boolean>(resolve => {
    const instance = mount(StorageWarningDialog, {
      target: document.body,
      props: {
        onConfirm: () => { void unmount(instance); resolve(true); },
        onCancel:  () => { void unmount(instance); resolve(false); },
      },
    });
  }).finally(() => { open = null; });
  return open;
}
