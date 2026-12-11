/// <reference types="vite/client" />

import type { DpayApi } from "../shared/types";

declare global {
  interface Window {
    dpay: DpayApi;
  }
}

export {};
