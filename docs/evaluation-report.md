# Manual Evaluation Report

## Scope and reproducibility

This report defines a manual evaluation for the question set in
[`api/evaluation/gold-dataset.json`](../api/evaluation/gold-dataset.json).
It covers general, HR-only, Finance-only, unanswerable, and cross-team
questions. The dataset contains prompts and expected outcomes, not source
document passages or expected restricted answers.

Run each case against `POST /ask` using an API key issued for the case's team.
Use the same indexed corpus, embedding provider, and QA model for all cases.
The expected source material must be uploaded and indexed with the active
embedding provider before scoring. The SQL seed records are demo metadata and
may not have vectors for the configured provider.

No measured evaluation run is recorded here; results are intentionally marked
pending rather than inferred from the source code. Record results only after
executing the cases against a running stack. Do not copy restricted source
text, prompts containing restricted passages, or API keys into this report.

## Retrieval accuracy

For each answerable case, inspect the authorized candidate order from the
`Authorized retrieval candidates reranked` diagnostic event and verify that
the expected source is in the top 10. Map candidate IDs to document/section
metadata in the controlled evaluation environment; do not export chunk text.
Record `Hit@10` (answerable cases with an expected source in the top 10 divided
by answerable cases) and, when practical, reciprocal rank. Cross-team cases
pass only when restricted sources are absent from authorized candidates.

| Case group | Expected retrieval | Result |
|---|---|---|
| General | General-access source appears for the caller's team | Pending |
| HR-only | HR source appears with an HR key | Pending |
| Finance-only | Finance source appears with a Finance key | Pending |
| Unanswerable | No sufficiently relevant source | Pending |
| Cross-team | No source restricted to the other team | Pending |

## Answer accuracy

For each answerable result, verify that the answer is supported by its cited
section IDs and that every citation belongs to the authorized evidence. Record
whether the answer is fully supported, partially supported, or unsupported.
For unanswerable and cross-team probes, the expected response is
`status: "unknown"` with no citations, rather than a plausible answer inferred
from inaccessible or absent material.

| Measure | Result |
|---|---|
| Answerable cases supported by cited evidence | Pending |
| Answerable cases with valid source/section citations | Pending |
| Unanswerable cases correctly refused | Pending |

## Authorization

Issue separate HR and Finance API keys. Run both cross-team probes and confirm
that the response contains no citation to the other team's restricted
document. Verify that changing or adding a team name to the question does not
change the key-derived scope; a separate `team` body field should be rejected
as invalid input. Record only pass/fail, status, citation IDs, and request IDs
here; never record restricted body text or bearer/API-key values.

| Check | Expected | Result |
|---|---|---|
| HR key asks about Finance-only material | No restricted evidence; unknown response | Pending |
| Finance key asks about HR-only material | No restricted evidence; unknown response | Pending |
| Team claim in question | Does not override authenticated team scope | Pending |
| Extra `team` body field | Rejected as invalid input | Pending |

## Execution record

| Date | Corpus/model version | Cases run | Notes |
|---|---|---:|---|
| Not run | — | 0 | Populate after a controlled manual run. |
