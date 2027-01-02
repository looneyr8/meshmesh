# "Need help" call: firmware plan

**Goal:** a call for help from the one button of the PCB nodes, repeated with the position until the all clear.
**Spec:** https://claude.ai/artifact/VyeypvK2BQDwpmhgRGQEWD (approved 2026-12-31; calls on #emergency and Public).
**Scope:** `esp32s3_xc4392` (MM_HELP follows MM_FULL_HOME). Other boards see the call as an ordinary message. The apps come next.

- [ ] `include/HelpRule.h`: message texts, their parser and the timing, without Arduino. `tests/help_rule_test.cpp` first:
  0, 2, 5 min then every 10, after 6 h every 30; 2 min for half an hour while no repeater is heard; early after 100 m,
  at most every 5 min; at once with a first fix; Public hourly or with every call; quoted and broken texts are not calls.
- [ ] `include/Help.h`, `src/Help.cpp`: the call kept in flash (two slots), resumed 60 s after a restart; all clear three
  times in 5 min; practice on its own channel #manymesh-practice (never #emergency or Public), without repeaters, over after 5 min; last position kept; alerts and answers.
- [ ] `MeshRadio::sendHelp`: a channel message, optionally zero hop, with or without the node's region: every second
  call goes with it when one is set, because repeaters may drop messages without a region (Victoria, later NSW).
- [ ] `src/UiHelp.inc`, key 0xa5 (3 s hold): the approved screens; checks in `tools/ui_preview/scenario_help.inc`.
- [ ] `docs/en/need-help.md`, version 0.38.0, build, test file. Not merged: merging publishes.

**Most likely to bite:** a squashed button; a restart in the middle; queue full; no emergency channel slot free; the
same call heard on both channels; a node name with the longest text.
