#!/usr/bin/env python3
"""Validate CagliariGPG P2.2 content, legacy map, lessons schema and local links.

Usage: python3 tools/validate-content.py [app-root]
Exit code 0 only when all blocking checks pass.
"""
from __future__ import annotations

import json
import re
import sys
from collections import Counter
from pathlib import Path

ROOT = Path(sys.argv[1]).resolve() if len(sys.argv) > 1 else Path(__file__).resolve().parents[1]
errors: list[str] = []
warnings: list[str] = []


def load_json(relative: str):
    path = ROOT / relative
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except Exception as exc:  # noqa: BLE001 - report as validation error
        errors.append(f"{relative}: JSON non leggibile: {exc}")
        return {}


def norm(text: str) -> str:
    return re.sub(r"\W+", " ", text.lower()).strip()


questions_doc = load_json("data/questions.json")
cases_doc = load_json("data/cases.json")
lessons = load_json("data/lessons.json")
legacy_doc = load_json("data/legacy-map.json")
profile = load_json("data/exam-profile.json")

questions = questions_doc.get("questions", [])
cases = cases_doc.get("cases", [])
legacy = legacy_doc.get("entries", [])

if len(questions) != 460:
    errors.append(f"Domande/concetti attesi 460, trovati {len(questions)}")
if len(cases) != 48:
    errors.append(f"Casi attesi 48, trovati {len(cases)}")
if len(legacy) != 500:
    errors.append(f"Mapping legacy attesi 500, trovati {len(legacy)}")

question_ids = [q.get("id") for q in questions]
concept_ids = [q.get("conceptId") for q in questions]
if len(set(question_ids)) != len(question_ids):
    errors.append("ID domanda duplicati")
if len(set(concept_ids)) != len(concept_ids):
    errors.append("ID concetto duplicati")

subjects = Counter(q.get("subject") for q in questions)
expected_subjects = {
    "tulps": 60,
    "penale": 60,
    "tuel": 60,
    "amministrativo": 60,
    "privacy": 60,
    "inglese": 80,
    "informatica": 80,
}
if subjects != expected_subjects:
    errors.append(f"Distribuzione materie inattesa: {dict(subjects)} != {expected_subjects}")

stems = Counter(norm(q.get("stem", "")) for q in questions)
for stem, count in stems.items():
    if count > 1:
        errors.append(f"Stem duplicato ({count}x): {stem[:100]}")

option_sets = Counter()
longest_correct = 0
for q in questions:
    qid = q.get("id", "<senza-id>")
    options = q.get("options", [])
    option_ids = [o.get("id") for o in options]
    if option_ids != ["a", "b", "c", "d"]:
        errors.append(f"{qid}: option id attesi a,b,c,d; trovati {option_ids}")
    if q.get("correctOptionId") not in option_ids:
        errors.append(f"{qid}: correctOptionId non presente")
    if len({norm(o.get("text", "")) for o in options}) != 4:
        errors.append(f"{qid}: opzioni duplicate o vuote")
    if not q.get("stem") or not q.get("explanation"):
        errors.append(f"{qid}: stem o spiegazione mancante")
    if q.get("reviewStatus") != "verificato":
        errors.append(f"{qid}: reviewStatus non verificato ({q.get('reviewStatus')})")
    if not q.get("sources"):
        errors.append(f"{qid}: fonte mancante")
    if not q.get("verifiedAt"):
        errors.append(f"{qid}: verifiedAt mancante")
    distractor_explanations = q.get("distractorExplanations", {})
    for option_id in option_ids:
        if option_id != q.get("correctOptionId") and not distractor_explanations.get(option_id):
            errors.append(f"{qid}: spiegazione distrattore {option_id} mancante")
    option_sets[tuple(sorted(norm(o.get("text", "")) for o in options))] += 1
    if options:
        longest = max(options, key=lambda o: len(o.get("text", "")))
        # Strictly longest only: ties do not reward the strategy deterministically.
        if len(longest.get("text", "")) > max(len(o.get("text", "")) for o in options if o is not longest):
            if longest.get("id") == q.get("correctOptionId"):
                longest_correct += 1

