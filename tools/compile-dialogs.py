"""Compile the authored scene outlines into the runtime dialogue format."""
from pathlib import Path
import json
import re

ROOT = Path(__file__).resolve().parents[1]
LEVELS = ROOT / "assets/resources/levels"
SOURCES = ROOT / "content"
TIERS = ("A1", "A2", "B1", "B2", "C1", "C2")
AUTHORED = {"A1": set(range(1, 11)), "B2": {1}}
STAGES = {"A1": 20, "A2": 20, "B1": 40, "B2": 80, "C1": 80, "C2": 160}
AUTHORED_FOLLOW_UPS = (
    ("launch timing", "run a small pilot and review the results"),
    ("support coverage", "rotate the late shift for a two-week trial"),
    ("meeting attendance", "try a short Tuesday meeting"),
)
NAMES = ("Tom", "Maya", "Morgan")
GROUP_WORDS = {
    "yes": "yes|yeah|sure|of course", "no": "no|no thanks|not really",
    "goodbye": "goodbye|bye|see you|take care", "thank you": "thank you|thanks|i appreciate it",
    "thanks": "thanks|thank you|cheers", "you are welcome": "you are welcome|you're welcome|no problem",
}
TIME_WORDS = {"nine fifteen":"9:15", "ten thirty":"10:30", "six":"6", "seven":"7", "eleven":"11",
              "four":"4", "three":"3", "two":"2", "twelve":"12", "eight":"8", "nine":"9",
              "seventeen":"17", "at noon":"at twelve|at 12|at 12 p.m.",
              "fourth":"4th|4", "twelfth":"12th|12"}
FILTER = set("a an the it is am are was do did have had can will should to by i we on in at for of this that my your what yes no please some would like want then still there first works fine going need you with does and next get going".split())
PHRASES = {
    "opener": ["i think", "i would say", "in my view", "it seems", "as i see it", "my view is"],
    "reason": ["because", "since", "given that", "the reason is", "one reason is", "due to"],
    "response": ["however", "that said", "although", "even so", "i see your point", "but"],
    "suggest": ["we could", "i suggest", "i would", "how about", "why not", "let us", "let's", "we should"],
    "close": ["if", "once", "so that", "provided that", "as long as", "unless", "therefore"],
    "complex": ["if i were", "had i known", "were it not for", "not only", "never have i",
                "i would have", "we could have", "the bottom line", "in the grand scheme of things",
                "it is widely believed", "there is a tendency", "were we to", "only if"],
}
OPEN = {
    "B1": ("What is happening here? ", "Can you tell me about the situation? ", "Help me understand what happened. "),
    "B2": ("Before we decide, take a position. ", "I would like to hear your view first. ", "Let us think this through. "),
    "C1": ("We need a clear account before we move on. ", "Can you help the group frame this? ", "Help us make sense of this. "),
    "C2": ("The decision depends on how we frame this. ", "Let us pin down what is at stake. ", "We have time for one precise account. "),
}
REASONS = (
    "What makes that important in this case?", "What led you to that view?",
    "Can you explain one reason the group should take that seriously?",
)
COUNTERS = (
    "I am not convinced that explanation fits everyone. Can you respond?",
    "Someone here thinks there is a simpler explanation. How would you reply?",
    "I see your point, but what would you say to a person who disagrees?",
)
SUPPORT = (
    "I follow so far. What is the main reason?", "That makes sense. Can you give one reason?",
    "All right. What supports your view?",
)
ENDINGS = (
    "Thank you. I have what I need.", "Good. That makes sense to me.", "Thanks. I will make a note of that.",
    "All right. I appreciate your help.", "Understood. Thanks for checking.", "That is all for now. Thank you.",
)
BASIC_ENDINGS = (
    "Great. Thanks for telling me.", "All right. Thank you.", "Perfect. I understand.", "That helps. Thanks.",
    "Got it. See you later.", "Thanks. Have a nice day.", "All right. See you soon.",
    "Thank you. That is all I need.", "Good to know. Thanks.", "Sounds good. Thank you.",
)


