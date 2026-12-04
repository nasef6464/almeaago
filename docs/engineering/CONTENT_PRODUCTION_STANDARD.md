# ALMEAA educational content production and design
2026-12-03. Companion to the institutional capability standard, existing product and learning contracts, and active plan03. Not a parallel roadmap or permission to publish content, integrate services, or change live questions.

## Production pipeline
1. Curriculum owner: define curriculum source, objective, learner age, prerequisite, intended difficulty, skill identifier and approved question type.
2. Author: produce original Arabic/English stem, answer, distractors, explanation and feedback; solve independently. Preserve existing question identity/version model. Distinguish intended difficulty from measured calibration.
3. Visual designer: choose a diagram, graph, illustration, animation or activity for a learning purpose. Exact math/geometry is generated from validated parameters, not guessed from an image. Keep editable source and approved asset references. Validate RTL/LTR, labels, units, coordinates, contrast, mobile legibility, accessibility and copyright.
4. Reviewer: independently verify mathematics/facts, pedagogy, language equivalence, ambiguity, distractors, accessibility, taxonomy and provenance. Record corrections and actual review state.
5. Delivery: validate existing bank schema/relations, approved author-review-publish workflow, media and learner visibility. Never expose answer keys during active assessment. No direct publish or real-data modifications without authorization.
6. Evaluation: review anonymized/authorized learning evidence, item statistics and feedback. Never fabricate psychometric measurements or learning efficacy. Revise through existing versioning and approval.

## Tools and interoperability candidates
| Tool / standard | Use | Adoption boundary |
|---|---|---|
| Existing React/Vite, question renderer and math stack | Primary delivery and rendering | inspect actual versions, reuse before new dependency |
| SVG / MathML / LaTeX | precise scalable diagrams and math | sanitize SVG/HTML; accessible alternatives; test current renderer |
| H5P | reusable interactive activities | inspect library licenses, accessibility, integration, storage and sandbox; optional pilot only |
| 1EdTech QTI 3 | question/test exchange | map approved item types, metadata and scoring; round-trip test; no certification claim |
| JSXGraph / GeoGebra | mathematical interactive diagrams | evaluate accuracy, license/commercial terms and local/offline behavior before adoption |
| STACK / Moodle question tooling | reference for mathematical assessment design | inspect scoring, CAS security and integration cost; do not replace ALMEAA scoring |
| Inkscape / diagrams.net | editable technical and educational graphics | local workflow, export sanitized SVG, record source |
| CAST UDL / WCAG | instructional accessibility | manual and automated evidence, not certification |
| National eLearning Center (Saudi Arabia) | content quality reference | verify applicable requirements and legal status before compliance claim |
| Existing media tools / optional image generation | original illustrations, captions and media | review accuracy, rights, privacy and age suitability; no student data sent externally |

For every candidate document immutable version, license, dependencies, data flows, cost, scope, test and rollback before activation. These are candidate references, not installed integrations. Prefer native deterministic rendering for exact assessment graphics, and keep external media/design tools optional. The agent code language is English; content and learner-facing language remain Arabic/English as specified by the product.

## Sources
- https://nelc.gov.sa/en/regulations-and-standards/elearning-content-standards
- https://www.1edtech.org/standards/qti
- https://www.1edtech.org/standards/qti/accessibility
- https://udlguidelines.cast.org/
- https://h5p.org/getting-started
- https://www.w3.org/TR/WCAG22/
Other tool names above are candidates requiring official source and version verification.