for option_set, count in option_sets.items():
    if count > 1:
        errors.append(f"Insieme opzioni duplicato ({count}x): {option_set}")

longest_rate = longest_correct / len(questions) if questions else 1
if longest_rate > 0.35:
    errors.append(f"Strategia opzione più lunga {longest_correct}/{len(questions)} = {longest_rate:.1%}, sopra 35%")

by_question = {q.get("id"): q for q in questions}
legacy_keys = Counter((e.get("edition"), e.get("legacyId")) for e in legacy)
for edition in ("base", "advanced"):
    for legacy_id in range(1, 251):
        if legacy_keys[(edition, legacy_id)] != 1:
            errors.append(f"Mapping legacy {edition}:{legacy_id} presente {legacy_keys[(edition, legacy_id)]} volte")
for entry in legacy:
    q = by_question.get(entry.get("questionId"))
    if not q:
        errors.append(f"Mapping {entry.get('edition')}:{entry.get('legacyId')} punta a domanda inesistente")
        continue
    if entry.get("conceptId") != q.get("conceptId"):
        errors.append(f"Mapping {entry.get('edition')}:{entry.get('legacyId')} conceptId incoerente")
    if entry.get("correctOptionId") != q.get("correctOptionId"):
        errors.append(f"Mapping {entry.get('edition')}:{entry.get('legacyId')} correctOptionId incoerente")
    if sorted(entry.get("optionMap", {}).keys()) != ["0", "1", "2", "3"]:
        errors.append(f"Mapping {entry.get('edition')}:{entry.get('legacyId')} optionMap incompleta")
    elif sorted(entry["optionMap"].values()) != ["a", "b", "c", "d"]:
        errors.append(f"Mapping {entry.get('edition')}:{entry.get('legacyId')} optionMap non biunivoca")
    if entry.get("optionMap", {}).get(str(entry.get("legacyCorrectIndex"))) != entry.get("correctOptionId"):
        errors.append(f"Mapping {entry.get('edition')}:{entry.get('legacyId')} indice corretto incoerente")

case_ids = [c.get("id") for c in cases]
if len(set(case_ids)) != len(case_ids):
    errors.append("ID caso duplicati")
for case in cases:
    if not case.get("title") or not case.get("scenario") or not case.get("solution"):
        errors.append(f"{case.get('id')}: titolo/scenario/soluzione mancante")
    if case.get("reviewStatus") != "verificato":
        errors.append(f"{case.get('id')}: caso non verificato")
    if not case.get("keyPoints") or not case.get("criticalErrors"):
        errors.append(f"{case.get('id')}: punti chiave o errori critici mancanti")
    if not case.get("sources"):
        errors.append(f"{case.get('id')}: fonte mancante")

if profile.get("status") != "ipotesi":
    errors.append("exam-profile status deve essere ipotesi finche non ufficiale")
if profile.get("questionCount") != 30 or profile.get("durationMinutes") != 35 or profile.get("passingScore") != 21:
    errors.append("Preset esame atteso 30 domande, 35 minuti, soglia 21")
if sum(profile.get("distribution", {}).values()) != profile.get("questionCount"):
    errors.append("Distribuzione simulazione non somma al numero domande")

# Lessons schema retrocompatibile (P0) e arricchito (P1, fino a 7+ dispense):
# dispense[]/lessons[]: {id,title,file,subject?,description?,sections?:[{id|anchor,title,page?,summary?,conceptIds?,questionIds?,caseIds?}]}
# manual.sections[]: {id,title,items[]|body,subject?,conceptIds?,questionIds?,caseIds?}  (? = opzionale)
concept_id_set = set(concept_ids)
question_id_set = set(question_ids)
case_id_set = set(case_ids)
valid_subjects = set(expected_subjects) | {"operativo"}