A2_CONFIRMATIONS = (
    "The burger and fries are to go, please.", "Yes, I would like a locker for my bag.",
    "Yes, my head still hurts.", "Yes, I would like to exchange the headphones.",
    "I can come at ten thirty on Friday.", "I need two tickets to Oxford, please.",
    "I usually read before going to bed.", "I would take the train today.",
    "It was warm and sunny at the park.", "The station is where we will meet.",
    "Let us meet outside the cinema at seven.", "Eleven next Sunday works for me.",
    "Yes, I have a swimming cap with me.", "Please send someone to look at the shower now.",
    "Twelve dollars for express is fine.", "I would like the rice that was listed without milk.",
    "Yes, could you tell me the departure time for gate seventeen?", "I got out of the taxi at the train station.",
    "The exit sign is above the glass doors.", "A room with two beds from tomorrow, please.",
)


def alternatives(text, level, scene_id):
    norm = text.lower().strip(".?!,").replace("’", "'")
    for prefix, options in GROUP_WORDS.items():
        if norm == prefix or norm.startswith(prefix + " "):
            return options.split("|")
    targets = [word for word in re.findall(r"[a-z]+(?:'[a-z]+)?", norm) if word not in FILTER]
    if level == "A1" and scene_id == 19:
        if norm.startswith("i am from"):
            return ["i am from", "i'm from", "i come from"]
        if norm.startswith("my name is") or norm.startswith("i am"):
            return ["my name is", "i am", "i'm"]
        if norm.startswith("i live in"):
            return ["i live in", "i live near", "i'm in"]
        if norm.startswith("i like"):
            return ["i like", "i enjoy", "i love"]
    if len(targets) >= 2:
        joined = " ".join(targets[-2:])
        candidates = [norm, joined]
        if joined in norm and targets[-2] not in TIME_WORDS:
            candidates.append(targets[-1])
    elif targets:
        candidates = [norm, targets[0]]
    else:
        candidates = [norm]
    for candidate in candidates[:]:
        numeric = candidate
        for written, spoken in TIME_WORDS.items():
            if re.search(rf"\b{written}\b", numeric):
                numeric = re.sub(rf"\b{written}\b", spoken.split("|")[0], numeric)
        if numeric != candidate:
            candidates.append(numeric)
    return list(dict.fromkeys(candidates))


def npc(line):
    return {"speaker": "npc", "line": line}


def player(seconds, hint, example, **expect):
    return {"speaker": "player", "expect": {"minSeconds": seconds, **expect}, "hint": hint, "example": example}


def phrase(label, candidates, following=0):
    result = {"label": label, "any": candidates}
    if following:
        result["followingWords"] = following
    return result


def basic_dialog(level, idx, letter, parts):
    dialog = []
    for turn in range(0, 6, 2):
        question, sample = parts[turn:turn+2]
        expect = alternatives(sample, level, idx)
        following = 1 if level == "A1" and idx == 19 and expect[0].startswith(("my name", "i am", "i live", "i like")) else 0
        line = npc(question)
        if level == "A1" and idx == 16 and turn == 0:
            line["expression"] = ("sad", "surprised")[letter]
        dialog += [line, player(0.65 if level == "A1" else 0.9, "Answer the question using the detail from the conversation.", sample,
                                         phrases=[phrase("Include the key detail from this turn", expect, following)])]
    if level == "A2" and letter == 1:
        recap = parts[5]
        follow = (
            "Before you go, can you repeat that one last time?",
            "Let me make sure I got that. Could you say your last answer again?",
            "Could you confirm your last answer before we finish?",
        )[idx % 3]
        confirmation = A2_CONFIRMATIONS[idx - 1]
        accepted = list(dict.fromkeys([*alternatives(confirmation, level, idx), *alternatives(recap, level, idx)]))
        dialog += [npc(follow), player(0.9, "Confirm the same detail so the speaker can check it.", confirmation,
                                       phrases=[phrase("Repeat the detail you just confirmed", accepted)])]
    dialog.append(npc(BASIC_ENDINGS[(idx * 2 + letter) % len(BASIC_ENDINGS)]))
    return dialog


