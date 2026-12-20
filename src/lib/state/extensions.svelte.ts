import { tsunagu } from "#lib/server-adapters/tsunagu/index.ts";
import { baseUrl } from "#lib/server-adapters/tsunagu/gql.ts";
import type { Extension } from "#lib/server-adapters/types.ts";
import { errorMessage } from "#lib/core/util.ts";

class ExtensionsState {
  installed = $state<Extension[]>([]);
  loading   = $state(false);
  error     = $state<string | null>(null);
  #server: string | null = null;
  #pending: Promise<void> | null = null;

  load(force = false): Promise<void> {
    const server = baseUrl();
    if (!force && this.#server === server) return this.#pending ?? Promise.resolve();
    this.#server = server;
    this.loading = true;
    this.error = null;
    const pending: Promise<void> = tsunagu.installedExtensions()
      .then((list) => { if (this.#pending === pending) this.installed = list; })
      .catch((e) => {
        if (this.#pending !== pending) return;
        this.error = errorMessage(e);
        this.#server = null;
      })
      .finally(() => {
        if (this.#pending !== pending) return;
        this.loading = false;
        this.#pending = null;
      });
    this.#pending = pending;
    return pending;
  }
}

export const extensionsState = new ExtensionsState();