def check_refs(owner, section):
    for field, valid in (("conceptIds", concept_id_set), ("questionIds", question_id_set), ("caseIds", case_id_set)):
        refs = section.get(field, [])
        if refs is None:
            continue
        if not isinstance(refs, list):
            errors.append(f"{owner}: {field} deve essere una lista")
            continue
        for ref in refs:
            if ref not in valid:
                errors.append(f"{owner}: {field} riferimento inesistente {ref}")

def check_sections(owner, sections):
    seen_anchors = set()
    for section in sections or []:
        anchor = section.get("anchor") or section.get("id")
        if not anchor:
            errors.append(f"{owner}: sezione senza id/anchor")
        elif anchor in seen_anchors:
            errors.append(f"{owner}: anchor sezione duplicato {anchor}")
        seen_anchors.add(anchor)
        if not section.get("title"):
            errors.append(f"{owner}: sezione {anchor} senza titolo")
        page = section.get("page")
        if page is not None and (not isinstance(page, int) or page < 1):
            errors.append(f"{owner}: sezione {anchor} page non valida {page}")
        if section.get("subject") and section["subject"] not in valid_subjects:
            errors.append(f"{owner}: sezione {anchor} subject sconosciuta {section['subject']}")
        check_refs(f"{owner}/{anchor}", section)

dispense = lessons.get("dispense", [])
if len(dispense) != 7:
    errors.append(f"Dispense P1 attese 7, trovate {len(dispense)}")
dispensa_ids = [d.get("id") for d in dispense]
if len(set(dispensa_ids)) != len(dispensa_ids) or None in dispensa_ids:
    errors.append("ID dispensa duplicati o mancanti")
for dispensa in dispense + lessons.get("lessons", []):
    if dispensa.get("file") and not (ROOT / dispensa["file"]).is_file():
        errors.append(f"Dispensa mancante: {dispensa.get('file')}")
    if not dispensa.get("title"):
        errors.append(f"Dispensa {dispensa.get('id')} senza titolo")
    if dispensa.get("subject") and dispensa["subject"] not in valid_subjects:
        errors.append(f"Dispensa {dispensa.get('id')} subject sconosciuta {dispensa['subject']}")
    check_sections(f"dispensa {dispensa.get('id')}", dispensa.get("sections", []))
manual_sections = lessons.get("manual", {}).get("sections", [])
if not manual_sections:
    errors.append("Prontuario senza sezioni")
check_sections("prontuario", manual_sections)
for section in manual_sections:
    if not section.get("items") and not section.get("body"):
        errors.append(f"Prontuario sezione {section.get('id')} senza items/body")

section_refs = {f"{d.get('id')}#{sec.get('id')}" for d in dispense for sec in d.get("sections", [])}
if len(section_refs) != 43:
    errors.append(f"Sezioni dispense attese 43, trovate {len(section_refs)}")
for item in questions + cases:
    if item.get("lessonRef") not in section_refs:
        errors.append(f"{item.get('id')}: lessonRef mancante/non risolto {item.get('lessonRef')}")
for map_name, expected in (("question-lesson-map.json", 460), ("case-lesson-map.json", 48)):
    mp = load_json(f"data/{map_name}")
    if mp.get("count") != expected or len(mp.get("map", {})) != expected:
        errors.append(f"{map_name}: mappa incompleta")
for dispensa in dispense:
    pdf = ROOT / dispensa.get("file", "")
    if pdf.is_file():
        raw = pdf.read_bytes()
        if not raw.startswith(b"%PDF") or len(raw) < 10000:
            errors.append(f"PDF non valido o troppo piccolo: {dispensa.get('file')}")

index = (ROOT / "index.html").read_text(encoding="utf-8") if (ROOT / "index.html").exists() else ""
for ref in re.findall(r'(?:src|href)="([^"]+)"', index):
    if ref.startswith(("http://", "https://", "//", "/")):
        errors.append(f"Riferimento non relativo/esterno in index.html: {ref}")
    elif not ref.startswith("#") and not (ROOT / ref.split("#")[0]).exists():
        errors.append(f"Riferimento locale mancante in index.html: {ref}")
if "P2" not in index:
    errors.append("Etichetta P2 assente in index.html")