def advanced_dialog(level, idx, letter, context, topic, action):
    seconds = {"B1": 1.5, "B2": 2.3, "C1": 2.6, "C2": 3}[level]
    first = OPEN[level][letter] + "Here is the situation. " + context[0].upper() + context[1:] + "."
    actions = [
        f"How would you handle the situation? One suggestion is to {action}.",
        f"What would be a practical next step? We might {action}.",
        f"Let us move to action. Would it make sense to {action}?",
    ]
    scenario = phrase(f"Explain your view and mention {topic}", [topic, *alternatives(context, level, idx)[1:]])
    action_detail = phrase("Name the action you would take", alternatives(action, level, idx))
    action_example = f"We could {action}." if len(action.split()) >= 4 or level != "C1" else f"We could {action} before we decide."
    groups = {
        "opener": phrase("State your view clearly", PHRASES["opener"], 2),
        "reason": phrase("Give a reason", PHRASES["reason"], 2),
        "response": phrase("Acknowledge and respond to the other view", PHRASES["response"], 2),
        "suggest": phrase("Suggest a next step", PHRASES["suggest"], 2),
        "close": phrase("End with a condition or next step", PHRASES["close"], 2),
        "complex": phrase("Use an advanced expression that fits the situation", PHRASES["complex"], 2),
    }
    branching = level in ("C1", "C2") or letter > 0
    after_reason = "n2"
    nodes = {"n0": {**npc(first), "next": "p0"},
             "p0": {**player(seconds, f"Give your view on {topic} and point to a fact from the case.", f"I think we should look at {topic}, given that {context}.",
                               structures=[groups["opener"]], phrases=[scenario]),
                    "onPass": {"good": "n1h", "ok": "n1e"} if branching else "n1e"},
             "n1e": {**npc((SUPPORT if branching else REASONS)[letter]), "next": "p1e"},
             "p1e": {**player(seconds, "Explain why this matters using because or since.", f"This matters because {context}.",
                               connectors=[groups["reason"]]), "onPass": after_reason}}
    if branching:
        nodes.update({
            "n1h": {**npc(COUNTERS[letter]), "next": "p1h", "interruptible": level.startswith("C")},
            "p1h": {**player(seconds, "Address the objection using however, although, or I see your point.",
                               f"I see your point. However, {context}.",
                               connectors=[groups["response"]]), "onPass": after_reason},
        })
    nodes.update({
        "n2": {**npc(actions[letter]), "next": "p2"},
        "p2": {**player(seconds, "Make a specific suggestion using We could or I suggest.",
                         action_example, structures=[groups["suggest"]], phrases=[action_detail]), "onPass": "n3"},
        "n3": {**npc(("What would you do if the first attempt did not work?",
                        "What condition should we check before we commit?",
                        "When would you change the approach?")[letter]), "next": "p3"},
        "p3": {**player(seconds, ("Say what you would change if the first attempt fails.",
                                  "Name a condition you would check before you commit.",
                                  "Say what new information would make you change course.")[letter],
                         (f"If the first attempt fails, I would ask the people affected by {topic} where the plan broke down.",
                          f"We should go ahead only if we have the people and time to {action}.",
                          f"If new evidence about {topic} changes our assessment, I would review the plan before going ahead.")[letter],
                         connectors=[groups["close"]]), "onPass": "n4"},
    })
    deep = level == "C2" or (level == "C1" and ((idx + letter) % 2 == 0))
    if deep:
        nodes["n4"] = {**npc(("Before we finish, what should the group remember?",
                               "What is one point you would want recorded?",
                               "How would you leave the group with a clear takeaway?")[letter]), "next": "p4"}
        final = [groups["complex"]] if level == "C2" else []
        nodes["p4"] = {**player(seconds, "Summarize what you want on the record and give a next step.",
                                (f"The bottom line is that we should {action}." if final else f"To sum up, we should {action}."),
                                **({"complexForms": final} if final else {"structures": [
                                    phrase("Summarize your point clearly", ["to sum up", "overall", "therefore", "in short"], 2)]})),
                       "onPass": "n5"}
    nodes["n5" if deep else "n4"] = {**npc(ENDINGS[(idx + letter) % len(ENDINGS)]), "next": None}
    return {"entry": "n0", "nodes": nodes}, 5 if deep else 4


