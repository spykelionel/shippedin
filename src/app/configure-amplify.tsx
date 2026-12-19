"use client";

import { Amplify } from "aws-amplify";
import { backendReady, outputs } from "@/lib/amplify/outputs";

// Runs once in the browser. layout.tsx is a server component, so configuration lives here.
if (backendReady) {
  Amplify.configure(outputs, { ssr: true });
}

export function ConfigureAmplify() {
  return null;
}