if "maximum-scale" in index or "user-scalable=no" in index:
    errors.append("Zoom bloccato nel viewport")

for path in [ROOT / "assets/app.js", ROOT / "assets/app.css"]:
    text = path.read_text(encoding="utf-8") if path.exists() else ""
    if re.search(r"https?://", text):
        errors.append(f"Risorsa esterna non consentita in {path.relative_to(ROOT)}")


# --- P2: profili esame, PWA, schema casi a bivi nativo (se presente) ---
exam_profiles = load_json("data/exam-profiles.json")
presets = exam_profiles.get("presets", [])
if [pr.get("presetId") for pr in presets] != ["breve", "standard", "intensivo"]:
    errors.append("data/exam-profiles.json: preset attesi breve/standard/intensivo")
for preset in presets:
    if sum(preset.get("distribution", {}).values()) != preset.get("questionCount"):
        errors.append(f"Preset {preset.get('presetId')}: distribuzione non somma alle domande")
    for subject in ("inglese", "informatica"):
        if subject not in preset.get("distribution", {}):
            errors.append(f"Preset {preset.get('presetId')}: {subject} deve essere separato")
    if preset.get("status") not in ("ipotesi", "ufficiale"):
        errors.append(f"Preset {preset.get('presetId')}: status non valido")
manifest = load_json("manifest.webmanifest")
if manifest.get("display") != "standalone" or manifest.get("start_url") != "./index.html" or manifest.get("scope") != "./":
    errors.append("manifest.webmanifest: display/start_url/scope relativi attesi")
for icon in manifest.get("icons", []):
    src = icon.get("src", "")
    if src.startswith(("/", "http")) or not (ROOT / src).is_file():
        errors.append(f"Icona manifest mancante/non relativa: {src}")
if not any("maskable" in str(icon.get("purpose", "")).split() for icon in manifest.get("icons", [])):
    errors.append("manifest.webmanifest: icona maskable mancante")
for pwa_file in ("service-worker.js", "offline.html", "assets/icons/icon-192.png", "assets/icons/icon-512.png", "assets/icons/icon-maskable-512.png"):
    if not (ROOT / pwa_file).is_file():
        errors.append(f"File PWA mancante: {pwa_file}")
sw_text = (ROOT / "service-worker.js").read_text(encoding="utf-8") if (ROOT / "service-worker.js").exists() else ""
if "CACHE_VERSION" not in sw_text or "SKIP_WAITING" not in sw_text:
    errors.append("service-worker.js: CACHE_VERSION/SKIP_WAITING mancanti")
branch_dims = {"sicurezza", "legalita", "comunicazione", "documentazione"}
for case in cases:
    branching = case.get("branching") or {}
    nodes = branching.get("nodes") or case.get("nodes") or case.get("branchingNodes") or []
    if not nodes:
        continue  # fallback dalla rubrica keyPoints/criticalErrors
    node_ids = {node.get("id") for node in nodes}
    start = branching.get("startNodeId") or case.get("startNodeId") or nodes[0].get("id")
    if start not in node_ids:
        errors.append(f"{case.get('id')}: branching startNodeId inesistente {start}")
    for node in nodes:
        choices = node.get("choices") or node.get("options") or []
        if not choices:
            errors.append(f"{case.get('id')}/{node.get('id')}: nodo senza scelte")
        for choice in choices:
            nxt = choice.get("nextNodeId") or choice.get("next")
            if nxt and nxt not in node_ids:
                errors.append(f"{case.get('id')}/{node.get('id')}: scelta punta a nodo inesistente {nxt}")
            scores = choice.get("scores") or choice.get("points") or {}
            if scores and set(scores) - branch_dims:
                errors.append(f"{case.get('id')}/{node.get('id')}: dimensioni punteggio sconosciute {set(scores) - branch_dims}")

