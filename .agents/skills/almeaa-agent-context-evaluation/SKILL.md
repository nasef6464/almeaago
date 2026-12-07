---
name: almeaa-agent-context-evaluation
description: Use for agent orchestration, context retrieval, skill selection, tool adoption, memory and model evaluation.
---

# almeaa-agent-context-evaluation

Start with exact HEAD, current checkpoint and task scope. Load only relevant canonical skills. Use graph hints and targeted search, verify against source, never treat graph as authoritative. Record writer ownership; delegate only to actual available agents and never simulate independent review. Evaluate candidate skills on positive, negative and unsafe triggers and representative tasks with expected outcomes; compare baseline on correctness, regressions, cost/time where measurable. For AI evaluation use versioned synthetic cases, adversarial inputs, refusal/grounding tests and deterministic graders where appropriate; record model/provider/version, sample size and limitations. Keep project memory in existing Git records; redact secrets/student data. No external uploads or unreviewed installs. Tool status must distinguish tested, installed and merely documented.

## Explain skill routing when the task changes
The lead chooses the route from the approved task; the router resolves it to skills but does not infer intent. Record the task outcome, chosen route and reason, the primary skills actually used, and the evidence that would warrant widening or changing that route. Example: a failed bank save starts with bug reproduction; add UI/API skills when the observed form/request or server response warrants them. Do not load every skill or mistake a proposed route for installed or executed tooling.