def write_json(path, value, compact=False):
    options = {"separators": (",", ":")} if compact else {"indent": 2}
    content = json.dumps(value, ensure_ascii=False, **options) + "\n"
    if not path.exists() or path.read_text() != content:
        path.write_text(content)


def follow_up_config(level, rounds, topic=None, action=None):
    multiplier = 3 if level.startswith("C") else 2
    return {"rounds": rounds * multiplier,
            "followUp": {"topic": topic, "action": action} if topic else True}


def update_authored():
    for level, stages in AUTHORED.items():
        for idx in sorted(stages):
            path = LEVELS / f"{level}_{idx:02}.json"
            scene = json.loads(path.read_text())
            scene["revision"] = 2
            for letter, variant in enumerate(scene["variants"]):
                dialog = variant["dialog"]
                if isinstance(dialog, list):
                    rounds = sum(node["speaker"] == "player" for node in dialog)
                else:
                    at, rounds = dialog["entry"], 0
                    while at is not None:
                        node = dialog["nodes"][at]
                        if node["speaker"] == "npc":
                            at = node["next"]
                        else:
                            rounds += 1
                            target = node["onPass"]
                            at = target if isinstance(target, str) else target["ok"]
                context = AUTHORED_FOLLOW_UPS[letter] if not isinstance(dialog, list) and not level.startswith("A") else ()
                variant.update(follow_up_config(level, rounds, *context))
            write_json(path, scene)


def compile_follow_up_prompts():
    prompts = dict(row.split("|", 1) for row in (SOURCES / "follow-up-prompts.tsv").read_text().splitlines())
    fallback = {}
    for row in (SOURCES / "follow-up-recorded.tsv").read_text().splitlines():
        key, audio, line = row.split("|", 2)
        fallback[key] = {"audio": audio, "line": line}
    assert prompts.keys() == fallback.keys(), "Each follow-up prompt needs a recorded fallback"
    basic = {}
    for row in (SOURCES / "basic-follow-ups.tsv").read_text().splitlines():
        level, scene, a, phrase_a, b, phrase_b = row.split("|")
        basic[f"{level}_{scene}_A"] = [a, phrase_a]
        basic[f"{level}_{scene}_B"] = [b, phrase_b]
    assert set(basic) == {f"{level}_{idx:02}_{letter}" for level in ("A1", "A2")
                          for idx in range(1, STAGES[level] + 1) for letter in "AB"}
    path = ROOT / "assets/scripts/domain/follow-up-prompts.ts"
    content = "// Generated by tools/compile-dialogs.py from content/follow-up-*.tsv.\n"
    content += "export const FOLLOW_UP_PROMPTS = " + json.dumps(prompts, ensure_ascii=False, indent=2) + " as const;\n"
    content += "export const FOLLOW_UP_RECORDINGS = " + json.dumps(fallback, ensure_ascii=False, indent=2) + " as const;\n"
    content += "export const BASIC_FOLLOW_UPS: Readonly<Record<string, readonly [string, string]>> = " + json.dumps(basic, ensure_ascii=False, indent=2) + ";\n"
    pilot = []
    for row in (SOURCES / "pilot-voices.tsv").read_text().splitlines():
        mission, _, _, name, line = row.split("|", 4)
        pilot.append({"mission": mission, "line": line, "audio": f"cue:pilot-{name}"})
    assert len({entry["audio"] for entry in pilot}) == len(pilot)
    content += "export const PILOT_VOICES = " + json.dumps(pilot, ensure_ascii=False, indent=2) + " as const;\n"
    if not path.exists() or path.read_text() != content:
        path.write_text(content)


