// What the person reads when an account step fails: short, in the words of the application (English keys, translated).
import type { AuthErrorReason } from "../services/auth/http.ts";

export const accountMessage = (reason: AuthErrorReason | "invalid-email" | "copy-unreadable" | "no-copy"): string => {
  switch (reason) {
    case "rate-limited":
      return "Too many attempts. Wait a few minutes and try again.";
    case "invalid-code":
      return "The code is wrong or has expired. Check it or ask for a new one.";
    case "pro-required":
      return "Cloud copies are not available yet. They will come with the subscription. Your data stays on this phone.";
    case "not-configured":
      return "Accounts are not set up in this version of the application.";
    case "network":
      return "No connection. Check the internet and try again.";
    case "invalid-email":
      return "Enter a valid e-mail address.";
    case "copy-unreadable":
      return "The copy in the cloud could not be read.";
    case "no-copy":
      return "There is no copy in the cloud yet.";
    case "unexpected":
      return "Something went wrong. Try again.";
  }
};