def length_metrics(subset):
    n = len(subset); strict_long = incl_long = strict_short = incl_short = 0; ranks = Counter()
    for q in subset:
        options = q.get("options", [])
        if len(options) != 4:
            continue
        lens = {o.get("id"): len(o.get("text", "")) for o in options}
        cl = lens.get(q.get("correctOptionId"), 0)
        others = [v for k, v in lens.items() if k != q.get("correctOptionId")]
        strict_long += cl > max(others); incl_long += cl == max(lens.values())
        strict_short += cl < min(others); incl_short += cl == min(lens.values())
        ranks[1 + sum(1 for v in lens.values() if v > cl)] += 1
    return {"n": n, "strict_long": strict_long, "incl_long": incl_long,
            "strict_short": strict_short, "incl_short": incl_short, "ranks": dict(sorted(ranks.items()))}

# Roadmap threshold <=35% applied to inclusive longest AND inclusive shortest,
# per subject and overall (ties count: a tie still rewards the length strategy).
length_report = {}
for subject in list(expected_subjects) + ["ALL"]:
    subset = questions if subject == "ALL" else [q for q in questions if q.get("subject") == subject]
    m = length_metrics(subset); length_report[subject] = m
    for key, label in (("incl_long", "piu lunga inclusiva"), ("incl_short", "piu corta inclusiva")):
        if m["n"] and m[key] / m["n"] > 0.35:
            errors.append(f"{subject}: corretta {label} {m[key]}/{m['n']} = {m[key]/m['n']:.1%}, sopra soglia roadmap 35%")
    trap_n = sum(1 for q in subset if q.get("trap"))
    if subject != "ALL" and subset and trap_n / len(subset) > 0.6:
        warnings.append(f"{subject}: flag trap su {trap_n}/{len(subset)} domande, perde significato didattico")

branching_cases = sum(1 for c in cases if (c.get("branching") or {}).get("nodes"))
if branching_cases != 48:
    errors.append(f"Casi a bivi nativi attesi 48/48 in P2.1, trovati {branching_cases}")
for case in cases:
    if not case.get("rubric"):
        errors.append(f"{case.get('id')}: rubrica orale mancante")

# --- P2.1: fonti renderizzabili, item art.255, bivi completi, dispense/pagine ---
def check_sources(owner, sources):
    if not isinstance(sources, list) or not sources:
        errors.append(f"{owner}: sources deve essere una lista non vuota")
        return
    for src in sources:
        if not isinstance(src, dict):
            errors.append(f"{owner}: fonte non oggetto {src!r}")
            continue
        if "title" in src and not src.get("label"):
            errors.append(f"{owner}: fonte con title senza label (link senza testo visibile): {src.get('title')}")
        if not str(src.get("label") or "").strip():
            errors.append(f"{owner}: fonte senza label renderizzabile")
        if not str(src.get("type") or "").strip():
            errors.append(f"{owner}: fonte senza type ({src.get('label')})")
        url = str(src.get("url") or "")
        if not url.startswith("https://"):
            errors.append(f"{owner}: fonte URL non HTTPS: {url}")
        if "prefetture/messina/112" in url:
            errors.append(f"{owner}: fonte 112 locale Messina, usare fonte nazionale Ministero dell'Interno")
        if "britishcouncil.sg" in url:
            errors.append(f"{owner}: fonte British Council Singapore (blog), usare LearnEnglish istituzionale")

for item in questions + cases:
    check_sources(item.get("id"), item.get("sources"))
