// Labels for edit jobs and versions, shared by the jobs pages and the project page.
export const JOB_LABEL: Record<string, string> = {
  briefed: "Briefed, cutting",
  internal_review: "With the lead",
  client_review: "With the client",
  changes_requested: "Changes requested",
  approved: "Approved",
};

export const JOB_TONE: Record<string, string> = {
  briefed: "bg-blue-tint text-blue",
  internal_review: "bg-amber-tint text-amber",
  client_review: "bg-amber-tint text-amber",
  changes_requested: "bg-red-tint text-red",
  approved: "bg-green-tint text-green",
};

export const VERSION_LABEL: Record<string, string> = {
  submitted: "Waiting for the lead",
  sent_to_client: "With the client",
  changes_requested: "Changes requested",
  approved: "Approved",
  superseded: "Replaced",
};