def compile_catalog():
    catalog_path = ROOT / "assets/catalog/catalog.json"
    catalog = json.loads(catalog_path.read_text())
    compile_follow_up_prompts()
    compile_scenario_briefs()
    update_authored()
    count = 0
    for level in TIERS:
        outlines = [line.split("|") for line in (SOURCES / f"{level.lower()}.tsv").read_text().splitlines() if line]
        assert {int(row[0]) for row in outlines} == set(range(1, 21)) - AUTHORED.get(level, set())
        for row in outlines:
            idx = int(row[0])
            entry = catalog[level][idx-1]
            variants = []
            for letter, location in enumerate(entry["locations"]):
                variant_id = f"{level}_{idx:02}_{chr(65 + letter)}"
                if level.startswith("A"):
                    assert len(row) == 13
                    dialog = basic_dialog(level, idx, letter, row[1+letter*6:7+letter*6])
                    rounds = len(dialog) // 2
                    nodes = dialog
                    follow_up = follow_up_config(level, rounds)
                else:
                    assert len(row) == 6
                    dialog, rounds = advanced_dialog(level, idx, letter, row[1+letter], row[4], row[5])
                    nodes = dialog["nodes"].values()
                    follow_up = follow_up_config(level, rounds, row[4], row[5])
                for seq, node in enumerate((n for n in nodes if n["speaker"] == "npc"), 1):
                    node["audio"] = f"{variant_id}_{seq}"
                variants.append({
                    "id": variant_id, "location": location, "character": NAMES[letter],
                    "theme": entry["themes"][letter],
                    "difficulty": ("easy", "normal", "hard")[letter], "dialog": dialog, **follow_up,
                })
            group = 1 if idx <= 10 else 2
            folder = ROOT / "assets" / f"voice_{level.lower()}_{group}"
            write_json(folder / f"{level}_{idx:02}.json", {
                "revision": 2, "level": level, "id": idx, "title": entry["title"],
                "objective": entry["objective"], "synonymGroups": {}, "variants": variants,
            })
            entry["playable"] = True
            count += 1
    count += compile_expansion(catalog)
    write_json(catalog_path, catalog)
    print(f"{count} compiled scene files; {sum(STAGES.values())} stages in the catalog.")


def compile_scenario_briefs():
    authored = {}
    for row in (SOURCES / "scenario-briefs.tsv").read_text().splitlines():
        key, situation, task = row.split("|")
        assert key not in authored and situation.strip() and task.strip(), key
        authored[key] = {"situation": situation, "task": task}
    expected = {f"{level}_{stage:02}_{letter}" for level in ("A1", "A2")
                for stage in range(1, STAGES[level] + 1) for letter in "AB"}
    expected.update(f"B2_01_{letter}" for letter in "ABC")
    assert authored.keys() == expected
    output = ROOT / "assets/scripts/domain/scenario-starts.ts"
    content = ("// Generated from content/scenario-briefs.tsv by tools/compile-dialogs.py.\n"
               "export const SCENARIO_STARTS = " + json.dumps(authored, ensure_ascii=False, indent=2) + ";\n")
    if not output.exists() or output.read_text() != content:
        output.write_text(content)


EXPANSION_OBJECTIVES = {
    "B1": "Explain the problem, give a reason, and agree on a practical next step.",
    "B2": "Justify a decision, respond to an objection, and state a condition.",
    "C1": "Adapt to a challenge and explain the terms of your proposal.",
    "C2": "Defend a conditional agreement and state where the conclusion stops.",
}
INTRO_CUES = OPEN["C2"]
ACTION_CUES = ("How would you handle the situation?", "What would be a practical next step?", "Let us move to action.")


def cloud_recordings():
    recordings = {}
    for folder in [LEVELS, *sorted((ROOT / "assets").glob("voice_*_[12]"))]:
        for path in sorted(folder.glob("*.json")):
            scene = json.loads(path.read_text())
            for variant in scene["variants"]:
                dialog = variant["dialog"]
                nodes = dialog if isinstance(dialog, list) else dialog["nodes"].values()
                for node in nodes:
                    if node["speaker"] != "npc":
                        continue
                    audio = node["audio"]
                    audio_folder = ROOT / "assets/voice_core" if folder == LEVELS else folder
                    if (audio_folder / f"{audio}.mp3").exists():
                        recordings.setdefault((variant["character"], node["line"]), audio)
    return recordings