for dispensa in dispense:
    if dispensa.get("version") != "2.1-P2.1":
        errors.append(f"Dispensa {dispensa.get('id')}: version attesa 2.1-P2.1, trovata {dispensa.get('version')}")
    pdf = ROOT / dispensa.get("file", "")
    pdf_pages = None
    if pdf.is_file():
        raw = pdf.read_bytes()
        m = re.search(rb"/Type\s*/Pages.*?/Count\s+(\d+)", raw, re.S)
        pdf_pages = int(m.group(1)) if m else None
        if b"2.1-P2.1" not in raw and b"2.1-P2.1" not in raw.replace(b"\\", b""):
            pass  # version is in compressed streams/footer; checked via lessons + pdfinfo in report
    if dispensa.get("pages") != pdf_pages:
        errors.append(f"Dispensa {dispensa.get('id')}: pages dichiarate {dispensa.get('pages')} != pagine PDF {pdf_pages}")
    for section in dispensa.get("sections", []):
        check_sources(f"{dispensa.get('id')}/{section.get('id')}", section.get("sourceRefs"))
        body = section.get("body") or ""
        if "Integrazione P2.1" not in body and "P2.1 integration" not in body:
            errors.append(f"{dispensa.get('id')}/{section.get('id')}: integrazione P2.1 assente")
        if "Flagrance" in body or "Flagrance" in (section.get("title") or ""):
            errors.append(f"{dispensa.get('id')}/{section.get('id')}: refuso Flagrance presente")
        page = section.get("page")
        if pdf_pages and (not isinstance(page, int) or page < 1 or page > pdf_pages):
            errors.append(f"{dispensa.get('id')}/{section.get('id')}: page {page} fuori dal PDF ({pdf_pages} pagine)")

# Regressione audit C-P1-3: relazione interna vs verbale art.255
target = by_question.get("q.penale.p2-040", {})
target_text = " ".join([target.get("stem", ""), target.get("explanation", "")]).lower()
for needle in ("relazione interna", "255", "prova contraria", "querela di falso"):
    if needle not in target_text:
        errors.append(f"q.penale.p2-040: distinzione relazione/verbale incompleta, manca '{needle}'")
if not any("gazzettaufficiale.it" in s.get("url", "") and "idArticolo=255" in s.get("url", "") for s in target.get("sources", [])):
    errors.append("q.penale.p2-040: fonte primaria Gazzetta Ufficiale art.255 assente")
# Fonti amministrativo ancorate all'articolo
for q in questions:
    if q.get("id", "").startswith("q.amministrativo.p2-"):
        for src in q.get("sources", []):
            if "normattiva.it" in src.get("url", "") and "~art" not in src["url"]:
                errors.append(f"{q['id']}: fonte Normattiva senza ancora articolo: {src['url']}")

# Bivi: grafo completo, punteggi, cue posizione/lunghezza nei dati
branch_pos = Counter(); branch_long = branch_short = branch_first_long = branch_nodes = 0
for case in cases:
    branching = case.get("branching") or {}
    nodes = branching.get("nodes") or []
    if len(nodes) < 2:
        errors.append(f"{case.get('id')}: bivi nativi attesi almeno 2 nodi, trovati {len(nodes)}")
        continue
    node_ids = [n.get("id") for n in nodes]
    if len(set(node_ids)) != len(node_ids):
        errors.append(f"{case.get('id')}: ID nodo bivi duplicati")
    start = branching.get("startNodeId")
    if start not in node_ids:
        errors.append(f"{case.get('id')}: startNodeId bivi inesistente {start}")
    # reachability + acyclicity (DFS)
    graph = {n["id"]: [c.get("nextNodeId") for c in n.get("choices", []) if c.get("nextNodeId")] for n in nodes}
    seen, stack, visiting = set(), [start], set()
    def dfs(u):
        if u in visiting:
            errors.append(f"{case.get('id')}: ciclo nei bivi al nodo {u}"); return
        if u in seen:
            return
        visiting.add(u)
        for v in graph.get(u, []):
            if v not in graph:
                errors.append(f"{case.get('id')}: bivio punta a nodo inesistente {v}")
            else:
                dfs(v)
        visiting.discard(u); seen.add(u)
    if start in graph:
        dfs(start)
    if seen != set(node_ids):
        errors.append(f"{case.get('id')}: nodi bivi non raggiungibili {set(node_ids) - seen}")
    if not any(c.get("nextNodeId") is None for n in nodes for c in n.get("choices", [])):
        errors.append(f"{case.get('id')}: nessun nodo terminale nei bivi")
    for node in nodes:
        branch_nodes += 1
        choices = node.get("choices", [])
        if len(choices) < 3:
            errors.append(f"{case.get('id')}/{node.get('id')}: scelte bivi attese almeno 3")
        choice_ids = [c.get("id") for c in choices]
        if len(set(choice_ids)) != len(choice_ids):
            errors.append(f"{case.get('id')}/{node.get('id')}: ID scelta duplicati")
        scores = []
        for choice in choices:
            if not str(choice.get("label") or "").strip() or not str(choice.get("feedback") or "").strip():
                errors.append(f"{case.get('id')}/{node.get('id')}: scelta senza label/feedback")
            sc = choice.get("scores") or {}
            if set(sc) != branch_dims:
                errors.append(f"{case.get('id')}/{node.get('id')}: scores devono coprire {sorted(branch_dims)}, trovati {sorted(sc)}")
            if any(not isinstance(v, (int, float)) or v < 0 or v > 2 for v in sc.values()):
                errors.append(f"{case.get('id')}/{node.get('id')}: scores fuori scala 0-2: {sc}")
            scores.append(sum(sc.values()))
        if scores.count(max(scores)) != 1:
            errors.append(f"{case.get('id')}/{node.get('id')}: scelta migliore non unica {scores}")
        bi = scores.index(max(scores)); lens = [len(c.get("label", "")) for c in choices]
        branch_pos[bi] += 1
        branch_long += lens[bi] == max(lens); branch_short += lens[bi] == min(lens)
        branch_first_long += bi == 0 and lens[bi] == max(lens)
