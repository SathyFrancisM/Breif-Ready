export type Status = "confirmed" | "unclear";
export type Priority = "high" | "medium" | "low";
export type Requirement = {
  id: string;
  title: string;
  category: string;
  status: Status;
  evidence: string;
  reason: string;
  suggestedClarification: string;
  manual?: boolean;
  userAdded?: boolean;
};
export type MissingDecision = {
  id: string;
  title: string;
  category: string;
  reason: string;
  suggestedQuestion: string;
  manual?: boolean;
};
export type ClientQuestion = {
  id: string;
  question: string;
  priority: Priority;
  reason: string;
  relatedRequirement: string;
  selected: boolean;
  manual?: boolean;
};
export type ChecklistTask = {
  id: string;
  title: string;
  status: "confirmed" | "pending";
  completed: boolean;
  manual?: boolean;
  sourceId?: string;
};
export type Analysis = {
  projectOverview: string;
  requirements: Requirement[];
  missingDecisions: MissingDecision[];
  clientQuestions: ClientQuestion[];
  reviewFlags: string[];
  sample?: boolean;
};
export type ProjectBrief = {
  id: string;
  name: string;
  originalMessage: string;
  analysis: Analysis;
  sections: Record<string, string>;
  tasks: ChecklistTask[];
  updatedAt: string;
  manualSections?: boolean;
};