def expanded_dialog(level, idx, letter, context, topic, action, audit, recordings):
    graph, rounds = advanced_dialog(level, idx, letter, context, topic, action)
    nodes = graph["nodes"]
    intro = nodes["n0"]
    intro["briefing"] = context[0].upper() + context[1:] + "."
    intro["line"] = INTRO_CUES[letter] + "Here is the situation. " + intro["briefing"]
    next_action = nodes["n2"]
    next_action["briefing"] = ("Evidence review: " if audit else "Action to consider: ") + action[0].upper() + action[1:] + "."
    next_action["line"] = ACTION_CUES[letter] + " One possible step is to " + action + "."
    if level in ("C1", "C2"):
        nodes["p1e"]["expect"]["phrases"] = [phrase("Relate your reason to the case", alternatives(context, level, idx))]
    if level != "B1":
        nodes["p2"]["expect"]["phrases"] = [phrase("Name the concrete action on the proposal card", alternatives(action, level, idx))]
        nodes["p2"]["hint"] = "Say what you would do and name the action on the proposal card."
    if audit:
        nodes["p4"]["hint"] = f"State what you can conclude about {topic} only after verifying the evidence."
        nodes["p4"]["example"] = f"Only if we can {action} can we draw a firm conclusion about {topic}."
        nodes["p4"]["expect"]["phrases"] = [phrase("Name what your conclusion is about", [topic])]
    intro["recorded"] = f"cue:c2-intro-{'abc'[letter]}"
    next_action["recorded"] = f"cue:c2-next-{'abc'[letter]}"
    for seq, node in enumerate((n for n in nodes.values() if n["speaker"] == "npc"), 1):
        node["audio"] = f"{level}_{idx:02}_{'ABC'[letter]}_{seq}"
        if "recorded" not in node:
            node["recorded"] = recordings[(NAMES[letter], node["line"])]
    return graph, rounds


def compile_expansion(catalog):
    entries = [row.split("|") for row in (SOURCES / "advanced-cases.tsv").read_text().splitlines() if row.strip()]
    assert len(entries) == 70 and len({entry[0] for entry in entries}) == 70
    recordings = cloud_recordings()
    count = 0
    for level, objective in EXPANSION_OBJECTIVES.items():
        del catalog[level][20:]
        folder = ROOT / "assets" / f"voice_{level.lower()}_3"
        folder.mkdir(exist_ok=True)
        for offset in range(STAGES[level] - 20):
            idx = offset + 21
            audit = offset >= len(entries)
            name, topic, location_a, location_b, location_c, proposal, review, theme = entries[offset % len(entries)]
            locations = [location.split("~", 1) for location in [location_a, location_b, location_c]]
            title = f"{name}: evidence review" if audit else name
            goal = "Test an assumption, propose a verification step, and qualify your conclusion." if audit else objective
            variants = []
            for letter, (location, context) in enumerate(locations):
                action = review if audit or level == "C1" else proposal
                dialog, rounds = expanded_dialog(level, idx, letter, context, topic, action, audit, recordings)
                variants.append({
                    "id": f"{level}_{idx:02}_{'ABC'[letter]}", "location": location, "character": NAMES[letter],
                    "theme": theme, "difficulty": ("easy", "normal", "hard")[letter], "dialog": dialog,
                    **follow_up_config(level, rounds, topic, action),
                })
            catalog[level].append({"title": title, "objective": goal, "locations": [item[0] for item in locations],
                                   "themes": [theme] * 3, "playable": True})
            write_json(folder / f"{level}_{idx:02}.json", {
                "revision": 2, "level": level, "id": idx, "title": title, "objective": goal,
                "synonymGroups": {}, "variants": variants,
            }, compact=True)
            count += 1
    return count


if __name__ == "__main__":
    compile_catalog()