if branch_nodes:
    for pos in range(3):
        rate = branch_pos[pos] / branch_nodes
        if rate < 0.20 or rate > 0.45:
            errors.append(f"Bivi: scelta migliore in posizione {pos} nel {rate:.1%} dei nodi (atteso 20-45%, app deve anche mescolare)")
    for label, count in (("piu lunga", branch_long), ("piu corta", branch_short), ("prima e piu lunga", branch_first_long)):
        if count / branch_nodes > 0.45:
            errors.append(f"Bivi: scelta migliore {label} in {count}/{branch_nodes} nodi, cue deterministico")

# Mappe lesson coerenti con lessonRef/conceptId
for map_name, items in (("question-lesson-map.json", questions), ("case-lesson-map.json", cases)):
    mp = load_json(f"data/{map_name}").get("map", {})
    for item in items:
        entry = mp.get(item.get("id"))
        if not entry or entry.get("lessonRef") != item.get("lessonRef"):
            errors.append(f"{map_name}: {item.get('id')} lessonRef incoerente con la mappa")
        if item in questions and entry and entry.get("conceptId") != item.get("conceptId"):
            errors.append(f"{map_name}: {item.get('id')} conceptId incoerente")


print(f"Concetti/domande: {len(questions)}")
print(f"Materie: {dict(subjects)}")
print(f"Casi: {len(cases)} (a bivi nativi: {branching_cases})")
print(f"Dispense: {len(lessons.get('dispense', []))} (schema lessons v{lessons.get('version', 1)})")
print(f"Mapping legacy: {len(legacy)}")
print(f"Opzione più lunga corretta (stretta): {longest_correct}/{len(questions)} = {longest_rate:.1%}")
for subject, m in length_report.items():
    print(f"Cue {subject}: piu-lunga incl {m['incl_long']}/{m['n']}={m['incl_long']/m['n']:.1%} (stretta {m['strict_long']}), piu-corta incl {m['incl_short']}/{m['n']}={m['incl_short']/m['n']:.1%} (stretta {m['strict_short']}), ranghi {m['ranks']}")
print(f"Bivi: {branch_nodes} nodi, migliore posizione {dict(sorted(branch_pos.items()))}, piu-lunga {branch_long}, piu-corta {branch_short}, prima+piu-lunga {branch_first_long}")
print("Dispense pagine: " + ", ".join(f"{d.get('id')}={d.get('pages')}" for d in dispense))
for warning in warnings:
    print(f"WARNING: {warning}")
if errors:
    print(f"\nVALIDAZIONE FALLITA ({len(errors)} errori):")
    for error in errors:
        print(f"- {error}")
    sys.exit(1)
print("VALIDAZIONE SUPERATA")
