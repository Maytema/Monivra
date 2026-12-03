// What happens to the data when a person signs in: decided here, so the rule is one place and can be tested.
// `cloud` means the account has a copy; `phone` means the phone has records (operations), not only the starter set.
export type StartAction = "nothing" | "upload" | "download" | "ask";

export function startAction(cloud: boolean, phone: boolean): StartAction {
  if (cloud && phone) return "ask";
  if (cloud) return "download";
  if (phone) return "upload";
  return "nothing";
}
